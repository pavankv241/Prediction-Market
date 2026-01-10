// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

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
    event RelayerUpdated(address indexed oldRelayer, address indexed newRelayer);
    event SedaFastSignerUpdated(address indexed oldSigner, address indexed newSigner);
    event SignatureVerificationToggled(bool enabled);
    event UpgradeAuthorized(address indexed newImplementation, address indexed admin);
    event ExternalResolution(bytes32 indexed conditionId, uint256 outcome, address indexed caller);
    event ExternalResolutionWithSignature(bytes32 indexed conditionId, uint256 outcome, address indexed caller);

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

    modifier onlyOwnerOrRelayer() {
        require(msg.sender == owner() || msg.sender == relayer, "!auth");
        _;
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

    /**
     * @notice Resolve using off-chain provided result (FAST model / no on-chain prover)
     * @dev Caller must be owner or authorized relayer. Validates market end and outcome range.
     * @dev If requireSignatureVerification is true, this function will revert - use resolveWithExternalResultSigned instead
     */
    function resolveWithExternalResult(bytes32 conditionId, uint256 outcome) external nonReentrant {
        require(!requireSignatureVerification, "Use signed version");
        require(msg.sender == owner() || msg.sender == relayer, "!auth");
        
        _resolveWithExternalResult(conditionId, outcome, false);
    }

    /**
     * @notice Resolve using SEDA FAST signed result (Option 2: FAST model with signature verification)
     * @dev Verifies cryptographic signature from SEDA FAST API before resolving
     * @dev SEDA FAST signs the Data Result ID (not individual fields)
     * @param conditionId The market condition ID
     * @param outcome The winning outcome index (extracted from result)
     * @param dataResultId The SEDA FAST Data Result ID (keccak256 hash of result fields)
     * @param signature The secp256k1 ECDSA signature of the Data Result ID (65 bytes: r + s + v)
     * @param timestamp The timestamp when SEDA FAST generated the result (in seconds, for replay protection)
     */
    function resolveWithExternalResultSigned(
        bytes32 conditionId,
        uint256 outcome,
        bytes32 dataResultId,
        bytes calldata signature,
        uint256 timestamp
    ) external nonReentrant {
        require(sedaFastSigner != address(0), "!signer");
        
        // Verify signature over Data Result ID
        // SEDA FAST signs the Data Result ID directly using raw secp256k1 (no Ethereum message prefix)
        // We need to use raw ecrecover, not ECDSA.recover which expects Ethereum message hash
        bytes32 r;
        bytes32 s;
        uint8 v;
        
        assembly {
            // Extract r, s, v from signature (65 bytes: r[32] + s[32] + v[1])
            r := calldataload(add(signature.offset, 0))
            s := calldataload(add(signature.offset, 0x20))
            v := byte(0, calldataload(add(signature.offset, 0x40)))
        }
        
        // ecrecover expects v to be 27 or 28, adjust if SEDA FAST uses 0/1
        if (v < 27) {
            v += 27;
        }
        
        // Verify v is valid (27 or 28)
        require(v == 27 || v == 28, "Invalid signature v value");
        
        // Use ecrecover directly (not ECDSA.recover) since SEDA FAST signs raw hash
        address recoveredSigner = ecrecover(dataResultId, v, r, s);
        require(recoveredSigner != address(0) && recoveredSigner == sedaFastSigner, "!signature");

        // Prevent replay attacks (signature must be recent, e.g., within 1 hour)
        // Note: timestamp is in seconds (converted from milliseconds in the resolver script)
        require(block.timestamp >= timestamp, "!future");
        require(block.timestamp <= timestamp + 1 hours, "!expired");

        _resolveWithExternalResult(conditionId, outcome, true);
    }

    /**
     * @notice Internal function to resolve market with external result
     * @param conditionId The market condition ID
     * @param outcome The winning outcome index
     * @param isSigned Whether this resolution was signature-verified
     */
    function _resolveWithExternalResult(bytes32 conditionId, uint256 outcome, bool isSigned) internal {
        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(block.timestamp >= market.endTime, "!ended");
        require(!market.resolved, "resolved");
        require(outcome < market.outcomeCount || outcome == type(uint256).max, "!outcome");

        ResolutionRequest storage request = resolutionRequests[conditionId];
        require(!request.fulfilled, "fulfilled");

        // Track that this condition was resolved via external data
        request.requestId = request.requestId; // keep existing if present
        request.requestedAt = request.requestedAt == 0 ? block.timestamp : request.requestedAt;
        request.fulfilled = true;
        request.result = outcome;

        marketFactory.resolveMarketInternal(conditionId, outcome);
        
        if (isSigned) {
            emit ExternalResolutionWithSignature(conditionId, outcome, msg.sender);
        } else {
            emit ExternalResolution(conditionId, outcome, msg.sender);
        }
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

    function setRelayer(address newRelayer) external onlyOwner {
        address oldRelayer = relayer;
        relayer = newRelayer;
        emit RelayerUpdated(oldRelayer, newRelayer);
    }

    /**
     * @notice Set SEDA FAST signer public key address for signature verification
     * @dev Get the public key from SEDA FAST /info endpoint and convert to address
     * @param newSigner The address derived from SEDA FAST's public key
     */
    function setSedaFastSigner(address newSigner) external onlyOwner {
        require(newSigner != address(0), "!signer");
        address oldSigner = sedaFastSigner;
        sedaFastSigner = newSigner;
        emit SedaFastSignerUpdated(oldSigner, newSigner);
    }

    /**
     * @notice Toggle whether signature verification is required for external resolutions
     * @param enabled If true, only signed resolutions are allowed
     */
    function setRequireSignatureVerification(bool enabled) external onlyOwner {
        requireSignatureVerification = enabled;
        emit SignatureVerificationToggled(enabled);
    }

    // === UUPS UPGRADE AUTHORIZATION ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");

        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    // NEW VARIABLES - Added at the end for upgrade compatibility (must be after all existing storage)
    address public relayer; // optional off-chain relayer for FAST/SEDA API flows
    address public sedaFastSigner; // SEDA FAST public key address for signature verification
    bool public requireSignatureVerification; // Toggle signature verification requirement

    // Reduced gap from 50 to 48 to account for 2 new storage slots added above
    uint256[48] private __gap;
}