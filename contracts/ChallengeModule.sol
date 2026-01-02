// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {IMarketFactory} from "./interfaces/IMarketFactory.sol";

/**
 * @title ChallengeModule
 * @notice On-chain challenge mechanism for market resolutions
 * @dev Allows users to challenge market resolutions within 30 minutes after resolution
 */
contract ChallengeModule is Initializable, UUPSUpgradeable, ReentrancyGuardUpgradeable, OwnableUpgradeable {
    // Dependencies
    IMarketFactory public marketFactory;
    IERC20 public collateralToken;
    address public treasury; // Treasury address for slashed stakes

    // Challenge configuration
    uint256 public challengeWindow; // Challenge window duration in seconds
    uint256 public challengeStake; // Required stake amount (in collateral token decimals)
    uint256 public constant CHALLENGE_DESCRIPTION_MAX_LENGTH = 500; // Max characters for description

    // Challenge tracking: conditionId => Challenge[]
    mapping(bytes32 => Challenge[]) public challenges;
    mapping(bytes32 => uint256) public challengeCount; // conditionId => count
    
    // Challenge lookup: challengeId => conditionId (for admin convenience)
    mapping(bytes32 => bytes32) public challengeToCondition;

    struct Challenge {
        bytes32 challengeId;
        bytes32 conditionId;
        address challenger;
        uint256 stakeAmount;
        uint256 proposedOutcome;      // The outcome challenger thinks is correct
        uint256 challengeTime;
        string description;           // Source/evidence provided by challenger
        ChallengeStatus status;
        address resolver;              // Admin who resolved (if resolved)
        uint256 resolvedTime;
    }

    enum ChallengeStatus {
        Pending,      // Challenge submitted, awaiting resolution
        Accepted,     // Challenge was correct, resolution needs to be updated
        Rejected,     // Challenge was wrong, stake slashed
        Expired       // Challenge expired without resolution (shouldn't happen with admin)
    }

    // Events
    event ChallengeSubmitted(
        bytes32 indexed challengeId,
        bytes32 indexed conditionId,
        address indexed challenger,
        uint256 proposedOutcome,
        string description
    );
    event ChallengeResolved(
        bytes32 indexed challengeId,
        bytes32 indexed conditionId,
        bool accepted,
        address resolver
    );
    event ChallengeWindowClosed(bytes32 indexed conditionId);
    event ChallengeWindowUpdated(uint256 oldWindow, uint256 newWindow);
    event ChallengeStakeUpdated(uint256 oldStake, uint256 newStake);
    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);
    event StakeSlashed(bytes32 indexed challengeId, address indexed challenger, uint256 amount, address indexed treasury);
    event UpgradeAuthorized(address indexed newImplementation, address indexed admin);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address _marketFactory,
        address _collateralToken,
        address _admin,
        address _treasury,
        uint256 _challengeWindow,
        uint256 _challengeStake
    ) external initializer {
        require(_marketFactory != address(0), "!factory");
        require(_collateralToken != address(0), "!collateral");
        require(_admin != address(0), "!admin");
        require(_treasury != address(0), "!treasury");
        require(_challengeWindow > 0, "!window");
        require(_challengeStake > 0, "!stake");

        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __Ownable_init();

        marketFactory = IMarketFactory(_marketFactory);
        collateralToken = IERC20(_collateralToken);
        treasury = _treasury;
        challengeWindow = _challengeWindow;
        challengeStake = _challengeStake;
        _transferOwnership(_admin);
    }

    /**
     * @notice Submit a challenge to a market resolution
     * @param conditionId The market condition ID
     * @param proposedOutcome The outcome the challenger believes is correct
     * @param description Source/evidence URL or description (max 500 chars)
     */
    function submitChallenge(
        bytes32 conditionId,
        uint256 proposedOutcome,
        string calldata description
    ) external nonReentrant {
        require(bytes(description).length > 0, "empty description");
        require(bytes(description).length <= CHALLENGE_DESCRIPTION_MAX_LENGTH, "description too long");

        IMarketFactory.Market memory market = marketFactory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");
        require(market.resolved, "!resolved");
        require(proposedOutcome < market.outcomeCount, "!outcome");
        require(proposedOutcome != market.winningOutcome, "same outcome");

        // Check if challenge window is still open
        uint256 resolutionTime = _getResolutionTime(conditionId);
        require(block.timestamp <= resolutionTime + challengeWindow, "window closed");

        // Check if user already challenged this market
        require(!_hasChallenged(conditionId, msg.sender), "already challenged");

        // Transfer stake from challenger
        require(
            collateralToken.transferFrom(msg.sender, address(this), challengeStake),
            "stake transfer failed"
        );

        // Generate challenge ID (using abi.encode + block.prevrandao for better uniqueness)
        bytes32 challengeId = keccak256(
            abi.encode(conditionId, msg.sender, block.timestamp, block.prevrandao, challengeCount[conditionId])
        );

        // Create challenge
        Challenge memory newChallenge = Challenge({
            challengeId: challengeId,
            conditionId: conditionId,
            challenger: msg.sender,
            stakeAmount: challengeStake,
            proposedOutcome: proposedOutcome,
            challengeTime: block.timestamp,
            description: description,
            status: ChallengeStatus.Pending,
            resolver: address(0),
            resolvedTime: 0
        });

        challenges[conditionId].push(newChallenge);
        challengeCount[conditionId]++;
        challengeToCondition[challengeId] = conditionId; // Index for easy lookup

        emit ChallengeSubmitted(challengeId, conditionId, msg.sender, proposedOutcome, description);
    }

    /**
     * @notice Admin resolves a challenge
     * @param conditionId The market condition ID
     * @param challengeId The unique challenge ID (emitted in ChallengeSubmitted event)
     * @param accepted True if challenge is correct, false if incorrect
     * 
     * @dev Admin Actions After Resolution:
     *   - If accepted: Admin MUST call MarketFactory.updateMarketResolution(conditionId, challenge.proposedOutcome)
     *   - If rejected: NO ACTION NEEDED - stake automatically slashed to treasury
     */
    function resolveChallenge(
        bytes32 conditionId,
        bytes32 challengeId,
        bool accepted
    ) external nonReentrant {
        require(msg.sender == owner(), "!auth");

        uint256 count = challengeCount[conditionId];
        bool found = false;
        uint256 challengeIndex;

        // Find challenge by ID
        for (uint256 i = 0; i < count; ) {
            if (challenges[conditionId][i].challengeId == challengeId) {
                found = true;
                challengeIndex = i;
                break;
            }
            unchecked { ++i; }
        }

        require(found, "!challenge");
        Challenge storage challenge = challenges[conditionId][challengeIndex];
        require(challenge.status == ChallengeStatus.Pending, "!pending");

        // Perform transfer first (interaction)
        if (accepted) {
            // Challenge was correct - return stake to challenger
            require(
                collateralToken.transfer(challenge.challenger, challenge.stakeAmount),
                "refund failed"
            );

            // ADMIN ACTION REQUIRED: If challenge accepted, market resolution MUST be updated
            // Admin must call MarketFactory.updateMarketResolution(conditionId, challenge.proposedOutcome)
            // This updates the market with the challenger's proposed outcome (the correct one)
            // Example: factory.updateMarketResolution(conditionId, challenge.proposedOutcome)
        } else {
            // Challenge was wrong - stake is automatically slashed and sent to treasury
            // NO ADMIN ACTION NEEDED: Slashing is automatic, funds go directly to treasury
            // Treasury address is same as Router's protocolTreasury (receives protocol fees)
            // Admin does not need to manually withdraw or manage slashed stakes
            require(
                collateralToken.transfer(treasury, challenge.stakeAmount),
                "slash transfer failed"
            );
            emit StakeSlashed(challenge.challengeId, challenge.challenger, challenge.stakeAmount, treasury);
        }

        // Update state after successful transfer (effects)
        challenge.status = accepted ? ChallengeStatus.Accepted : ChallengeStatus.Rejected;
        challenge.resolver = msg.sender;
        challenge.resolvedTime = block.timestamp;

        emit ChallengeResolved(challenge.challengeId, conditionId, accepted, msg.sender);
    }

    /**
     * @notice Finalize market after challenge window closes
     * @dev Can be called by anyone after challenge window + all challenges resolved
     * @param conditionId The market condition ID
     */
    function finalizeMarket(bytes32 conditionId) external {
        IMarketFactory.Market memory market = marketFactory.getMarket(conditionId);
        require(market.resolved, "!resolved");

        uint256 resolutionTime = _getResolutionTime(conditionId);
        require(block.timestamp > resolutionTime + challengeWindow, "window open");

        // Check all challenges are resolved
        uint256 count = challengeCount[conditionId];
        for (uint256 i = 0; i < count; ) {
            Challenge memory challenge = challenges[conditionId][i];
            require(challenge.status != ChallengeStatus.Pending, "pending challenges");
            unchecked { ++i; }
        }

        emit ChallengeWindowClosed(conditionId);
    }

    /**
     * @notice Check if market can accept challenges
     * @param conditionId The market condition ID
     * @return isOpen True if challenge window is open
     * @return timeRemaining Seconds remaining in challenge window (0 if closed)
     */
    function canChallenge(bytes32 conditionId) external view returns (bool isOpen, uint256 timeRemaining) {
        IMarketFactory.Market memory market = marketFactory.getMarket(conditionId);
        if (!market.resolved || market.fpmm == address(0)) {
            return (false, 0);
        }

        uint256 resolutionTime = _getResolutionTime(conditionId);
        uint256 windowEnd = resolutionTime + challengeWindow;

        if (block.timestamp > windowEnd) {
            return (false, 0);
        }

        timeRemaining = windowEnd - block.timestamp;
        return (true, timeRemaining);
    }

    /**
     * @notice Check if user can claim winnings (challenge window must be closed)
     * @param conditionId The market condition ID
     * @return canClaim True if claims are allowed
     * @return reason Reason if cannot claim
     */
    function canClaimWinnings(bytes32 conditionId) external view returns (bool canClaim, string memory reason) {
        IMarketFactory.Market memory market = marketFactory.getMarket(conditionId);
        
        if (!market.resolved) {
            return (false, "Market not resolved");
        }

        uint256 resolutionTime = _getResolutionTime(conditionId);
        if (block.timestamp <= resolutionTime + challengeWindow) {
            return (false, "Challenge window still open");
        }

        // Check if there are pending challenges
        uint256 count = challengeCount[conditionId];
        for (uint256 i = 0; i < count; ) {
            Challenge memory challenge = challenges[conditionId][i];
            if (challenge.status == ChallengeStatus.Pending) {
                return (false, "Pending challenges exist");
            }
            unchecked { ++i; }
        }

        return (true, "");
    }

    /**
     * @notice Get all challenges for a market
     * @param conditionId The market condition ID
     * @return All challenges for this market
     */
    function getChallenges(bytes32 conditionId) external view returns (Challenge[] memory) {
        uint256 count = challengeCount[conditionId];
        Challenge[] memory result = new Challenge[](count);
        for (uint256 i = 0; i < count; ) {
            result[i] = challenges[conditionId][i];
            unchecked { ++i; }
        }
        return result;
    }

    /**
     * @notice Get a specific challenge by index
     * @param conditionId The market condition ID
     * @param challengeIndex The index of the challenge
     * @return The challenge struct
     */
    function getChallenge(bytes32 conditionId, uint256 challengeIndex) external view returns (Challenge memory) {
        require(challengeIndex < challengeCount[conditionId], "!challenge");
        return challenges[conditionId][challengeIndex];
    }

    /**
     * @notice Get challenge details by challengeId with full market context (for admin review)
     * @dev Allows admin to look up challenge and get all market info without knowing conditionId
     * @param challengeId The unique challenge ID
     * @return challenge The challenge struct with full details (including description)
     * @return conditionId The market condition ID this challenge belongs to
     * @return marketInfo The market information (question, outcomes, resolution, etc.)
     * @return outcomeLabels Array of outcome labels for this market (e.g., ["YES", "NO"])
     * @return question The market question
     */
    function getChallengeById(bytes32 challengeId) external view returns (
        Challenge memory challenge,
        bytes32 conditionId,
        IMarketFactory.Market memory marketInfo,
        string[] memory outcomeLabels,
        string memory question
    ) {
        // Look up conditionId from challengeId
        conditionId = challengeToCondition[challengeId];
        require(conditionId != bytes32(0), "!challenge");
        
        // Find challenge
        uint256 count = challengeCount[conditionId];
        bool found = false;
        uint256 challengeIndex;
        
        for (uint256 i = 0; i < count; ) {
            if (challenges[conditionId][i].challengeId == challengeId) {
                found = true;
                challengeIndex = i;
                break;
            }
            unchecked { ++i; }
        }
        
        require(found, "!challenge");
        challenge = challenges[conditionId][challengeIndex];
        
        // Get market info
        marketInfo = marketFactory.getMarket(conditionId);
        
        // Get outcome labels
        outcomeLabels = new string[](marketInfo.outcomeCount);
        for (uint256 i = 0; i < marketInfo.outcomeCount; ) {
            outcomeLabels[i] = marketFactory.getOutcomeLabel(conditionId, i);
            unchecked { ++i; }
        }
        
        // Get question
        question = marketFactory.getQuestion(conditionId);
    }


    /**
     * @notice Get challenge details with market context (for admin review)
     * @param conditionId The market condition ID
     * @param challengeId The unique challenge ID
     * @return challenge The challenge struct with full details
     * @return marketInfo The market information
     * @return outcomeLabels Array of outcome labels for this market
     * @return question The market question
     */
    function getChallengeWithMarketInfo(
        bytes32 conditionId,
        bytes32 challengeId
    ) external view returns (
        Challenge memory challenge,
        IMarketFactory.Market memory marketInfo,
        string[] memory outcomeLabels,
        string memory question
    ) {
        // Find challenge
        uint256 count = challengeCount[conditionId];
        bool found = false;
        uint256 challengeIndex;
        
        for (uint256 i = 0; i < count; ) {
            if (challenges[conditionId][i].challengeId == challengeId) {
                found = true;
                challengeIndex = i;
                break;
            }
            unchecked { ++i; }
        }
        
        require(found, "!challenge");
        challenge = challenges[conditionId][challengeIndex];
        
        // Get market info
        marketInfo = marketFactory.getMarket(conditionId);
        
        // Get outcome labels
        outcomeLabels = new string[](marketInfo.outcomeCount);
        for (uint256 i = 0; i < marketInfo.outcomeCount; ) {
            outcomeLabels[i] = marketFactory.getOutcomeLabel(conditionId, i);
            unchecked { ++i; }
        }
        
        // Get question
        question = marketFactory.getQuestion(conditionId);
    }

    /**
     * @notice Withdraw any remaining collateral (only owner)
     * @dev Fallback function in case of edge cases or if treasury transfer fails
     * @param amount Amount to withdraw
     * @param to Recipient address
     */
    function withdrawCollateral(uint256 amount, address to) external onlyOwner {
        require(to != address(0), "!to");
        require(collateralToken.balanceOf(address(this)) >= amount, "insufficient");
        require(collateralToken.transfer(to, amount), "transfer failed");
    }

    /**
     * @notice Update challenge window duration (only owner)
     * @param newWindow New challenge window duration in seconds
     */
    function setChallengeWindow(uint256 newWindow) external onlyOwner {
        require(newWindow > 0, "!window");
        uint256 oldWindow = challengeWindow;
        challengeWindow = newWindow;
        emit ChallengeWindowUpdated(oldWindow, newWindow);
    }

    /**
     * @notice Update challenge stake amount (only owner)
     * @param newStake New challenge stake amount (in collateral token decimals)
     */
    function setChallengeStake(uint256 newStake) external onlyOwner {
        require(newStake > 0, "!stake");
        uint256 oldStake = challengeStake;
        challengeStake = newStake;
        emit ChallengeStakeUpdated(oldStake, newStake);
    }

    /**
     * @notice Update treasury address (only owner)
     * @param newTreasury New treasury address for slashed stakes
     */
    function setTreasury(address newTreasury) external onlyOwner {
        require(newTreasury != address(0), "!treasury");
        address oldTreasury = treasury;
        treasury = newTreasury;
        emit TreasuryUpdated(oldTreasury, newTreasury);
    }


    // Internal helpers

    function _hasChallenged(bytes32 conditionId, address challenger) internal view returns (bool) {
        uint256 count = challengeCount[conditionId];
        for (uint256 i = 0; i < count; ) {
            if (challenges[conditionId][i].challenger == challenger) {
                return true;
            }
            unchecked { ++i; }
        }
        return false;
    }

    function _getResolutionTime(bytes32 conditionId) internal view returns (uint256) {
        IMarketFactory.Market memory market = marketFactory.getMarket(conditionId);
        require(market.resolved, "!resolved");
        return market.resolutionTime;
    }

    // === UUPS Upgrade Authorization ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");
        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    uint256[50] private __gap;
}

