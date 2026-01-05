// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {IConditionalTokens} from "./interfaces/IConditionalTokens.sol";
import {FixedProductMarketMaker} from "./FixedProductMarketMaker.sol";

contract MarketFactory is Initializable, UUPSUpgradeable, ReentrancyGuardUpgradeable, OwnableUpgradeable {

    // Dependencies (non-immutable in upgradeable contracts)
    IConditionalTokens public conditionalTokens;
    IERC20 public collateralToken;

    // FPMM implementation target (proxy logic)
    address public fpmmImplementation;

    // Router
    address public router;

    // Markets
    uint256 public marketCount;
    mapping(bytes32 => Market) public markets;
    mapping(uint256 => bytes32) public conditionIdByIndex;

    struct Market {
        address fpmm;
        uint32 createdAt;
        uint32 endTime;
        uint8 outcomeCount;
        bool resolved;
        address creator;
        uint256 winningOutcome;
        bytes32 oracleType;
        uint256 resolutionTime; // Timestamp when market was resolved (for challenge window)
    }

    // Separate storage for strings and bytes
    mapping(bytes32 => string) public marketQuestions;
    mapping(bytes32 => mapping(uint256 => string)) public outcomeLabels;
    mapping(bytes32 => bytes) public oracleData;
    mapping(bytes32 => bytes32) public questionIdByCondition; // conditionId => questionId

    // Access control
    address public admin;
    mapping(address => bool) public marketCreators;

    // Resolution module support
    mapping(address => bool) public resolutionModules;

    // Configuration
    uint256 public minLiquidity;
    uint256 private constant MIN_DURATION = 300;
    uint256 private constant SETTLEMENT_WINDOW = 7 days;

    // Events
    event MarketCreated(
        bytes32 indexed conditionId,
        address indexed fpmm,
        address indexed creator,
        uint256 endTime
    );
    event MarketResolved(bytes32 indexed conditionId, uint256 winningOutcome);
    event MarketResolutionUpdated(bytes32 indexed conditionId, uint256 oldOutcome, uint256 newOutcome);
    event MarketInvalidated(bytes32 indexed conditionId);
    event RouterUpdated(address indexed newRouter);
    event AdminTransferred(address indexed oldAdmin, address indexed newAdmin);
    event MarketCreatorAdded(address indexed creator);
    event MarketCreatorRemoved(address indexed creator);
    event ResolutionModuleUpdated(address indexed module, bool enabled);
    event FPMMImplementationUpdated(address indexed newImplementation);
    event UpgradeAuthorized(address indexed newImplementation, address indexed admin);


    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address _conditionalTokens,
        address _collateralToken,
        address _admin,
        address _fpmmImplementation
    ) external initializer {
        require(_conditionalTokens != address(0), "!ct");
        require(_collateralToken != address(0), "!collateral");
        require(_admin != address(0), "!admin");
        require(_fpmmImplementation != address(0), "!impl");

        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __Ownable_init();

        conditionalTokens = IConditionalTokens(_conditionalTokens);
        collateralToken = IERC20(_collateralToken);
        admin = _admin;
        fpmmImplementation = _fpmmImplementation;
        _transferOwnership(_admin);

        minLiquidity = 100 * 1e6; // 100 USDC
        marketCreators[_admin] = true;
    }

    function createMarket(
        string calldata question,
        string[] calldata labels,
        uint256 endTime,
        uint256 initialLiquidity,
        uint256[] calldata initialOdds,
        bytes32 _oracleType,
        bytes calldata _oracleData
    ) external nonReentrant returns (bytes32 conditionId) {
        require(marketCreators[msg.sender] || msg.sender == admin || msg.sender == owner(), "!auth");
        require(router != address(0), "!router");
        require(bytes(question).length > 0 && bytes(question).length <= 500, "q");
        require(labels.length >= 2 && labels.length <= 3, "labels");
        require(endTime > block.timestamp + MIN_DURATION, "time");
        require(initialLiquidity >= minLiquidity, "liq");
        require(initialOdds.length == labels.length, "odds");

        uint256 oddsSum;
        for (uint256 i; i < initialOdds.length; ) {
            require(initialOdds[i] > 0, "odds0");
            oddsSum += initialOdds[i];
            unchecked { ++i; }
        }
        require(oddsSum == 10000, "odds!=10000");

        bytes32 questionId = keccak256(abi.encode(question, block.timestamp, marketCount));
        conditionId = conditionalTokens.prepareCondition(
            address(this),
            questionId,
            labels.length
        );

        require(markets[conditionId].fpmm == address(0), "exists");
        
        // Store questionId for later use in updating payouts
        questionIdByCondition[conditionId] = questionId;

        // Deploy per-market UUPS proxy for the FPMM implementation
        address fpmm = address(
            new ERC1967Proxy(
                fpmmImplementation,
                abi.encodeWithSelector(
                    FixedProductMarketMaker.initialize.selector,
                    address(conditionalTokens),
                    address(collateralToken),
                    conditionId,
                    labels.length,
                    admin,
                    router,
                    address(this)
                )
            )
        );

        markets[conditionId] = Market({
            fpmm: fpmm,
            createdAt: uint32(block.timestamp),
            endTime: uint32(endTime),
            outcomeCount: uint8(labels.length),
            resolved: false,
            creator: msg.sender,
            winningOutcome: 0,
            oracleType: _oracleType,
            resolutionTime: 0
        });

        marketQuestions[conditionId] = question;
        oracleData[conditionId] = _oracleData;
        for (uint256 i; i < labels.length; ) {
            outcomeLabels[conditionId][i] = labels[i];
            unchecked { ++i; }
        }

        conditionIdByIndex[marketCount] = conditionId;
        marketCount++;

        _setupInitialLiquidity(
            conditionId,
            fpmm,
            labels.length,
            initialLiquidity,
            initialOdds
        );

        emit MarketCreated(conditionId, fpmm, msg.sender, endTime);
        return conditionId;
    }

    function setRouter(address newRouter) external onlyOwner {
        require(newRouter != address(0), "!router");
        router = newRouter;

        for (uint256 i = 0; i < marketCount; ) {
            bytes32 conditionId = conditionIdByIndex[i];
            Market memory market = markets[conditionId];
            if (!market.resolved && market.fpmm != address(0)) {
                FixedProductMarketMaker(market.fpmm).setRouter(newRouter);
            }
            unchecked { ++i; }
        }

        emit RouterUpdated(newRouter);
    }

    function setResolutionModule(address module, bool enabled) external onlyOwner {
        require(module != address(0), "!module");
        resolutionModules[module] = enabled;
        emit ResolutionModuleUpdated(module, enabled);
    }

    function setFPMMImplementation(address newImplementation) external onlyOwner {
        require(newImplementation != address(0), "!impl");
        require(newImplementation.code.length > 0, "!code");
        fpmmImplementation = newImplementation;
        emit FPMMImplementationUpdated(newImplementation);
    }

    // === RESOLUTION LOGIC ===

    /**
     * @notice Admin resolution entrypoint (owner or admin)
     * @dev Allows manual resolution without going through SEDA module.
     */
    function resolveMarket(bytes32 conditionId, uint256 winningOutcome) external {
        require(msg.sender == admin || msg.sender == owner(), "!auth");
        _resolveMarket(conditionId, winningOutcome);
    }

    /**
     * @notice Internal resolution entrypoint for SEDA modules
     * @dev Callable by registered resolution modules (e.g. SEDAResolutionModule) or admin/owner.
     */
    function resolveMarketInternal(bytes32 conditionId, uint256 winningOutcome) external {
        require(
            resolutionModules[msg.sender] || msg.sender == admin || msg.sender == owner(),
            "!auth"
        );
        _resolveMarket(conditionId, winningOutcome);
    }

    function _resolveMarket(bytes32 conditionId, uint256 winningOutcome) private {
        Market storage market = markets[conditionId];
        require(market.fpmm != address(0), "!market");
        require(!market.resolved, "resolved");

        // winningOutcome == type(uint256).max can represent "invalid / no outcome"
        require(
            winningOutcome < market.outcomeCount || winningOutcome == type(uint256).max,
            "!outcome"
        );

        market.resolved = true;
        market.winningOutcome = winningOutcome;
        market.resolutionTime = block.timestamp;

        // Report payouts to ConditionalTokens
        bytes32 questionId = questionIdByCondition[conditionId];
        require(questionId != bytes32(0), "!questionId");
        
        // Create payout array
        uint256[] memory payouts = new uint256[](market.outcomeCount);
        if (winningOutcome == type(uint256).max) {
            // Invalid market - all outcomes get equal payout
            for (uint256 i = 0; i < market.outcomeCount; ) {
                payouts[i] = 1;
                unchecked { ++i; }
            }
        } else {
            // Winner gets all, losers get nothing
            for (uint256 i = 0; i < market.outcomeCount; ) {
                payouts[i] = (i == winningOutcome) ? market.outcomeCount : 0;
                unchecked { ++i; }
            }
        }
        
        conditionalTokens.reportPayouts(questionId, payouts);

        emit MarketResolved(conditionId, winningOutcome);
    }

    /**
     * @notice Update market resolution after challenge is accepted
     * @dev Allows updating resolution when a challenge proves the original was wrong
     * @dev Also updates ConditionalTokens payouts so users can claim winnings correctly
     * @param conditionId The market condition ID
     * @param newWinningOutcome The corrected winning outcome
     */
    function updateMarketResolution(bytes32 conditionId, uint256 newWinningOutcome) external {
        require(msg.sender == admin || msg.sender == owner(), "!auth");
        
        Market storage market = markets[conditionId];
        require(market.fpmm != address(0), "!market");
        require(market.resolved, "!resolved"); // Must be already resolved to update

        // winningOutcome == type(uint256).max can represent "invalid / no outcome"
        require(
            newWinningOutcome < market.outcomeCount || newWinningOutcome == type(uint256).max,
            "!outcome"
        );

        uint256 oldOutcome = market.winningOutcome;
        market.winningOutcome = newWinningOutcome;
        // Note: resolutionTime is NOT updated - keeps original resolution time for challenge window

        // Update ConditionalTokens payouts so users can claim winnings for the corrected outcome
        bytes32 questionId = questionIdByCondition[conditionId];
        require(questionId != bytes32(0), "!questionId");
        
        // Create new payout array for the corrected outcome
        uint256[] memory payouts = new uint256[](market.outcomeCount);
        if (newWinningOutcome == type(uint256).max) {
            // Invalid market - all outcomes get equal payout
            for (uint256 i = 0; i < market.outcomeCount; ) {
                payouts[i] = 1;
                unchecked { ++i; }
            }
        } else {
            // Winner gets all, losers get nothing
            for (uint256 i = 0; i < market.outcomeCount; ) {
                payouts[i] = (i == newWinningOutcome) ? market.outcomeCount : 0;
                unchecked { ++i; }
            }
        }
        
        // Update payouts in ConditionalTokens (allows updating if implementation supports it)
        conditionalTokens.reportPayouts(questionId, payouts);

        emit MarketResolved(conditionId, newWinningOutcome);
        emit MarketResolutionUpdated(conditionId, oldOutcome, newWinningOutcome);
    }

    // View functions
    function getMarket(bytes32 conditionId) external view returns (Market memory) {
        return markets[conditionId];
    }

    function getOracleData(bytes32 conditionId) external view returns (bytes memory) {
        return oracleData[conditionId];
    }

    function getOutcomeLabel(bytes32 conditionId, uint256 index) external view returns (string memory) {
        return outcomeLabels[conditionId][index];
    }

    function getQuestion(bytes32 conditionId) external view returns (string memory) {
        return marketQuestions[conditionId];
    }

    // Internal helper
    function _createPartition(uint256 outcomeCount) private pure returns (uint256[] memory) {
        uint256[] memory partition = new uint256[](outcomeCount);
        for (uint256 i; i < outcomeCount; ) {
            partition[i] = 1 << i;
            unchecked { ++i; }
        }
        return partition;
    }

    // Internal function to set up initial liquidity for a new market
    function _setupInitialLiquidity(
        bytes32 conditionId,
        address fpmm,
        uint256 outcomeCount,
        uint256 initialLiquidity,
        uint256[] calldata initialOdds
    ) private {
        // Transfer collateral from creator to factory
        require(
            collateralToken.transferFrom(msg.sender, address(this), initialLiquidity),
            "xfer"
        );

        // Approve conditional tokens to split
        collateralToken.approve(address(conditionalTokens), initialLiquidity);

        // Split collateral into outcome tokens
        uint256[] memory partition = _createPartition(outcomeCount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            initialLiquidity
        );

        // Calculate amounts based on initial odds (inverse proportional)
        // Higher odds = lower probability = more tokens needed for that outcome
        uint256[] memory amounts = new uint256[](outcomeCount);
        uint256 totalInverseOdds;
        
        // Calculate sum of inverse odds
        for (uint256 i; i < outcomeCount; ) {
            // initialOdds[i] is in basis points (e.g., 5000 = 50%)
            // Inverse: (10000 / initialOdds[i]) = how many times less likely
            totalInverseOdds += (10000 * 1e18) / initialOdds[i];
            unchecked { ++i; }
        }

        // Allocate liquidity proportional to inverse odds
        uint256 totalAllocated;
        for (uint256 i; i < outcomeCount; ) {
            uint256 inverseOdd = (10000 * 1e18) / initialOdds[i];
            amounts[i] = (initialLiquidity * inverseOdd) / totalInverseOdds;
            totalAllocated += amounts[i];
            unchecked { ++i; }
        }

        // Handle rounding: adjust largest amount to ensure sum = initialLiquidity
        if (totalAllocated != initialLiquidity) {
            uint256 maxIndex;
            uint256 maxAmount = amounts[0];
            for (uint256 i = 1; i < outcomeCount; ) {
                if (amounts[i] > maxAmount) {
                    maxAmount = amounts[i];
                    maxIndex = i;
                }
                unchecked { ++i; }
            }
            
            if (totalAllocated > initialLiquidity) {
                amounts[maxIndex] -= (totalAllocated - initialLiquidity);
            } else {
                amounts[maxIndex] += (initialLiquidity - totalAllocated);
            }
        }

        // Approve FPMM to take outcome tokens
        conditionalTokens.setApprovalForAll(fpmm, true);

        // Add liquidity to FPMM (this is the first liquidity, so LP tokens will be minted)
        FixedProductMarketMaker(fpmm).addLiquidity(amounts, 0);

        // LP tokens are minted to factory - could transfer to creator if needed
        // For now, factory holds LP tokens (can be burned or transferred later)
    }

    // === UUPS UPGRADE AUTHORIZATION ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");

        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    uint256[50] private __gap;
}