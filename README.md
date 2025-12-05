# Prediction Market Protocol

A decentralized prediction market protocol built on Solidity 0.8.19, supporting binary and multi-outcome markets (2-5 outcomes) with automated market making via Fixed Product Market Makers (FPMM).

## Features

- ✅ Automated market making with constant product formula
- ✅ Multi-outcome support (2-5 outcomes)
- ✅ Custom initial odds configuration
- ✅ 0.3% protocol fee collection
- ✅ LP withdrawal lock during resolution window
- ✅ Router-only swap access for fee enforcement
- ✅ Slippage protection on all trades
- ✅ Protocol and market-level pause controls

## Setup

### Prerequisites

- Node.js 16+
- npm or yarn

### Installation

```bash
npm install
```

## Development

### Compile Contracts

```bash
npx hardhat compile
```

### Run Tests

```bash
# Run all tests
npx hardhat test

# Run with gas reporting
npx hardhat test --gas-reporter

# Generate coverage report
npx hardhat coverage
```

## Deployment

### Local Development (with Mocks)

The deployment script automatically deploys mocks if addresses are not provided:

```bash
# Deploy with auto-generated mocks
npx hardhat run scripts/deploy.js --network localhost

# Deploy with existing addresses
CT_ADDRESS=0x... COLLATERAL_ADDRESS=0x... npx hardhat run scripts/deploy.js --network localhost
```

Deployment addresses are saved to `addresses.json`:

```json
{
  "conditionalTokens": "0x...",
  "collateral": "0x...",
  "factory": "0x...",
  "router": "0x..."
}
```

### Create Test Market

```bash
# Using addresses.json
FACTORY_ADDRESS=$(node -e "console.log(require('./addresses.json').factory)") \
  npx hardhat run scripts/create-test-market.js --network localhost

# Or manually
FACTORY_ADDRESS=0x... npx hardhat run scripts/create-test-market.js --network localhost
```

## Project Structure

```
prediction-market/
├── contracts/
│   ├── FixedProductMarketMaker.sol    # Per-market AMM pool
│   ├── PredictionMarketRouter.sol     # User-facing router with fee collection
│   ├── MarketFactory.sol               # Market creation and resolution
│   ├── interfaces/                     # Contract interfaces
│   ├── libraries/                      # Helper libraries (CTHelpers)
│   └── mocks/                          # Mock contracts for testing
├── test/
│   ├── FixedProductMarketMaker.test.js
│   ├── PredictionMarketRouter.test.js
│   ├── MarketFactory.test.js
│   ├── integration/                    # Integration test suites
│   └── helpers/                        # Test utilities
├── scripts/
│   ├── deploy.js                       # Deployment script
│   └── create-test-market.js          # Market creation script
└── specs.md                            # Full technical specification
```

## Key Contracts

### FixedProductMarketMaker

- Per-market AMM pool using constant product formula
- Router-only access to swap functions (enforces fee collection)
- LP token minting with PRBMath geometric mean for multi-outcome
- LP withdrawal lock during resolution window

### PredictionMarketRouter

- Primary user interface for trading
- Collects 0.3% protocol fee upfront
- Handles position splitting/merging
- ERC1155 receiver for ConditionalTokens

### MarketFactory

- Creates markets with custom initial odds
- Uses `conditionId` as single market identifier
- Handles market resolution (valid and invalid outcomes)
- Admin controls for market creators and router updates

## Security Features

- ReentrancyGuard on all state-changing functions
- Checks-effects-interactions pattern
- Router-only swap access (prevents fee bypass)
- LP withdrawal lock during resolution window
- Slippage protection on all user-facing functions
- Initialization protection (single init)
- Maximum trade size limits (10% of pool)

## Testing

Test coverage includes:

- Unit tests for all contracts
- Integration tests for full trading flows
- Security tests (access control, locks, reverts)
- Multi-outcome market scenarios
- Fee collection verification
- LP withdrawal lock enforcement

## Specification

See `specs.md` for complete technical specification including:

- Architecture overview
- Contract specifications
- Mathematical formulas
- State transitions
- Security considerations
- Integration guide

## License

MIT
