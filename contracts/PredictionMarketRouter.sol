// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {IERC1155Receiver} from "@openzeppelin/contracts/token/ERC1155/IERC1155Receiver.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {IConditionalTokens} from "./interfaces/IConditionalTokens.sol";
import {CTHelpers} from "./libraries/CTHelpers.sol";

interface IMarketFactory {
    struct Market {
        address fpmm;
        uint32 createdAt;
        uint32 endTime;
        uint8 outcomeCount;
        bool resolved;
        address creator;
        uint256 winningOutcome;
    }
    
    function getMarket(bytes32 conditionId) external view returns (Market memory);
    function getOutcomeLabel(bytes32 conditionId, uint256 index) external view returns (string memory);
}

interface IFPMM {
    function tradingActive() external view returns (bool);
    function paused() external view returns (bool);
    function getReserves() external view returns (uint256[] memory);
    function addLiquidity(uint256[] calldata amounts, uint256 minLPTokens) external returns (uint256);
    function swap(uint256 fromOutcome, uint256 toOutcome, uint256 amountIn, uint256 minAmountOut) external returns (uint256);
    function swapMultiple(uint256[] calldata amountsIn, uint256 targetOutcome, uint256 minAmountOut) external returns (uint256);
    function calculateSwapOutput(uint256 fromOutcome, uint256 toOutcome, uint256 amountIn) external view returns (uint256);
    function calculatePrice(uint256 outcome) external view returns (uint256);
    function removeLiquidity(uint256 lpTokenAmount, uint256[] calldata minAmounts) external returns (uint256[] memory);
}

