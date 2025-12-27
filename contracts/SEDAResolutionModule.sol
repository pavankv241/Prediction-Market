// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

import {ISedaCore} from "./interfaces/ISedaCore.sol";
import {SedaDataTypes} from "./interfaces/SedaDataTypes.sol";
import {IMarketFactory} from "./interfaces/IMarketFactory.sol";

/**
 * @title SEDAResolutionModule
 * @notice Provides decentralized oracle resolution for prediction markets using SEDA
 * @dev Manages two-step resolution: request data from SEDA, then fulfill with verified results
 */
contract SEDAResolutionModule is Initializable, UUPSUpgradeable, ReentrancyGuardUpgradeable, OwnableUpgradeable {
    // Dependencies (non-immutable in upgradeable contracts)
    ISedaCore public sedaCore;
    IMarketFactory public marketFactory;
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
    uint64 public constant EXEC_GAS_LIMIT = 10000000000;
    uint64 public constant TALLY_GAS_LIMIT = 10000000000;
    uint16 public constant REPLICATION_FACTOR = 1;

    // SEDA fees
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
    event UpgradeAuthorized(address indexed newImplementation, address indexed admin);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address _sedaCoreAddress,
        address _marketFactory,
        address _admin
    ) external initializer {
        require(_sedaCoreAddress != address(0), "!sedaCore");
        require(_marketFactory != address(0), "!factory");
        require(_admin != address(0), "!admin");

        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __Ownable_init();

        sedaCore = ISedaCore(_sedaCoreAddress);
        marketFactory = IMarketFactory(_marketFactory);
        admin = _admin;
        _transferOwnership(_admin);
    }

    function registerDataProgram(
        bytes32 oracleType,
        bytes32 programId
    ) external onlyOwner {
        require(programId != bytes32(0), "!programId");
        dataRequestPrograms[oracleType] = programId;
        emit DataProgramRegistered(oracleType, programId);
    }

    function requestResolution(
        bytes32 conditionId,
        bytes32 oracleType,
        string calldata oracleDataJSON
    ) external payable nonReentrant {
        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(block.timestamp >= market.endTime, "!ended");
        require(!market.resolved, "resolved");
        require(oracleType == market.oracleType, "oracle type mismatch");
        require(resolutionRequests[conditionId].requestId == bytes32(0), "request exists");

        bytes32 programId = dataRequestPrograms[oracleType];
        require(programId != bytes32(0), "!oracle");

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

        uint256 totalFee = REQUEST_FEE + RESULT_FEE + BATCH_FEE;
        require(msg.value >= totalFee, "Insufficient fee");

        bytes32 requestId = sedaCore.postRequest{value: msg.value}(
            inputs,
            REQUEST_FEE,
            RESULT_FEE,
            BATCH_FEE
        );

        resolutionRequests[conditionId] = ResolutionRequest({
            requestId: requestId,
            requestedAt: block.timestamp,
            fulfilled: false,
            result: type(uint256).max
        });

        emit ResolutionRequested(conditionId, requestId);
    }

    function fulfillResolution(bytes32 conditionId) external nonReentrant {
        ResolutionRequest storage request = resolutionRequests[conditionId];
        require(request.requestId != bytes32(0), "!request");
        require(!request.fulfilled, "fulfilled");

        SedaDataTypes.Result memory result = sedaCore.getResult(request.requestId);
        require(result.consensus, "!consensus");

        require(result.result.length >= 16, "invalid result length");
        uint256 outcome = uint256(uint128(bytes16(result.result)));

        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(
            outcome < market.outcomeCount || outcome == type(uint256).max,
            "!outcome"
        );

        request.fulfilled = true;
        request.result = outcome;

        marketFactory.resolveMarketInternal(conditionId, outcome);

        emit ResolutionFulfilled(conditionId, outcome);
    }

    function fallbackResolution(
        bytes32 conditionId,
        uint256 outcome
    ) external onlyOwner nonReentrant {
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

    function getResolutionFee() public pure returns (uint256) {
        return REQUEST_FEE + RESULT_FEE + BATCH_FEE;
    }

    function setAdmin(address newAdmin) external onlyOwner {
        require(newAdmin != address(0), "!admin");
        address oldAdmin = admin;
        admin = newAdmin;
        _transferOwnership(newAdmin);
        emit AdminUpdated(oldAdmin, newAdmin);
    }

    // === UUPS UPGRADE AUTHORIZATION ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");

        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    uint256[50] private __gap;
}