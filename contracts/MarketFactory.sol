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
    }

    // Separate storage for strings and bytes
    mapping(bytes32 => string) public marketQuestions;
    mapping(bytes32 => mapping(uint256 => string)) public outcomeLabels;
    mapping(bytes32 => bytes) public oracleData;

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
    event MarketInvalidated(bytes32 indexed conditionId);
    event RouterUpdated(address indexed newRouter);
    event AdminTransferred(address indexed oldAdmin, address indexed newAdmin);
    event MarketCreatorAdded(address indexed creator);
    event MarketCreatorRemoved(address indexed creator);
    event ResolutionModuleUpdated(address indexed module, bool enabled);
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
            oracleType: _oracleType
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

    // ... keep admin functions, view functions, etc.

    // Internal helper
    function _createPartition(uint256 outcomeCount) private pure returns (uint256[] memory) {
        uint256[] memory partition = new uint256[](outcomeCount);
        for (uint256 i; i < outcomeCount; ) {
            partition[i] = 1 << i;
            unchecked { ++i; }
        }
        return partition;
    }

    // === UUPS UPGRADE AUTHORIZATION ===
    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {
        require(newImplementation != address(0), "Invalid implementation");
        require(newImplementation.code.length > 0, "No code at address");

        emit UpgradeAuthorized(newImplementation, msg.sender);
    }

    uint256[50] private __gap;
}