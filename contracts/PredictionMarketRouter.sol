// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {IERC1155Receiver} from "@openzeppelin/contracts/token/ERC1155/IERC1155Receiver.sol";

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

contract PredictionMarketRouter is IERC1155Receiver, ReentrancyGuard {
    // Dependencies
    IConditionalTokens public immutable conditionalTokens;
    IERC20 public immutable collateralToken;
    IMarketFactory public immutable factory;

    // Fee configuration
    uint256 private constant PROTOCOL_FEE_BPS = 30; // 0.3%
    address public immutable protocolTreasury;

    // State
    bool public paused;
    address public admin;

    // Events
    event OutcomePurchased(
        address indexed buyer,
        bytes32 indexed conditionId,
        uint8 outcomeIndex,
        uint256 collateralSpent,
        uint256 tokensReceived
    );

    event OutcomeSold(
        address indexed buyer,
        bytes32 indexed conditionId,
        uint8 outcomeIndex,
        uint256 collateralSpent,
        uint256 tokensReceived
    );
    event LiquidityProvided(
        address indexed provider,
        bytes32 indexed conditionId,
        uint256 collateralAmount,
        uint256 lpTokens
    );
    event WinningsClaimed(
        address indexed claimer,
        bytes32 indexed conditionId,
        uint256 amount
    );

    event LiquidityRemoved(
        address  user,
        uint256 lpTokens

    );

    modifier onlyAdmin() {
        require(msg.sender == admin, "!admin");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "paused");
        _;
    }

    constructor(
        address _conditionalTokens,
        address _collateralToken,
        address _factory,
        address _protocolTreasury,
        address _admin
    ) {
        conditionalTokens = IConditionalTokens(_conditionalTokens);
        collateralToken = IERC20(_collateralToken);
        factory = IMarketFactory(_factory);
        protocolTreasury = _protocolTreasury;
        admin = _admin;
    }

    function buyOutcome(
        bytes32 conditionId,
        uint8 outcomeIndex,
        uint256 collateralAmount,
        uint256 minOutcomeTokens
    ) external nonReentrant whenNotPaused returns (uint256 outcomeTokensReceived) {
        // Calculate fees
        uint256 protocolFee = (collateralAmount * PROTOCOL_FEE_BPS) / 10000;
        uint256 totalRequired = collateralAmount + protocolFee;

        // Get market info
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");
        require(!market.resolved, "resolved");
        require(block.timestamp < market.endTime, "ended");

        // Check FPMM status
        IFPMM fpmm = IFPMM(market.fpmm);
        require(fpmm.tradingActive(), "!active");
        require(!fpmm.paused(), "paused");

        // Transfer collateral
        require(
            collateralToken.transferFrom(msg.sender, address(this), totalRequired),
            "xfer"
        );
        
        // Send protocol fee
        if (protocolFee > 0) {
            require(collateralToken.transfer(protocolTreasury, protocolFee), "fee");
        }

        // Split position
        collateralToken.approve(address(conditionalTokens), collateralAmount);
        uint256[] memory partition = _createPartition(market.outcomeCount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            collateralAmount
        );

        // Approve FPMM
        conditionalTokens.setApprovalForAll(market.fpmm, true);

        // Execute swap
        uint256 additionalTokens;
        if (market.outcomeCount == 2) {
            // Binary market
            uint8 otherOutcome = outcomeIndex == 0 ? 1 : 0;
            additionalTokens = fpmm.swap(otherOutcome, outcomeIndex, collateralAmount, 0);
        } else {
            // Multi-outcome market
            uint256[] memory amountsIn = new uint256[](market.outcomeCount);
            for (uint8 i; i < market.outcomeCount; ) {
                amountsIn[i] = (i == outcomeIndex) ? 0 : collateralAmount;
                unchecked { ++i; }
            }
            additionalTokens = fpmm.swapMultiple(amountsIn, outcomeIndex, 0);
        }

        outcomeTokensReceived = collateralAmount + additionalTokens;
        require(outcomeTokensReceived >= minOutcomeTokens, "slip");

        // Transfer outcome tokens to buyer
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
     * @param conditionId Market condition ID
     * @param outcomeIndex Outcome to sell (0, 1, or 2)
     * @param outcomeTokensToSell Amount of outcome tokens to sell
     * @param minCollateralOut Minimum collateral (USDC) to receive (slippage protection)
     * @return collateralReceived Amount of USDC received from the sale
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

        // Calculate protocol fee on received collateral (0.3%)
        uint256 protocolFeeBPS = PROTOCOL_FEE_BPS;

        // Transfer user's outcome tokens to router
        uint256 positionId = CTHelpers.positionIdFor(collateralToken, conditionId, outcomeIndex);
        conditionalTokens.safeTransferFrom(
            msg.sender,
            address(this),
            positionId,
            outcomeTokensToSell,
            ""
        );

        // Approve FPMM to pull tokens
        conditionalTokens.setApprovalForAll(market.fpmm, true);

        // Execute reverse swap: sell target outcome for collateral
        uint256 collateralOut;
        if (market.outcomeCount == 2) {
            uint8 otherOutcome = outcomeIndex == 0 ? 1 : 0;
            collateralOut = fpmm.swap(outcomeIndex, otherOutcome, outcomeTokensToSell, 0);
        } else {
            // Multi-outcome: sell target to all others proportionally
            uint256[] memory amountsIn = new uint256[](market.outcomeCount);
            amountsIn[outcomeIndex] = outcomeTokensToSell;
            collateralOut = fpmm.swapMultiple(amountsIn, type(uint8).max, 0); // type(uint8).max = no target
        }

        require(collateralOut >= minCollateralOut, "slip");

        // Take protocol fee
        uint256 protocolFee = (collateralOut * protocolFeeBPS) / 10000;
        uint256 netCollateral = collateralOut - protocolFee;

        if (protocolFee > 0) {
            require(collateralToken.transfer(protocolTreasury, protocolFee), "fee");
        }

        // Send net collateral to user
        require(collateralToken.transfer(msg.sender, netCollateral), "xfer");

        emit OutcomeSold( // Reuse event or create OutcomeSold
            msg.sender,
            conditionId,
            outcomeIndex,
            netCollateral + protocolFee,
            outcomeTokensToSell
        );

        return netCollateral;
    }

    function getExpectedOutput(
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
            // Multi-outcome: simulate swapping all non-target outcomes
            // This matches the actual buyOutcome logic

            uint256[] memory reserves = fpmm.getReserves();

            // Calculate current k
            uint256 k = reserves[0];
            for (uint256 i = 1; i < market.outcomeCount; ) {
                k = k * reserves[i];
                unchecked { ++i; }
            }

            // Simulate adding collateralAmount to all non-target reserves
            uint256 productOthers = 1;
            for (uint256 i; i < market.outcomeCount; ) {
                if (i == outcomeIndex) {
                    productOthers = productOthers * reserves[i];
                } else {
                    productOthers = productOthers * (reserves[i] + collateralAmount);
                }
                unchecked { ++i; }
            }

            // Calculate expected new target reserve
            uint256 newTargetReserve = k / productOthers;
            swapOutput = reserves[outcomeIndex] - newTargetReserve;
        }

        expectedOutcome = collateralAmount + swapOutput;
    }

    function getExpectedInput(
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
            // Approximate for multi-outcome — use reserves to estimate
            // (exact calculation is complex, but this is good enough for quote)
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
        
        // Transfer collateral
        require(
            collateralToken.transferFrom(msg.sender, address(this), collateralAmount),
            "xfer"
        );
        
        // Split into outcome tokens
        collateralToken.approve(address(conditionalTokens), collateralAmount);
        uint256[] memory partition = _createPartition(market.outcomeCount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            collateralAmount
        );

        // Calculate proportional amounts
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

        // Add liquidity
        conditionalTokens.setApprovalForAll(market.fpmm, true);
        lpTokensMinted = fpmm.addLiquidity(amountsToAdd, minLPTokens);
        
        // Transfer LP tokens to provider
        IERC20(market.fpmm).transfer(msg.sender, lpTokensMinted);

        // Return unused collateral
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

    function claimWinnings(bytes32 conditionId) external nonReentrant returns (uint256 collateralReceived) {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.resolved, "!resolved");

        uint256[] memory indexSets = _createPartition(market.outcomeCount);
        
        // Transfer user's outcome tokens to router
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
        
        // Redeem positions
        collateralReceived = conditionalTokens.redeemPositions(
            collateralToken,
            bytes32(0),
            conditionId,
            indexSets
        );
        
        // Transfer collateral to user
        if (collateralReceived > 0) {
            require(collateralToken.transfer(msg.sender, collateralReceived), "xfer");
        }
        
        emit WinningsClaimed(msg.sender, conditionId, collateralReceived);
    }

    // Admin functions
    function pause() external onlyAdmin {
        paused = true;
    }

    function unpause() external onlyAdmin {
        paused = false;
    }

    function setAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "0addr");
        admin = newAdmin;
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
    function _createPartition(uint256 n) private pure returns (uint256[] memory) {
        uint256[] memory part = new uint256[](n);
        for (uint256 i; i < n; ) {
            part[i] = 1 << i;
            unchecked { ++i; }
        }
        return part;
    }

    function removeLiquidity(
        bytes32 conditionId,
        uint256 lpTokens,
        uint256[] calldata minAmountsOut
    ) external nonReentrant whenNotPaused returns (uint256[] memory amountsOut) {
        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(market.fpmm != address(0), "!market");

        IFPMM fpmm = IFPMM(market.fpmm);

        // Transfer LP tokens to router
        IERC20(market.fpmm).transferFrom(msg.sender, address(this), lpTokens);

        // Approve FPMM to burn
        IERC20(market.fpmm).approve(market.fpmm, lpTokens);

        // Remove liquidity
        amountsOut = fpmm.removeLiquidity(lpTokens, minAmountsOut);

        // Transfer outcome tokens to user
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

        emit LiquidityRemoved(msg.sender, lpTokens);
    }


    /**
     * @notice Returns complete pool information for a market
     * @param conditionId The condition ID of the market
     * @return reserves Array of outcome token reserves
     * @return prices Array of outcome prices in basis points (e.g., 5500 = 55%)
     * @return totalLiquidity Total collateral in the pool
     * @return lpSupply Total LP token supply
     * @return outcomeLabels Array of outcome labels (e.g., ["Leafs Win", "Bruins Win"])
     */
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

        // Reserves
        reserves = fpmm.getReserves();

        // Total liquidity
        totalLiquidity = 0;
        for (uint256 i = 0; i < reserves.length; ) {
            totalLiquidity += reserves[i];
            unchecked { ++i; }
        }

        // Prices in basis points (0-10000) - use FPMM's calculatePrice for correct inverse formula
        prices = new uint256[](reserves.length);
        for (uint256 i = 0; i < reserves.length; ) {
            prices[i] = fpmm.calculatePrice(i);
            unchecked { ++i; }
        }

        // LP supply
        lpSupply = IERC20(market.fpmm).totalSupply();

        // Outcome labels from factory
        outcomeLabels = new string[](market.outcomeCount);
        for (uint8 i = 0; i < market.outcomeCount; ) {
            outcomeLabels[i] = factory.getOutcomeLabel(conditionId, i);
            unchecked { ++i; }
        }
    }
}