contract PredictionMarketRouter is Initializable, UUPSUpgradeable, ReentrancyGuardUpgradeable, OwnableUpgradeable, IERC1155Receiver {
    // Dependencies (non-immutable in upgradeable contracts)
    IConditionalTokens public conditionalTokens;
    IERC20 public collateralToken;
    IMarketFactory public factory;

    // Fee configuration
    uint256 private constant PROTOCOL_FEE_BPS = 30; // 0.3%
    address public protocolTreasury;

    // State
    bool public paused;

    // Events
    event OutcomePurchased(
        address indexed buyer,
        bytes32 indexed conditionId,
        uint8 outcomeIndex,
        uint256 collateralSpent,
        uint256 tokensReceived
    );

    event OutcomeSold(
        address indexed seller,
        bytes32 indexed conditionId,
        uint8 outcomeIndex,
        uint256 collateralReceived,
        uint256 tokensSold
    );

    event LiquidityProvided(
        address indexed provider,
        bytes32 indexed conditionId,
        uint256 collateralAmount,
        uint256 lpTokens
    );

    event LiquidityRemoved(
        address indexed user,
        bytes32 indexed conditionId,
        uint256 lpTokensBurned
    );

    event WinningsClaimed(
        address indexed claimer,
        bytes32 indexed conditionId,
        uint256 amount
    );

    event UpgradeAuthorized(address indexed newImplementation, address indexed admin);


    modifier whenNotPaused() {
        require(!paused, "paused");
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address _conditionalTokens,
        address _collateralToken,
        address _factory,
        address _protocolTreasury,
        address _admin
    ) external initializer {
        require(_conditionalTokens != address(0), "!ct");
        require(_collateralToken != address(0), "!collateral");
        require(_factory != address(0), "!factory");
        require(_protocolTreasury != address(0), "!treasury");
        require(_admin != address(0), "!admin");

        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __Ownable_init();

        conditionalTokens = IConditionalTokens(_conditionalTokens);
        collateralToken = IERC20(_collateralToken);
        factory = IMarketFactory(_factory);
        protocolTreasury = _protocolTreasury;
        _transferOwnership(_admin);
        paused = false;
    }

    // === Your existing functions (buyOutcome, sellOutcome, etc.) ===

    function buyOutcome(
        bytes32 conditionId,
        uint8 outcomeIndex,
        uint256 collateralAmount,
        uint256 minOutcomeTokens
    ) external nonReentrant whenNotPaused returns (uint256 outcomeTokensReceived) {
        uint256 protocolFee = (collateralAmount * PROTOCOL_FEE_BPS) / 10000;
        uint256 totalRequired = collateralAmount + protocolFee;

        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");
        require(!market.resolved, "resolved");
        require(block.timestamp < market.endTime, "ended");

        IFPMM fpmm = IFPMM(market.fpmm);
        require(fpmm.tradingActive(), "!active");
        require(!fpmm.paused(), "paused");

        require(
            collateralToken.transferFrom(msg.sender, address(this), totalRequired),
            "xfer"
        );

        if (protocolFee > 0) {
            require(collateralToken.transfer(protocolTreasury, protocolFee), "fee");
        }

        collateralToken.approve(address(conditionalTokens), collateralAmount);
        uint256[] memory partition = _createPartition(market.outcomeCount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            collateralAmount
        );

        conditionalTokens.setApprovalForAll(market.fpmm, true);

        uint256 additionalTokens;
        if (market.outcomeCount == 2) {
            uint8 otherOutcome = outcomeIndex == 0 ? 1 : 0;
            additionalTokens = fpmm.swap(otherOutcome, outcomeIndex, collateralAmount, 0);
        } else {
            uint256[] memory amountsIn = new uint256[](market.outcomeCount);
            for (uint8 i; i < market.outcomeCount; ) {
                amountsIn[i] = (i == outcomeIndex) ? 0 : collateralAmount;
                unchecked { ++i; }
            }
            additionalTokens = fpmm.swapMultiple(amountsIn, outcomeIndex, 0);
        }

        outcomeTokensReceived = collateralAmount + additionalTokens;
        require(outcomeTokensReceived >= minOutcomeTokens, "slip");

        uint256 positionId = CTHelpers.positionIdFor(collateralToken, conditionId, outcomeIndex);
        conditionalTokens.safeTransferFrom(
            address(this),
            msg.sender,
            positionId,
            outcomeTokensReceived,
            ""
        );

        emit OutcomePurchased(
            msg.sender,
            conditionId,
            outcomeIndex,
            totalRequired,
            outcomeTokensReceived
        );
    }

    /**
     * @notice Sell outcome tokens back to the FPMM before market ends
     * @dev Collateral from the swap goes to Router temporarily, fee is taken, remainder sent to user
     * @param conditionId Market condition ID
     * @param outcomeIndex Outcome to sell
     * @param outcomeTokensToSell Amount of outcome tokens to sell
     * @param minCollateralOut Minimum net collateral expected after protocol fee
     * @return collateralReceived Net collateral user receives after fee
     */
    function sellOutcome(
        bytes32 conditionId,
        uint8 outcomeIndex,
        uint256 outcomeTokensToSell,
        uint256 minCollateralOut
    ) external nonReentrant whenNotPaused returns (uint256 collateralReceived) {
        require(outcomeTokensToSell > 0, "0 amount");

        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");
        require(!market.resolved, "resolved");
        require(block.timestamp < market.endTime, "ended");

        IFPMM fpmm = IFPMM(market.fpmm);
        require(fpmm.tradingActive(), "!active");
        require(!fpmm.paused(), "paused");

        // Only binary markets are supported for collateral exit
        require(market.outcomeCount == 2, "only binary sell");

        // Transfer user's outcome tokens to Router
        uint256 positionId = CTHelpers.positionIdFor(collateralToken, conditionId, outcomeIndex);
        conditionalTokens.safeTransferFrom(
            msg.sender,
            address(this),
            positionId,
            outcomeTokensToSell,
            ""
        );

        // Approve FPMM to pull tokens for the swap leg
        conditionalTokens.setApprovalForAll(market.fpmm, true);

        // Read pool state
        uint256[] memory reserves = fpmm.getReserves();
        uint8 otherOutcome = outcomeIndex == 0 ? 1 : 0;
        uint256 reserveIn = reserves[outcomeIndex];
        uint256 reserveOut = reserves[otherOutcome];

        // Compute optimal amount of the sold outcome to swap for the opposite outcome
        uint256 swapAmountIn = _calcOptimalSwapAmount(outcomeTokensToSell, reserveIn, reserveOut);

        // Execute the swap (can be zero if pool is extremely imbalanced)
        uint256 otherOutcomeReceived = 0;
        if (swapAmountIn > 0) {
            otherOutcomeReceived = fpmm.swap(outcomeIndex, otherOutcome, swapAmountIn, 0);
        }

        // Remaining sold-outcome tokens kept for assembling complete sets
        uint256 soldOutcomeRemaining = outcomeTokensToSell - swapAmountIn;

        // Complete sets = min(kept sold tokens, opposite tokens acquired)
        uint256 setsToMerge = _min(soldOutcomeRemaining, otherOutcomeReceived);
        require(setsToMerge > 0, "no collateral");

        // Form partition for a binary market and redeem complete sets to collateral
        uint256[] memory partition = _createPartition(2);
        
        // Merge complete sets - this transfers collateral back to router
        // Amount merged equals collateral received (1:1 ratio)
        conditionalTokens.mergePositions(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            setsToMerge
        );
        
        // Collateral received equals the number of complete sets merged
        collateralReceived = setsToMerge;

        // Protocol fee on redeemed collateral
        uint256 protocolFee = (collateralReceived * PROTOCOL_FEE_BPS) / 10000;
        uint256 netCollateral = collateralReceived - protocolFee;

        // Slippage check on net collateral delivered to the user
        require(netCollateral >= minCollateralOut, "slip");

        // Fee and user payout
        if (protocolFee > 0) {
            require(collateralToken.transfer(protocolTreasury, protocolFee), "fee xfer");
        }
        require(collateralToken.transfer(msg.sender, netCollateral), "user xfer");

        // Return any dust outcome tokens to the user
        uint256 soldDust = soldOutcomeRemaining - setsToMerge;
        uint256 otherDust = otherOutcomeReceived - setsToMerge;
        if (soldDust > 0) {
            conditionalTokens.safeTransferFrom(address(this), msg.sender, positionId, soldDust, "");
        }
        if (otherDust > 0) {
            uint256 otherPositionId = CTHelpers.positionIdFor(collateralToken, conditionId, otherOutcome);
            conditionalTokens.safeTransferFrom(address(this), msg.sender, otherPositionId, otherDust, "");
        }

        emit OutcomeSold(
            msg.sender,
            conditionId,
            outcomeIndex,
            collateralReceived,      // total before fee
            outcomeTokensToSell
        );

        return netCollateral;
    }

    function getExpectedOutput( // Get output for buy
        bytes32 conditionId,
        uint8 outcomeIndex,
        uint256 collateralAmount
    ) external view returns (uint256 expectedOutcome, uint256 protocolFee) {
        protocolFee = (collateralAmount * PROTOCOL_FEE_BPS) / 10000;

        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");

        IFPMM fpmm = IFPMM(market.fpmm);
        require(fpmm.tradingActive(), "!active");

        uint256 swapOutput;
        if (market.outcomeCount == 2) {
            uint8 otherOutcome = outcomeIndex == 0 ? 1 : 0;
            swapOutput = fpmm.calculateSwapOutput(otherOutcome, outcomeIndex, collateralAmount);
        } else {
            uint256[] memory reserves = fpmm.getReserves();
            uint256 k = reserves[0];
            for (uint256 i = 1; i < market.outcomeCount; ) {
                k = k * reserves[i];
                unchecked { ++i; }
            }

            uint256 productOthers = 1;
            for (uint256 i; i < market.outcomeCount; ) {
                if (i == outcomeIndex) {
                    productOthers = productOthers * reserves[i];
                } else {
                    productOthers = productOthers * (reserves[i] + collateralAmount);
                }
                unchecked { ++i; }
            }

            uint256 newTargetReserve = k / productOthers;
            swapOutput = reserves[outcomeIndex] - newTargetReserve;
        }

        expectedOutcome = collateralAmount + swapOutput;
    }

    function getExpectedInput( // For sell
        bytes32 conditionId,
        uint8 outcomeIndex,
        uint256 outcomeTokensToSell
    ) external view returns (uint256 expectedCollateral, uint256 protocolFee) {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");

        IFPMM fpmm = IFPMM(market.fpmm);

        uint256 collateralOut;
        if (market.outcomeCount == 2) {
            uint8 otherOutcome = outcomeIndex == 0 ? 1 : 0;
            collateralOut = fpmm.calculateSwapOutput(outcomeIndex, otherOutcome, outcomeTokensToSell);
        } else {
            uint256[] memory reserves = fpmm.getReserves();
            uint256 k = reserves[0];
            for (uint256 i = 1; i < market.outcomeCount; ) {
                k = k * reserves[i];
                unchecked { ++i; }
            }

            uint256 productOthers = k / reserves[outcomeIndex];
            uint256 newTargetReserve = reserves[outcomeIndex] - outcomeTokensToSell;
            uint256 newProductOthers = k / newTargetReserve;
            collateralOut = newProductOthers - productOthers;
        }

        protocolFee = (collateralOut * PROTOCOL_FEE_BPS) / 10000;
        expectedCollateral = collateralOut - protocolFee;
    }

    function addLiquiditySimple(
        bytes32 conditionId,
        uint256 collateralAmount,
        uint256 minLPTokens
    ) external nonReentrant whenNotPaused returns (uint256 lpTokensMinted) {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");
        
        IFPMM fpmm = IFPMM(market.fpmm);
        
        require(
            collateralToken.transferFrom(msg.sender, address(this), collateralAmount),
            "xfer"
        );
        
        collateralToken.approve(address(conditionalTokens), collateralAmount);
        uint256[] memory partition = _createPartition(market.outcomeCount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            collateralAmount
        );

        uint256[] memory reserves = fpmm.getReserves();
        uint256 totalReserves;
        for (uint256 i; i < reserves.length; ) {
            totalReserves += reserves[i];
            unchecked { ++i; }
        }

        uint256[] memory amountsToAdd = new uint256[](market.outcomeCount);
        for (uint8 i; i < market.outcomeCount; ) {
            amountsToAdd[i] = (collateralAmount * reserves[i]) / totalReserves;
            unchecked { ++i; }
        }

        conditionalTokens.setApprovalForAll(market.fpmm, true);
        lpTokensMinted = fpmm.addLiquidity(amountsToAdd, minLPTokens);
        
        IERC20(market.fpmm).transfer(msg.sender, lpTokensMinted);

        uint256 totalUsed;
        for (uint8 i; i < market.outcomeCount; ) {
            totalUsed += amountsToAdd[i];
            unchecked { ++i; }
        }
        
        uint256 unusedCollateral = collateralAmount - totalUsed;
        if (unusedCollateral > 0) {
            conditionalTokens.mergePositions(
                collateralToken,
                bytes32(0),
                conditionId,
                partition,
                unusedCollateral
            );
            collateralToken.transfer(msg.sender, unusedCollateral);
        }

        emit LiquidityProvided(msg.sender, conditionId, collateralAmount, lpTokensMinted);
    }

    function removeLiquidity(
        bytes32 conditionId,
        uint256 lpTokens,
        uint256[] calldata minAmountsOut
    ) external nonReentrant whenNotPaused returns (uint256[] memory amountsOut) {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");

        IFPMM fpmm = IFPMM(market.fpmm);

        IERC20(market.fpmm).transferFrom(msg.sender, address(this), lpTokens);
        IERC20(market.fpmm).approve(market.fpmm, lpTokens);

        amountsOut = fpmm.removeLiquidity(lpTokens, minAmountsOut);

        for (uint256 i = 0; i < amountsOut.length; ) {
            if (amountsOut[i] > 0) {
                uint256 positionId = CTHelpers.positionIdFor(collateralToken, conditionId, i);
                conditionalTokens.safeTransferFrom(
                    address(this),
                    msg.sender,
                    positionId,
                    amountsOut[i],
                    ""
                );
            }
            unchecked { ++i; }
        }

        emit LiquidityRemoved(msg.sender, conditionId, lpTokens);
    }

    function claimWinnings(bytes32 conditionId) external nonReentrant returns (uint256 collateralReceived) {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.resolved, "!resolved");

        uint256[] memory indexSets = _createPartition(market.outcomeCount);
        
        for (uint256 i; i < indexSets.length; ) {
            uint256 positionId = CTHelpers.positionIdFor(collateralToken, conditionId, i);
            uint256 userBalance = conditionalTokens.balanceOf(msg.sender, positionId);
            if (userBalance > 0) {
                conditionalTokens.safeTransferFrom(
                    msg.sender,
                    address(this),
                    positionId,
                    userBalance,
                    ""
                );
            }
            unchecked { ++i; }
        }
        
        collateralReceived = conditionalTokens.redeemPositions(
            collateralToken,
            bytes32(0),
            conditionId,
            indexSets
        );
        
        if (collateralReceived > 0) {
            require(collateralToken.transfer(msg.sender, collateralReceived), "xfer");
        }
        
        emit WinningsClaimed(msg.sender, conditionId, collateralReceived);
    }

    function getPoolInfo(bytes32 conditionId)
        external
        view
        returns (
            uint256[] memory reserves,
            uint256[] memory prices,
            uint256 totalLiquidity,
            uint256 lpSupply,
            string[] memory outcomeLabels
        )
    {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");

        IFPMM fpmm = IFPMM(market.fpmm);

        reserves = fpmm.getReserves();

        totalLiquidity = 0;
        for (uint256 i = 0; i < reserves.length; ) {
            totalLiquidity += reserves[i];
            unchecked { ++i; }
        }

        prices = new uint256[](reserves.length);
        for (uint256 i = 0; i < reserves.length; ) {
            prices[i] = fpmm.calculatePrice(i);
            unchecked { ++i; }
        }

        lpSupply = IERC20(market.fpmm).totalSupply();

        outcomeLabels = new string[](market.outcomeCount);
        for (uint8 i = 0; i < market.outcomeCount; ) {
            outcomeLabels[i] = factory.getOutcomeLabel(conditionId, i);
            unchecked { ++i; }
        }
    }

    // Admin functions
    function pause() external onlyOwner {
        paused = true;
    }

    function unpause() external onlyOwner {
        paused = false;
    }

    /// @notice Backwards-compatible admin setter (aliases to transferOwnership)
    function setAdmin(address newAdmin) external onlyOwner {
        require(newAdmin != address(0), "0addr");
        _transferOwnership(newAdmin);
    }

    // IERC1155Receiver implementation
    function onERC1155Received(
        address,
        address,
        uint256,
        uint256,
        bytes calldata
    ) external view override returns (bytes4) {
        require(msg.sender == address(conditionalTokens), "!ct");
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(
        address,
        address,
        uint256[] calldata,
        uint256[] calldata,
        bytes calldata
    ) external view override returns (bytes4) {
        require(msg.sender == address(conditionalTokens), "!ct");
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4 interfaceId) external pure override returns (bool) {
        return interfaceId == type(IERC1155Receiver).interfaceId;
    }

    // Internal helpers
    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }

    // Optimal swap amount for binary market to maximize complete sets:
    // s = (sqrt((L - X)^2 + 4 * X * rIn) - (L - X)) / 2
    // where L = rIn + rOut, X = amount sold, rIn/rOut are pool reserves.
    function _calcOptimalSwapAmount(
        uint256 amountSold,
        uint256 reserveIn,
        uint256 reserveOut
    ) private pure returns (uint256) {
        if (amountSold == 0) return 0;

        uint256 L = reserveIn + reserveOut;
        uint256 term = L > amountSold ? L - amountSold : 0;

        uint256 discriminant = term * term + (amountSold * reserveIn << 2);
        uint256 sqrtDisc = _sqrt(discriminant);

        if (sqrtDisc <= term) return 0;
        uint256 numerator = sqrtDisc - term;
        return numerator / 2;
    }

    // Simple Babylonian sqrt
    function _sqrt(uint256 x) private pure returns (uint256) {
        if (x == 0) return 0;
        uint256 z = (x + 1) / 2;
        uint256 y = x;
        while (z < y) {
            y = z;
            z = (x / z + z) / 2;
        }
        return y;
    }

    function _createPartition(uint256 n) private pure returns (uint256[] memory) {
        uint256[] memory part = new uint256[](n);
        for (uint256 i; i < n; ) {
            part[i] = 1 << i;
            unchecked { ++i; }
        }
        return part;
    }

    // === UUPS Upgrade Authorization ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");

        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    uint256[50] private __gap;
}