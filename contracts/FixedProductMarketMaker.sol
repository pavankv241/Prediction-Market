// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {IERC20, IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {ERC20Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC20/ERC20Upgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/security/PausableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";

import {IConditionalTokens} from "./interfaces/IConditionalTokens.sol";
import {CTHelpers} from "./libraries/CTHelpers.sol";
import {IMarketFactory} from "./interfaces/IMarketFactory.sol";

contract FixedProductMarketMaker is Initializable, UUPSUpgradeable, ReentrancyGuardUpgradeable, OwnableUpgradeable, PausableUpgradeable, ERC20Upgradeable {
    // Dependencies
    IConditionalTokens public conditionalTokens;
    IERC20 public collateralToken;
    IMarketFactory public factory;

    // Market identification
    bytes32 public conditionId;
    uint8 public outcomeCount;
    uint8 public collateralDecimals;

    // Pool state
    uint256[] public reserves;

    // Status
    bool public tradingActive;

    // Access control
    address public router;

    // Constants
    uint256 private constant MAX_TRADE_PCT = 10;
    uint256 private constant PRECISION = 1e18;

    // Events
    event MarketInitialized(bytes32 indexed conditionId, uint256 outcomeCount);
    event LiquidityAdded(address indexed provider, uint256 lpTokensMinted);
    event LiquidityRemoved(address indexed provider, uint256 lpTokensBurned);
    event OutcomeSwap(address indexed trader, uint256 indexed fromOutcome, uint256 indexed toOutcome, uint256 amountIn, uint256 amountOut);
    event TradingPaused();
    event TradingResumed();
    event UpgradeAuthorized(address indexed newImplementation, address indexed admin);

    modifier onlyRouter() {
        require(msg.sender == router, "!router");
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address _conditionalTokens,
        address _collateralToken,
        bytes32 _conditionId,
        uint256 _outcomeCount,
        address _admin,
        address _router,
        address _factory
    ) external initializer {
        require(_outcomeCount >= 2 && _outcomeCount <= 3, "outcomes");
        require(_conditionalTokens != address(0), "!ct");
        require(_collateralToken != address(0), "!collateral");
        require(_admin != address(0), "!admin");
        require(_router != address(0), "!router");
        require(_factory != address(0), "!factory");

        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        __ERC20_init("FPMM LP", "FPMM-LP"); // Temporary name/symbol, can be overridden later if needed
        __Ownable_init();
        __Pausable_init();

        conditionalTokens = IConditionalTokens(_conditionalTokens);
        collateralToken = IERC20(_collateralToken);
        factory = IMarketFactory(_factory);
        conditionId = _conditionId;
        outcomeCount = uint8(_outcomeCount);
        _transferOwnership(_admin);
        router = _router;

        collateralDecimals = IERC20Metadata(_collateralToken).decimals();
        reserves = new uint256[](_outcomeCount);

        emit MarketInitialized(_conditionId, _outcomeCount);
    }

    // === All your existing functions below (unchanged logic) ===

    function addLiquidity(
        uint256[] calldata amounts, 
        uint256 minLPTokens
    ) external nonReentrant whenNotPaused returns (uint256 lpTokensMinted) {
        require(amounts.length == outcomeCount, "len");
        
        uint256 sumAmounts;
        unchecked {
            for (uint256 i; i < outcomeCount; ++i) {
                require(amounts[i] > 0, "zero");
                sumAmounts += amounts[i];
            }
        }

        if (totalSupply() > 0) {
            _checkProportions(amounts);
        }

        unchecked {
            for (uint256 i; i < outcomeCount; ++i) {
                conditionalTokens.safeTransferFrom(
                    msg.sender, 
                    address(this), 
                    _positionId(i), 
                    amounts[i], 
                    ""
                );
                reserves[i] += amounts[i];
            }
        }

        if (totalSupply() == 0) {
            lpTokensMinted = _calculateInitialLP(amounts);
            tradingActive = true;
        } else {
            lpTokensMinted = (sumAmounts * totalSupply()) / _getTotalReserves();
        }

        require(lpTokensMinted >= minLPTokens, "slip");
        _mint(msg.sender, lpTokensMinted);
        
        emit LiquidityAdded(msg.sender, lpTokensMinted);
    }

    function _checkProportions(uint256[] calldata amounts) private view {
        uint256 ratio = (amounts[0] * PRECISION) / reserves[0];
        uint256 tolerance = ratio / 10000;
        unchecked {
            for (uint256 i = 1; i < outcomeCount; ++i) {
                uint256 currentRatio = (amounts[i] * PRECISION) / reserves[i];
                require(
                    currentRatio >= ratio - tolerance && 
                    currentRatio <= ratio + tolerance,
                    "ratio"
                );
            }
        }
    }

    function _getTotalReserves() private view returns (uint256 total) {
        unchecked {
            for (uint256 i; i < outcomeCount; ++i) {
                total += reserves[i];
            }
        }
    }

    function removeLiquidity(
        uint256 lpTokenAmount,
        uint256[] calldata minAmounts
    ) external nonReentrant returns (uint256[] memory amounts) {
        require(lpTokenAmount > 0, "zero");
        require(balanceOf(msg.sender) >= lpTokenAmount, "bal");
        require(minAmounts.length == outcomeCount, "len");

        IMarketFactory.Market memory market = factory.getMarket(conditionId);
        require(
            block.timestamp < market.endTime || market.resolved,
            "locked"
        );

        uint256 supply = totalSupply();
        uint256 share = (lpTokenAmount * PRECISION) / supply;
        amounts = new uint256[](outcomeCount);
        
        _burn(msg.sender, lpTokenAmount);
        
        for (uint256 i; i < outcomeCount; ) {
            uint256 amt = (reserves[i] * share) / PRECISION;
            require(amt >= minAmounts[i], "slip");
            reserves[i] -= amt;
            conditionalTokens.safeTransferFrom(
                address(this),
                msg.sender,
                _positionId(i),
                amt,
                ""
            );
            amounts[i] = amt;
            unchecked { ++i; }
        }

        emit LiquidityRemoved(msg.sender, lpTokenAmount);
    }

    function swap(
        uint256 fromOutcome,
        uint256 toOutcome,
        uint256 amountIn,
        uint256 minAmountOut
    ) external nonReentrant whenNotPaused onlyRouter returns (uint256 amountOut) {
        require(tradingActive, "!active");
        require(fromOutcome < outcomeCount && toOutcome < outcomeCount, "outcome");
        require(fromOutcome != toOutcome, "same");
        require(amountIn > 0, "zero");

        uint256 totalLiquidity = reserves[fromOutcome] + reserves[toOutcome];
        require(amountIn <= (totalLiquidity * MAX_TRADE_PCT) / 100, "size");

        uint256 k = reserves[fromOutcome] * reserves[toOutcome];
        uint256 newReserveFrom = reserves[fromOutcome] + amountIn;
        uint256 newReserveTo = k / newReserveFrom;
        amountOut = reserves[toOutcome] - newReserveTo;
        
        require(amountOut >= minAmountOut, "slip");

        reserves[fromOutcome] = newReserveFrom;
        reserves[toOutcome] = newReserveTo;

        conditionalTokens.safeTransferFrom(msg.sender, address(this), _positionId(fromOutcome), amountIn, "");
        conditionalTokens.safeTransferFrom(address(this), msg.sender, _positionId(toOutcome), amountOut, "");

        emit OutcomeSwap(msg.sender, fromOutcome, toOutcome, amountIn, amountOut);
    }

    function swapMultiple(
        uint256[] calldata amountsIn,
        uint256 targetOutcome,
        uint256 minAmountOut
    ) external nonReentrant whenNotPaused onlyRouter returns (uint256 amountOut) {
        require(tradingActive, "!active");
        require(amountsIn.length == outcomeCount, "len");
        require(targetOutcome < outcomeCount, "outcome");
        require(amountsIn[targetOutcome] == 0, "target");

        uint256 totalIn;
        for (uint256 i; i < outcomeCount; ) {
            totalIn += amountsIn[i];
            unchecked { ++i; }
        }
        require(totalIn > 0, "zero");

        uint256 totalLiquidity = _getTotalReserves();
        require(totalIn <= (totalLiquidity * MAX_TRADE_PCT) / 100, "size");

        uint256 k = _calculateK();

        uint256 productOthers = 1;
        for (uint256 i; i < outcomeCount; ) {
            if (i != targetOutcome) {
                reserves[i] += amountsIn[i];
                productOthers = productOthers * reserves[i];
            }
            unchecked { ++i; }
        }

        uint256 newTargetReserve = k / productOthers;
        amountOut = reserves[targetOutcome] - newTargetReserve;

        require(amountOut >= minAmountOut, "slip");

        reserves[targetOutcome] = newTargetReserve;

        for (uint256 i; i < outcomeCount; ) {
            if (i != targetOutcome && amountsIn[i] > 0) {
                conditionalTokens.safeTransferFrom(msg.sender, address(this), _positionId(i), amountsIn[i], "");
            }
            unchecked { ++i; }
        }

        conditionalTokens.safeTransferFrom(address(this), msg.sender, _positionId(targetOutcome), amountOut, "");
    }

    function calculatePrice(uint256 outcome) external view returns (uint256) {
        require(outcome < outcomeCount, "outcome");
        
        if (outcomeCount == 2) {
            uint256 otherOutcome = outcome == 0 ? 1 : 0;
            uint256 total = reserves[0] + reserves[1];
            return (reserves[otherOutcome] * 10000) / total;
        }
        
        uint256 numerator = 1;
        uint256 denominator = 0;
        
        for (uint256 i; i < outcomeCount; ) {
            if (i != outcome) {
                numerator = numerator * reserves[i];
            }
            unchecked { ++i; }
        }
        
        for (uint256 k; k < outcomeCount; ) {
            uint256 product = 1;
            for (uint256 j; j < outcomeCount; ) {
                if (j != k) {
                    product = product * reserves[j];
                }
                unchecked { ++j; }
            }
            denominator += product;
            unchecked { ++k; }
        }
        
        return (numerator * 10000) / denominator;
    }

    function calculateSwapOutput(
        uint256 fromOutcome,
        uint256 toOutcome,
        uint256 amountIn
    ) external view returns (uint256) {
        uint256 k = reserves[fromOutcome] * reserves[toOutcome];
        uint256 newReserveFrom = reserves[fromOutcome] + amountIn;
        return reserves[toOutcome] - (k / newReserveFrom);
    }

    function getReserves() external view returns (uint256[] memory) {
        return reserves;
    }

    function pause() external onlyOwner {
        _pause();
        emit TradingPaused();
    }

    function unpause() external onlyOwner {
        _unpause();
        emit TradingResumed();
    }

    function setRouter(address newRouter) external {
        require(msg.sender == address(factory), "!factory");
        require(newRouter != address(0), "!router");
        router = newRouter;
    }

    // Internal functions
    function _positionId(uint256 outcome) private view returns (uint256) {
        return CTHelpers.positionIdFor(collateralToken, conditionId, outcome);
    }

    function _calculateK() private view returns (uint256 k) {
        k = reserves[0];
        for (uint256 i = 1; i < outcomeCount; ) {
            k = k * reserves[i];
            unchecked { ++i; }
        }
    }

    function _calculateInitialLP(uint256[] calldata amounts) private pure returns (uint256) {
        if (amounts.length == 2) {
            return _sqrt(amounts[0] * amounts[1]);
        }

        uint256 product = amounts[0];
        for (uint256 i = 1; i < amounts.length; ) {
            product = product * amounts[i];
            unchecked { ++i; }
        }

        return _nthRoot(product, amounts.length);
    }

    function _nthRoot(uint256 x, uint256 n) private pure returns (uint256) {
        if (x == 0) return 0;
        if (n == 1) return x;
        if (n == 2) return _sqrt(x);

        uint256 z = x / n;
        uint256 y = x;

        for (uint256 iter; iter < 20; ) {
            uint256 zPower = _power(z, n - 1);
            if (zPower == 0) break;

            uint256 numerator = z * (n - 1) + x / zPower;
            z = numerator / n;

            if (z >= y) break;
            y = z;

            unchecked { ++iter; }
        }

        return y;
    }

    function _power(uint256 base, uint256 exp) private pure returns (uint256) {
        if (exp == 0) return 1;

        uint256 result = base;
        for (uint256 i = 1; i < exp; ) {
            result = result * base;
            unchecked { ++i; }
        }
        return result;
    }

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

    // === UUPS Upgrade Authorization ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");

        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    uint256[50] private __gap;
}