// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IFixedProductMarketMaker {
    function initialize(
        address _conditionalTokens,
        address _collateralToken,
        bytes32 _conditionId,
        uint256 _outcomeCount,
        address _admin,
        address _router,
        address _factory
    ) external;

    function addLiquidity(uint256[] calldata amounts, uint256 minLPTokens) external returns (uint256 lpTokensMinted);

    function removeLiquidity(uint256 lpTokenAmount, uint256[] calldata minAmounts) external returns (uint256[] memory amounts);

    function swap(uint256 fromOutcome, uint256 toOutcome, uint256 amountIn, uint256 minAmountOut) external returns (uint256 amountOut);

    function swapMultiple(uint256[] calldata amountsIn, uint256 targetOutcome, uint256 minAmountOut) external returns (uint256 amountOut);

    function calculateSwapOutput(uint256 fromOutcome, uint256 toOutcome, uint256 amountIn) external view returns (uint256 amountOut);

    function calculatePrice(uint256 outcome) external view returns (uint256);

    function getReserves() external view returns (uint256[] memory);

    function tradingActive() external view returns (bool);
    function paused() external view returns (bool);
}


