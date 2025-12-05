// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";

import {IConditionalTokens} from "./interfaces/IConditionalTokens.sol";
import {FixedProductMarketMaker} from "./FixedProductMarketMaker.sol";

contract MarketFactory is ReentrancyGuard {
    using Clones for address;

    // Dependencies
    IConditionalTokens public immutable conditionalTokens;
    IERC20 public immutable collateralToken;
    
    // FPMM implementation for cloning
    address public immutable fpmmImplementation;
    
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
        bytes32 oracleType;     // Oracle type identifier (e.g., keccak256("hockey"))
        // Store question, labels, and oracleData separately to avoid struct issues
    }

    // Separate storage for strings and bytes
    mapping(bytes32 => string) public marketQuestions;
    mapping(bytes32 => mapping(uint256 => string)) public outcomeLabels;
    mapping(bytes32 => bytes) public oracleData;  // Oracle-specific parameters

    // Access control
    address public admin;
    mapping(address => bool) public marketCreators;

    // Resolution module support (SEDA integration)
    mapping(address => bool) public resolutionModules;

    // Configuration
    uint256 public minLiquidity;
    uint256 private constant MIN_DURATION = 3600;
    uint256 private constant SETTLEMENT_WINDOW = 7 days; // Markets auto-invalidate if not resolved within 7 days

    // Events
    event MarketCreated(
        bytes32 indexed conditionId,
        address indexed fpmm,
        address indexed creator,
        uint256 endTime
    );
    event MarketResolved(bytes32 indexed conditionId, uint256 winningOutcome);
    event MarketInvalidated(bytes32 indexed conditionId);
    event RouterUpdated(address indexed newRouter);
    event AdminTransferred(address indexed oldAdmin, address indexed newAdmin);
    event MarketCreatorAdded(address indexed creator);
    event MarketCreatorRemoved(address indexed creator);
    event ResolutionModuleUpdated(address indexed module, bool enabled);

    modifier onlyAdmin() {
        require(msg.sender == admin, "!admin");
        _;
    }

    constructor(
        address _conditionalTokens,
        address _collateralToken,
        address _admin,
        address _fpmmImplementation
    ) {
        conditionalTokens = IConditionalTokens(_conditionalTokens);
        collateralToken = IERC20(_collateralToken);
        admin = _admin;
        
        // Use provided FPMM implementation (deployed separately to save gas)
        fpmmImplementation = _fpmmImplementation;
        
        minLiquidity = 100 * 1e6; // 100 USDC (6 decimals)
        marketCreators[_admin] = true;
    }

    function createMarket(
        string calldata question,
        string[] calldata labels,
        uint256 endTime,
        uint256 initialLiquidity,
        uint256[] calldata initialOdds,
        bytes32 _oracleType,        // NEW: Oracle type identifier
        bytes calldata _oracleData  // NEW: Oracle-specific parameters
    ) external nonReentrant returns (bytes32 conditionId) {
        // Validations
        require(marketCreators[msg.sender] || msg.sender == admin, "!auth");
        require(router != address(0), "!router");  // Ensure router is set
        require(bytes(question).length > 0 && bytes(question).length <= 500, "q");
        require(labels.length >= 2 && labels.length <= 3, "labels");  // Limit to 3
        require(endTime > block.timestamp + MIN_DURATION, "time");
        require(initialLiquidity >= minLiquidity, "liq");
        require(initialOdds.length == labels.length, "odds");
        
        // Validate odds sum to 10000
        uint256 oddsSum;
        for (uint256 i; i < initialOdds.length; ) {
            require(initialOdds[i] > 0, "odds0");
            oddsSum += initialOdds[i];
            unchecked { ++i; }
        }
        require(oddsSum == 10000, "odds!=10000");

        // Generate condition ID
        bytes32 questionId = keccak256(abi.encode(question, block.timestamp, marketCount));
        conditionId = conditionalTokens.prepareCondition(
            address(this),
            questionId,
            labels.length
        );
        
        require(markets[conditionId].fpmm == address(0), "exists");

        // Deploy FPMM clone
        address fpmm = fpmmImplementation.clone();
        
        // Initialize clone
        FixedProductMarketMaker(fpmm).initialize(
            address(conditionalTokens),
            address(collateralToken),
            conditionId,
            labels.length,
            admin,
            router,
            address(this)
        );

        // Store market data
        markets[conditionId] = Market({
            fpmm: fpmm,
            createdAt: uint32(block.timestamp),
            endTime: uint32(endTime),
            outcomeCount: uint8(labels.length),
            resolved: false,
            creator: msg.sender,
            winningOutcome: 0,
            oracleType: _oracleType      // Store oracle type
        });

        // Store strings and bytes separately
        marketQuestions[conditionId] = question;
        oracleData[conditionId] = _oracleData;  // Store oracle parameters
        for (uint256 i; i < labels.length; ) {
            outcomeLabels[conditionId][i] = labels[i];
            unchecked { ++i; }
        }

        conditionIdByIndex[marketCount] = conditionId;
        marketCount++;

        // Setup initial liquidity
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

    function _setupInitialLiquidity(
        bytes32 conditionId,
        address fpmm,
        uint256 outcomeCount,
        uint256 initialLiquidity,
        uint256[] calldata initialOdds
    ) private {
        // Calculate amounts based on odds
        uint256[] memory amounts = new uint256[](outcomeCount);
        uint256 PRECISION = 1e18;
        uint256 totalInverseOdds;

        for (uint256 i; i < outcomeCount; ) {
            totalInverseOdds += (10000 * PRECISION) / initialOdds[i];
            unchecked { ++i; }
        }

        // Calculate amounts
        uint256 totalAllocated;
        for (uint256 i; i < outcomeCount; ) {
            uint256 inverseOdd = (10000 * PRECISION) / initialOdds[i];
            amounts[i] = (initialLiquidity * inverseOdd) / totalInverseOdds;
            totalAllocated += amounts[i];
            unchecked { ++i; }
        }

        // Handle rounding dust: adjust largest amount to ensure sum = initialLiquidity
        if (totalAllocated != initialLiquidity) {
            uint256 maxIndex = 0;
            uint256 maxAmount = amounts[0];
            for (uint256 i = 1; i < outcomeCount; ) {
                if (amounts[i] > maxAmount) {
                    maxAmount = amounts[i];
                    maxIndex = i;
                }
                unchecked { ++i; }
            }

            // Adjust to absorb rounding error
            if (totalAllocated > initialLiquidity) {
                amounts[maxIndex] -= (totalAllocated - initialLiquidity);
            } else {
                amounts[maxIndex] += (initialLiquidity - totalAllocated);
            }
        }

        // Validate no zero amounts
        for (uint256 i; i < outcomeCount; ) {
            require(amounts[i] > 0, "dust");
            unchecked { ++i; }
        }

        // Transfer and split collateral
        require(collateralToken.transferFrom(msg.sender, address(this), initialLiquidity), "xfer");
        collateralToken.approve(address(conditionalTokens), initialLiquidity);
        
        uint256[] memory partition = _createPartition(outcomeCount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            initialLiquidity
        );
        
        // Add liquidity to FPMM
        conditionalTokens.setApprovalForAll(fpmm, true);
        uint256 lpTokens = FixedProductMarketMaker(fpmm).addLiquidity(amounts, 0);
        
        // Transfer LP tokens to creator
        IERC20(fpmm).transfer(msg.sender, lpTokens);
    }

    // Legacy admin resolution function
    function resolveMarket(bytes32 conditionId, uint256 winningOutcome) external nonReentrant onlyAdmin {
        resolveMarketInternal(conditionId, winningOutcome);
    }

    // Internal resolution function callable by admin or authorized resolution modules
    function resolveMarketInternal(bytes32 conditionId, uint256 winningOutcome) public nonReentrant {
        require(
            msg.sender == admin || resolutionModules[msg.sender],
            "!auth"
        );

        Market storage market = markets[conditionId];
        require(market.fpmm != address(0), "!market");
        require(!market.resolved, "resolved");
        require(block.timestamp >= market.endTime, "!ended");
        require(block.timestamp <= market.endTime + SETTLEMENT_WINDOW, "settlement expired");

        uint256[] memory payouts = new uint256[](market.outcomeCount);

        if (winningOutcome == type(uint256).max) {
            // Invalid market - equal payouts
            for (uint8 i; i < market.outcomeCount; ) {
                payouts[i] = 1;
                unchecked { ++i; }
            }
            emit MarketInvalidated(conditionId);
        } else {
            require(winningOutcome < market.outcomeCount, "!outcome");
            // Normal resolution
            for (uint8 i; i < market.outcomeCount; ) {
                payouts[i] = (i == winningOutcome) ? market.outcomeCount : 0;
                unchecked { ++i; }
            }
            emit MarketResolved(conditionId, winningOutcome);
        }

        conditionalTokens.reportPayouts(conditionId, payouts);
        market.resolved = true;
        market.winningOutcome = winningOutcome;
    }

    // Anyone can invalidate a market that wasn't settled within the settlement window
    function invalidateExpiredMarket(bytes32 conditionId) external nonReentrant {
        Market storage market = markets[conditionId];
        require(market.fpmm != address(0), "!market");
        require(!market.resolved, "resolved");
        require(block.timestamp > market.endTime + SETTLEMENT_WINDOW, "not expired");

        // Auto-invalidate with equal payouts
        uint256[] memory payouts = new uint256[](market.outcomeCount);
        for (uint8 i; i < market.outcomeCount; ) {
            payouts[i] = 1;
            unchecked { ++i; }
        }

        conditionalTokens.reportPayouts(conditionId, payouts);
        market.resolved = true;
        market.winningOutcome = type(uint256).max;

        emit MarketInvalidated(conditionId);
    }

    // Admin functions
    function setRouter(address newRouter) external onlyAdmin {
        require(newRouter != address(0), "!router");
        router = newRouter;

        // Update all active (unresolved) markets
        for (uint256 i = 0; i < marketCount; ) {
            bytes32 conditionId = conditionIdByIndex[i];
            Market memory market = markets[conditionId];
            if (!market.resolved) {
                FixedProductMarketMaker(market.fpmm).setRouter(newRouter);
            }
            unchecked { ++i; }
        }

        emit RouterUpdated(newRouter);
    }

    function setAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "0addr");
        emit AdminTransferred(admin, newAdmin);
        admin = newAdmin;
    }

    function addMarketCreator(address creator) external onlyAdmin {
        marketCreators[creator] = true;
        emit MarketCreatorAdded(creator);
    }

    function removeMarketCreator(address creator) external onlyAdmin {
        marketCreators[creator] = false;
        emit MarketCreatorRemoved(creator);
    }

    function setMinLiquidity(uint256 _minLiquidity) external onlyAdmin {
        minLiquidity = _minLiquidity;
    }

    function setResolutionModule(address module, bool enabled) external onlyAdmin {
        require(module != address(0), "0addr");
        resolutionModules[module] = enabled;
        emit ResolutionModuleUpdated(module, enabled);
    }

    // Market-specific pause controls
    function pauseMarket(bytes32 conditionId) external onlyAdmin {
        Market memory market = markets[conditionId];
        require(market.fpmm != address(0), "!market");
        FixedProductMarketMaker(market.fpmm).pause();
    }

    function unpauseMarket(bytes32 conditionId) external onlyAdmin {
        Market memory market = markets[conditionId];
        require(market.fpmm != address(0), "!market");
        FixedProductMarketMaker(market.fpmm).unpause();
    }

    // View functions
    function getMarket(bytes32 conditionId) external view returns (Market memory) {
        return markets[conditionId];
    }

    function getMarketQuestion(bytes32 conditionId) external view returns (string memory) {
        return marketQuestions[conditionId];
    }

    function getOracleData(bytes32 conditionId) external view returns (bytes memory) {
        return oracleData[conditionId];
    }

    function getOutcomeLabel(bytes32 conditionId, uint256 index) external view returns (string memory) {
        return outcomeLabels[conditionId][index];
    }

    function getAllOutcomeLabels(bytes32 conditionId) external view returns (string[] memory labels) {
        Market memory market = markets[conditionId];
        labels = new string[](market.outcomeCount);
        for (uint256 i; i < market.outcomeCount; ) {
            labels[i] = outcomeLabels[conditionId][i];
            unchecked { ++i; }
        }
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
}