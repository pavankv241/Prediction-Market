// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {ISedaCore} from "./interfaces/ISedaCore.sol";
import {SedaDataTypes} from "./interfaces/SedaDataTypes.sol";
import {IMarketFactory} from "./interfaces/IMarketFactory.sol";

/**
 * @title SEDAResolutionModule
 * @notice Provides decentralized oracle resolution for prediction markets using SEDA
 * @dev Manages two-step resolution: request data from SEDA, then fulfill with verified results
 */
contract SEDAResolutionModule is ReentrancyGuard {
    // Dependencies
    ISedaCore public immutable sedaCore;
    IMarketFactory public immutable marketFactory;
    address public admin;

    // Oracle Program registry: oracleType => programId
    mapping(bytes32 => bytes32) public dataRequestPrograms;

    // Resolution tracking: conditionId => ResolutionRequest
    mapping(bytes32 => ResolutionRequest) public resolutionRequests;

    struct ResolutionRequest {
        bytes32 requestId;       // SEDA request identifier
        uint256 requestedAt;     // Request timestamp
        bool fulfilled;          // Resolution status
        uint256 result;          // Final outcome
    }

    // SEDA request parameters - TESTNET FRIENDLY
    uint128 public constant GAS_PRICE = 2000;
    // Base Sepolia appears to have very strict limits - using minimal values
    uint64 public constant EXEC_GAS_LIMIT = 10000000000;     // 1e10 (very low - Base Sepolia requirement)
    uint64 public constant TALLY_GAS_LIMIT = 10000000000;    // 1e10
    uint16 public constant REPLICATION_FACTOR = 1;          // 1 node (plenty for testnet)       // 1 node for testnet

    // SEDA fees - slightly higher to be safe
    uint256 public constant REQUEST_FEE = 0.0002 ether;
    uint256 public constant RESULT_FEE  = 0.0003 ether;
    uint256 public constant BATCH_FEE   = 0.0001 ether;

    // Timeouts
    uint256 public constant SEDA_TIMEOUT = 1 hours;

    // Events
    event ResolutionRequested(bytes32 indexed conditionId, bytes32 indexed requestId);
    event ResolutionFulfilled(bytes32 indexed conditionId, uint256 outcome);
    event FallbackResolution(bytes32 indexed conditionId, uint256 outcome);
    event DataProgramRegistered(bytes32 indexed oracleType, bytes32 programId);
    event AdminUpdated(address indexed oldAdmin, address indexed newAdmin);

    modifier onlyAdmin() {
        require(msg.sender == admin, "!admin");
        _;
    }

    constructor(
        address _sedaCoreAddress,  // SEDA Prover Contract address
        address _marketFactory,    // MarketFactory address
        address _admin
    ) {
        require(_sedaCoreAddress != address(0), "!sedaCore");
        require(_marketFactory != address(0), "!factory");
        require(_admin != address(0), "!admin");

        sedaCore = ISedaCore(_sedaCoreAddress);
        marketFactory = IMarketFactory(_marketFactory);
        admin = _admin;
    }

    /**
     * @notice Registers an Oracle Program for a specific sport/oracle type
     * @param oracleType Oracle type identifier (e.g., keccak256("hockey"))
     * @param programId SEDA Oracle Program ID from WASM deployment
     */
    function registerDataProgram(
        bytes32 oracleType,
        bytes32 programId
    ) external onlyAdmin {
        require(programId != bytes32(0), "!programId");
        dataRequestPrograms[oracleType] = programId;
        emit DataProgramRegistered(oracleType, programId);
    }

    /**
     * @notice Posts a data request to SEDA for market resolution (anyone can call after endTime)
     * @param conditionId Market condition to resolve
     * @param oracleType Oracle type (must be registered)
     * @param oracleDataJSON JSON string with Oracle Program inputs
     */
    function requestResolution(
        bytes32 conditionId,
        bytes32 oracleType,
        string calldata oracleDataJSON
    ) external payable nonReentrant {
        // 1. Validate market state
        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(block.timestamp >= market.endTime, "!ended");
        require(!market.resolved, "resolved");
        require(oracleType == market.oracleType, "oracle type mismatch");
        require(resolutionRequests[conditionId].requestId == bytes32(0), "request exists");

        // 2. Look up Oracle Program
        bytes32 programId = dataRequestPrograms[oracleType];
        require(programId != bytes32(0), "!oracle");

        // 3. Build SEDA request
        SedaDataTypes.RequestInputs memory inputs = SedaDataTypes.RequestInputs(
            programId,
            programId,
            uint128(GAS_PRICE),
            EXEC_GAS_LIMIT,
            TALLY_GAS_LIMIT,
            REPLICATION_FACTOR,
            bytes(oracleDataJSON),
            hex"00",
            hex"00",
            abi.encodePacked(conditionId)
        );

        // 4. Enforce correct fee amount
        uint256 totalFee = REQUEST_FEE + RESULT_FEE + BATCH_FEE;
        require(msg.value >= totalFee, "Insufficient fee");

        // 5. Post request to SEDA Prover with explicit fees
        bytes32 requestId = sedaCore.postRequest{value: msg.value}(
            inputs,
            REQUEST_FEE,
            RESULT_FEE,
            BATCH_FEE
        );

        // 6. Store request
        resolutionRequests[conditionId] = ResolutionRequest({
            requestId: requestId,
            requestedAt: block.timestamp,
            fulfilled: false,
            result: type(uint256).max
        });

        emit ResolutionRequested(conditionId, requestId);
    }

    /**
     * @notice Pulls verified result from SEDA and resolves the market (anyone can call once ready)
     * @param conditionId Market condition with pending resolution request
     */
    function fulfillResolution(bytes32 conditionId) external nonReentrant {
        // 1. Validate request
        ResolutionRequest storage request = resolutionRequests[conditionId];
        require(request.requestId != bytes32(0), "!request");
        require(!request.fulfilled, "fulfilled");

        // 2. Pull result from SEDA Prover (not a callback!)
        SedaDataTypes.Result memory result = sedaCore.getResult(request.requestId);

        // 3. Verify consensus
        require(result.consensus, "!consensus");

        // 4. Decode result (SEDA returns uint128 in first 16 bytes)
        require(result.result.length >= 16, "invalid result length");
        uint256 outcome = uint256(uint128(bytes16(result.result)));

        // 5. Validate outcome
        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(
            outcome < market.outcomeCount || outcome == type(uint256).max,
            "!outcome"
        );

        // 6. Mark fulfilled
        request.fulfilled = true;
        request.result = outcome;

        // 7. Resolve market via MarketFactory
        marketFactory.resolveMarketInternal(conditionId, outcome);

        emit ResolutionFulfilled(conditionId, outcome);
    }

    /**
     * @notice Admin backup resolution if SEDA times out
     * @param conditionId Market with timed-out SEDA request
     * @param outcome Admin-verified outcome
     */
    function fallbackResolution(
        bytes32 conditionId,
        uint256 outcome
    ) external onlyAdmin nonReentrant {
        ResolutionRequest storage request = resolutionRequests[conditionId];
        require(request.requestId != bytes32(0), "!request");
        require(!request.fulfilled, "fulfilled");
        require(
            block.timestamp >= request.requestedAt + SEDA_TIMEOUT,
            "!timeout"
        );

        request.fulfilled = true;
        request.result = outcome;

        marketFactory.resolveMarketInternal(conditionId, outcome);

        emit FallbackResolution(conditionId, outcome);
    }

    /**
     * @notice Returns estimated SEDA fee for resolution
     * @return Estimated total fee in wei
     */
    function getResolutionFee() public pure returns (uint256) {
        return REQUEST_FEE + RESULT_FEE + BATCH_FEE;
    }

    /**
     * @notice Updates admin address
     * @param newAdmin New admin address
     */
    function setAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "!admin");
        address oldAdmin = admin;
        admin = newAdmin;
        emit AdminUpdated(oldAdmin, newAdmin);
    }
}