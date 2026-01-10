# Prediction Market Protocol

A decentralized prediction market protocol built on Solidity 0.8.19, supporting binary and multi-outcome markets (2-5 outcomes) with automated market making via Fixed Product Market Makers (FPMM).

## Features

- Automated market making with constant product formula
- Multi-outcome support (2-5 outcomes)
- Custom initial odds configuration
- 0.3% protocol fee collection
- LP withdrawal lock during resolution window
- Router-only swap access for fee enforcement
- Slippage protection on all trades
- Protocol and market-level pause controls
- **Challenge mechanism** - 30-minute dispute window after resolution
- **SEDA FAST oracle integration** - Low-latency centralized oracle resolution with signature verification
- **UUPS upgradeable contracts** - All core contracts are upgradeable

## SEDA FAST Integration

This protocol uses **SEDA FAST** for low-latency oracle resolution. SEDA FAST is a centralized, high-performance oracle service that provides:

- **Fast resolution** - Results in seconds instead of minutes
- **Cryptographic signatures** - Results are signed by SEDA FAST for on-chain verification
- **Simple API** - Easy HTTP API integration
- **Multiple oracle types** - Support for hockey, football, and custom oracle programs

**Get Started:**
1. Contact SEDA team via [Discord](https://discord.gg/seda) to request SEDA FAST access
2. Get your API key and configure it in `.env`
3. Upload your oracle programs to SEDA network (see "Upload Oracle Programs" section)
4. Create markets and resolve them automatically!

**For SEDA Core (distributed model) documentation, see:**
- **`SEDA_SKALE_BASE_CONNECTION.txt`** - Guide for connecting to SEDA Core Prover contracts

## Quick Start

### 1. Install Dependencies

```bash
npm install
rustup target add wasm32-wasip1
cd seda-starter-kit && bun install && cd ..
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env and add:
# - PRIVATE_KEY (your wallet private key)
# - SEDA_FAST_API_KEY (get from SEDA team via Discord)
# - SEDA_FAST_PROGRAM_ID_HOCKEY (from uploading oracle program)
# - SEDA_FAST_SIGNER_ADDRESS (from get-seda-fast-info.js)
```

### 3. Deploy Contracts

```bash
npx hardhat run scripts/deploy-new.js --network skaleBaseSepolia
```

### 4. Create and Resolve a Market

```bash
# Create market
npx hardhat run scripts/create-seda-market.js --network skaleBaseSepolia

# Wait for market to end, then resolve
CONDITION_ID=$(cat seda-market.json | jq -r '.conditionId') \
  npx hardhat run scripts/resolver-backend.js --network skaleBaseSepolia
```

**That's it!** Your market will be automatically resolved by SEDA FAST oracle.

## Setup

### Prerequisites

- Node.js 18+ (for native fetch support)
- npm or yarn
- Rust (for building oracle programs) - [Install Rust](https://www.rust-lang.org/tools/install)
- Bun (for SEDA SDK tools) - `npm install -g bun`

### Installation

```bash
# Install dependencies
npm install

# Install Rust WASM target (for oracle programs)
rustup target add wasm32-wasip1

# Install SEDA starter kit dependencies
cd seda-starter-kit
bun install
cd ..
```

### Environment Configuration

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```

2. Update `.env` with your configuration:
   - `PRIVATE_KEY` - Your wallet private key (for deploying and transactions)
   - `SEDA_FAST_API_KEY` - Your SEDA FAST API key (get from SEDA team via Discord)
   - `SEDA_FAST_PROGRAM_ID_HOCKEY` - Hockey oracle program ID (from uploading to SEDA)
   - `SEDA_FAST_PROGRAM_ID_FOOTBALL` - Football oracle program ID (from uploading to SEDA)
   - `SEDA_FAST_SIGNER_ADDRESS` - SEDA FAST signer address (from `/info` endpoint)
   - `SEDA_MNEMONIC` - Your SEDA account mnemonic (for uploading oracle programs)
   - `SKALE_BASE_SEPOLIA_RPC_URL` - SKALE Base Sepolia RPC endpoint

   See `.env.example` for all required variables.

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

### Deploy All Contracts

Deploy all core contracts (Factory, Router, ChallengeModule, SEDA Module) as UUPS upgradeable proxies:

```bash
# Deploy to testnet/mainnet
npx hardhat run scripts/deploy-new.js --network arbitrumSepolia

# Deploy to localhost (requires local node)
npx hardhat run scripts/deploy-new.js --network localhost
```

**Output:**
- Saves addresses to `addresses.json` and `deployment-info.json`
- Deploys: ConditionalTokens, USDC (mock), Factory, Router, ChallengeModule, SEDA Module
- All contracts are UUPS upgradeable proxies

**Deployment addresses saved to `addresses.json`:**
```json
{
  "conditionalTokens": "0x...",
  "collateral": "0x...",
  "factory": "0x...",
  "router": "0x...",
  "challengeModule": "0x...",
  "sedaModule": "0x...",
  "sedaCore": "0x..."
}
```

### Upgrade Contracts

Upgrade existing UUPS proxy contracts:

```bash
npx hardhat run scripts/upgrade-contracts.js --network arbitrumSepolia
```

### Inspect Proxies

Check proxy implementation addresses:

```bash
npx hardhat run scripts/inspect-proxies.js --network arbitrumSepolia
```

### Verify Contracts

Verify deployed contracts on block explorer:

```bash
# Verify all contracts (SKALE Base Sepolia)
npx hardhat run scripts/verify-contracts.js --network skaleBaseSepolia

# Verify individual contract (any network)
npx hardhat verify --network skaleBaseSepolia <CONTRACT_ADDRESS> <CONSTRUCTOR_ARGS>
```

**For SKALE Base Sepolia:**
- Explorer: https://base-sepolia-testnet-explorer.skalenodes.com
- Uses Blockscout (no API key required)
- See `VERIFY_SKALE_CONTRACTS.md` for detailed instructions

---

## Market Operations

### Complete SEDA FAST Flow

**Step 1: Create a Market**
```bash
npx hardhat run scripts/create-seda-market.js --network skaleBaseSepolia
```
- Creates a market with SEDA FAST oracle
- Saves `CONDITION_ID` to `seda-market.json`

**Step 2: Wait for Market to End**
- Markets have an `endTime` (default: 10 minutes from creation)
- Check market status: `CONDITION_ID=0x... npx hardhat run scripts/check-market-status.js --network skaleBaseSepolia`

**Step 3: Resolve Market**
```bash
CONDITION_ID=0x... npx hardhat run scripts/resolver-backend.js --network skaleBaseSepolia
```
- Automatically calls SEDA FAST API
- Gets signed result from oracle
- Resolves market on-chain

**Example Complete Flow:**
```bash
# 1. Create market
npx hardhat run scripts/create-seda-market.js --network skaleBaseSepolia
# Note the CONDITION_ID from output

# 2. Wait for market to end (or create with IMMEDIATE_TEST=true for testing)

# 3. Resolve market
CONDITION_ID=$(cat seda-market.json | jq -r '.conditionId') \
  npx hardhat run scripts/resolver-backend.js --network skaleBaseSepolia
```

### Create Standard Market

Create a market with manual resolution (no oracle):

```bash
npx hardhat run scripts/create-market.js --network skaleBaseSepolia
```

**Market Details:**
- Question: "Will Bitcoin reach $100k by end of 2025?"
- Outcomes: ["YES", "NO"]
- Initial Liquidity: 10,000 USDC
- Initial Odds: 50-50 (configurable in script)

**Saves market info to `market.json`**

### Create SEDA FAST Market

Create a market with SEDA FAST oracle resolution:

```bash
# Create a market that ends in 10 minutes (default)
npx hardhat run scripts/create-seda-market.js --network skaleBaseSepolia

# Create a market that's already ended (for immediate testing)
IMMEDIATE_TEST=true npx hardhat run scripts/create-seda-market.js --network skaleBaseSepolia
```

**Market Details:**
- Question: "Toronto Maple Leafs vs Ottawa Senators - Who wins?"
- Outcomes: ["Leafs Win", "Senators Win"]
- Oracle Type: `hockey` (uses SEDA FAST oracle)
- Initial Liquidity: 10,000 USDC
- Game ID: `2022020085` (Leafs won 4-3) - edit in script for different games

**Saves market info to `seda-market.json`**

**Required Environment Variables:**
- `SEDA_FAST_PROGRAM_ID_HOCKEY` - Your hockey oracle program ID (from SEDA network)
- Or `SEDA_FAST_PROGRAM_ID_FOOTBALL` - Your football oracle program ID

### Resolve Market with SEDA FAST

Resolve a market using SEDA FAST API (automated oracle resolution):

```bash
# Resolve a market after it has ended
CONDITION_ID=0x... npx hardhat run scripts/resolver-backend.js --network skaleBaseSepolia
```

**How it works:**
1. Fetches market information from contract
2. Calls SEDA FAST API with oracle program ID and game data
3. Gets signed result from SEDA FAST
4. Verifies signature on-chain (if enabled)
5. Resolves market with the correct outcome

**Required Environment Variables:**
- `SEDA_FAST_API_KEY` or `SEDA_FAST_API` - Your SEDA FAST API key
- `SEDA_FAST_PROGRAM_ID_HOCKEY` or `SEDA_FAST_PROGRAM_ID_FOOTBALL` - Oracle program ID
- `CONDITION_ID` - The market condition ID (from `seda-market.json`)

**Note:** The resolver script automatically:
- Detects the oracle type (hockey/football) from the market
- Uses the appropriate program ID
- Handles both signature-verified and unsigned resolution (fallback)
- Falls back to unsigned resolution if tally phase fails

### Resolve Market (Manual - Admin Only)

Manually resolve a market without oracle (admin only):

```bash
# Resolve with outcome index (0, 1, 2, etc.)
OUTCOME_INDEX=0 npx hardhat run scripts/resolve-market.js --network skaleBaseSepolia

# Or invalidate market
OUTCOME_INDEX=255 npx hardhat run scripts/resolve-market.js --network skaleBaseSepolia
```

---

## SEDA FAST Setup

### Get SEDA FAST API Key

1. Contact SEDA team via [Discord](https://discord.gg/seda) to request SEDA FAST access
2. Receive your API key (format: `fast_test_...` or `fast_live_...`)
3. Add to `.env` file: `SEDA_FAST_API_KEY=your_api_key`

### Get SEDA FAST Signer Address

Get the public key address for signature verification:

```bash
npx hardhat run scripts/get-seda-fast-info.js
```

This will:
- Call SEDA FAST `/info` endpoint
- Extract the public key
- Convert it to an Ethereum address
- Display instructions for setting it in the contract

### Set SEDA FAST Signer in Contract

Set the signer address in your contract:

```bash
SEDA_FAST_SIGNER_ADDRESS=0x... npx hardhat run scripts/set-seda-fast-signer.js --network skaleBaseSepolia
```

**Note:** The signer address is used to verify signatures from SEDA FAST. If not set, only unsigned resolution (relayer authentication) will work.

### Upload Oracle Programs

Build and upload your oracle programs to SEDA network:

```bash
# Build oracle programs
cd oracle-programs/hockey-oracle
cargo build --release --target wasm32-wasip1
cd ../football-oracle
cargo build --release --target wasm32-wasip1
cd ../..

# Upload to SEDA network
cd seda-starter-kit
bun run upload-hockey-oracle.js
bun run upload-football-oracle.js
```

**Required Environment Variables:**
- `SEDA_MNEMONIC` - Your SEDA account mnemonic (12 words)
- `SEDA_RPC_ENDPOINT` - SEDA RPC endpoint (defaults to testnet)

**After upload:**
- Copy the `oracleProgramId` from the output
- Add to `.env` file: `SEDA_FAST_PROGRAM_ID_HOCKEY=your_program_id`

### Register Oracle Programs (Optional)

Register oracle program IDs in the contract (optional, only needed for SEDA Core distributed model):

```bash
npx hardhat run scripts/register-oracle-programs.js --network skaleBaseSepolia
```

**Note:** This step is optional for SEDA FAST, as the resolver script uses environment variables directly. However, it's required if you want to use the SEDA Core distributed model (requestResolution/fulfillResolution flow).

---

## Challenge Operations

### Submit Challenge

Challenge a market resolution (within 30-minute window):

```bash
# Challenge with proposed outcome and description
OUTCOME_INDEX=1 DESCRIPTION="Source: https://example.com/evidence" \
  npx hardhat run scripts/submit-challenge.js --network arbitrumSepolia
```

**Requirements:**
- Market must be resolved
- Challenge window must be open (30 minutes after resolution)
- User must approve $100 USDC stake
- Proposed outcome must differ from current winning outcome
- Description max 500 characters

### View Challenges

View all challenges for a market:

```bash
npx hardhat run scripts/view-challenges.js --network arbitrumSepolia
```

**Shows:**
- All challengers
- Proposed outcomes
- Descriptions
- Status (Pending, Accepted, Rejected)
- Challenge window status

### Resolve Challenge (Admin)

Admin resolves a challenge:

```bash
# Accept challenge (challenge is correct)
CHALLENGE_INDEX=0 ACCEPTED=true npx hardhat run scripts/resolve-challenge.js --network arbitrumSepolia

# Reject challenge (challenge is wrong)
CHALLENGE_INDEX=0 ACCEPTED=false npx hardhat run scripts/resolve-challenge.js --network arbitrumSepolia
```

**If Accepted:**
- Stake returned to challenger
- Market resolution may need to be updated

**If Rejected:**
- Stake slashed to treasury
- Original resolution stands

---

## Trading Operations

### Buy Outcome Tokens

Buy outcome tokens (e.g., "YES" tokens):

```bash
# Buy 100 USDC worth of outcome 0 (YES)
OUTCOME_INDEX=0 COLLATERAL_AMOUNT=100 npx hardhat run scripts/buy-outcome.js --network arbitrumSepolia
```

**Note:** Amount is in USDC (6 decimals), e.g., `100` = 100 USDC

### Sell Outcome Tokens

Sell outcome tokens back for collateral:

```bash
# Sell 50 outcome tokens
OUTCOME_INDEX=0 TOKEN_AMOUNT=50 npx hardhat run scripts/sell-outcome.js --network arbitrumSepolia
```

### Claim Winnings

Claim winnings after market resolution:

```bash
npx hardhat run scripts/claim-winnings.js --network arbitrumSepolia
```

**Requirements:**
- Market must be resolved
- Challenge window must be closed
- All challenges must be resolved
- User must hold winning outcome tokens

### Check Token Balances

Check user's outcome token balances:

```bash
# Check balances for current signer
npx hardhat run scripts/check-token-balances.js --network arbitrumSepolia

# Check for specific address
USER_ADDRESS=0x... npx hardhat run scripts/check-token-balances.js --network arbitrumSepolia
```

### Verify Balances

Detailed balance verification:

```bash
npx hardhat run scripts/verify-balances.js --network arbitrumSepolia
```

---

## Utility Scripts

### Add Market Creator

Add address as authorized market creator:

```bash
CREATOR_ADDRESS=0x... npx hardhat run scripts/add-creator.js --network arbitrumSepolia
```

### Mint Test Tokens

Mint USDC for testing (localhost only):

```bash
# Mint 100,000 USDC to deployer
AMOUNT=100000 npx hardhat run scripts/mint-tokens.js --network localhost
```

### Time Travel (Testing)

Fast-forward time for testing (localhost only):

```bash
# Advance 1 hour
SECONDS=3600 npx hardhat run scripts/time-travel.js --network localhost

# Advance 1 day
SECONDS=86400 npx hardhat run scripts/time-travel.js --network localhost
```

### SEDA Time Travel

Fast-forward for SEDA resolution testing:

```bash
npx hardhat run scripts/seda-time-travel.js --network localhost
```

### Complete Flow Test

Run end-to-end flow test:

```bash
npx hardhat run scripts/complete-flow.js --network localhost
```

**Tests:**
- Market creation
- Trading
- Resolution
- Claiming

### Test Quote Functions

Test buy/sell quote functions:

```bash
npx hardhat run scripts/test-quote-functions.js --network localhost
```

**Note:** Requires local Hardhat node running

### List and Upgrade Markets

List all markets and upgrade FPMM implementations:

```bash
npx hardhat run scripts/list-and-upgrade-markets.js --network arbitrumSepolia
```

### End-to-End Test

Comprehensive E2E test suite:

```bash
npx hardhat run scripts/test-e2e.js --network localhost
```

## Project Structure

```
prediction-market/
├── contracts/
│   ├── FixedProductMarketMaker.sol    # Per-market AMM pool (UUPS upgradeable)
│   ├── PredictionMarketRouter.sol     # User-facing router with fee collection (UUPS upgradeable)
│   ├── MarketFactory.sol               # Market creation and resolution (UUPS upgradeable)
│   ├── ChallengeModule.sol             # Challenge mechanism for disputes (UUPS upgradeable)
│   ├── SEDAResolutionModule.sol        # SEDA oracle integration (UUPS upgradeable)
│   ├── interfaces/                     # Contract interfaces
│   ├── libraries/                      # Helper libraries (CTHelpers)
│   └── mocks/                          # Mock contracts for testing
├── test/
│   ├── FixedProductMarketMaker.test.js
│   ├── PredictionMarketRouter.test.js
│   ├── MarketFactory.test.js
│   ├── integration/                    # Integration test suites
│   └── helpers/                         # Test utilities
├── scripts/
│   ├── deploy-new.js                   # Main deployment script
│   ├── create-market.js                # Create standard market
│   ├── create-seda-market.js           # Create SEDA market
│   ├── register-oracle-programs.js     # Register oracle programs
│   ├── submit-challenge.js             # Submit challenge
│   ├── resolve-challenge.js             # Resolve challenge (admin)
│   ├── view-challenges.js               # View challenges
│   ├── buy-outcome.js                   # Buy outcome tokens
│   ├── sell-outcome.js                  # Sell outcome tokens
│   ├── claim-winnings.js                # Claim winnings
│   └── ...                              # See full list above
├── addresses.json                       # Contract addresses (auto-generated)
├── deployment-info.json                 # Deployment details (auto-generated)
├── market.json                          # Market info (created markets)
└── specs.md                             # Full technical specification
```

## Key Contracts

### FixedProductMarketMaker

- Per-market AMM pool using constant product formula
- Router-only access to swap functions (enforces fee collection)
- LP token minting with PRBMath geometric mean for multi-outcome
- LP withdrawal lock during resolution window
- **UUPS upgradeable**

### PredictionMarketRouter

- Primary user interface for trading
- Collects 0.3% protocol fee upfront
- Handles position splitting/merging
- ERC1155 receiver for ConditionalTokens
- Integrates with ChallengeModule to block claims during challenge window
- **UUPS upgradeable**

### MarketFactory

- Creates markets with custom initial odds
- Uses `conditionId` as single market identifier
- Handles market resolution (valid and invalid outcomes)
- Admin controls for market creators and router updates
- Tracks `resolutionTime` for challenge window
- **UUPS upgradeable**

### ChallengeModule

- On-chain challenge mechanism for market resolutions
- 30-minute challenge window (configurable)
- $100 USDC stake requirement (configurable)
- Automatic slashing of rejected challenges to treasury
- Blocks claims until window closes and all challenges resolved
- **UUPS upgradeable**

### SEDAResolutionModule

- Integration with SEDA oracle network
- Pull-based oracle resolution
- Supports multiple oracle program types (hockey, football, etc.)
- Automatic resolution fulfillment
- **UUPS upgradeable**

## Security Features

- ReentrancyGuard on all state-changing functions
- Checks-effects-interactions pattern
- Router-only swap access (prevents fee bypass)
- LP withdrawal lock during resolution window
- Slippage protection on all user-facing functions
- Initialization protection (single init)
- Maximum trade size limits (10% of pool)
- UUPS upgradeable contracts with owner-only upgrade authorization
- Challenge mechanism prevents premature claims
- Automatic stake slashing for incorrect challenges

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
