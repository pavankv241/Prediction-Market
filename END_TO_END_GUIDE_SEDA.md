# End-to-End Deployment and Usage Guide (with SEDA Integration)

This guide walks you through deploying the Prediction Market protocol with SEDA oracle support. **The protocol now supports two resolution methods:**

- **Admin Resolution:** Traditional admin-controlled resolution
- **SEDA Oracle Resolution:** Decentralized oracle-based resolution using SEDA

---

## Prerequisites

```bash
# Install dependencies
npm install

# Compile contracts
npx hardhat compile
```

---

## Part 1: Deployment (Common for Both Methods)

### Step 1.1: Start Local Node

**Terminal 1:**
```bash
npx hardhat node
```

Keep this terminal running. It shows 20 test accounts with ETH balances.

### Step 1.2: Deploy All Contracts

**Terminal 2:**
```bash
npx hardhat run scripts/deploy.js --network localhost
```

**Expected Output:**
```
============================================================
🚀 HYPERLIQUID TESTNET DEPLOYMENT
============================================================

Network: localhost
Chain ID: 31337
Deployer: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
Balance: 10000.0 ETH

📦 [1/8] Deploying Mock USDC...
✅ Mock USDC: 0x5FbDB2315678afecb367f032d93F642f64180aa3
   💰 Minted 1,000,000 USDC to deployer

📦 [2/8] Deploying Mock ConditionalTokens...
✅ Mock ConditionalTokens: 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0

📦 [3/8] Deploying FPMM Implementation...
✅ FPMM Implementation: 0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9

📦 [4/8] Deploying MarketFactory...
✅ MarketFactory: 0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9

📦 [5/8] Deploying PredictionMarketRouter...
✅ PredictionMarketRouter: 0x5FC8d32690cc91D4c39d9d3abcBD16989F875707

🔗 [6/8] Connecting Router to Factory...
✅ Router connected to Factory

📦 [7/8] Deploying Mock SEDA Prover Contract...
✅ Mock SEDA Prover: 0xa513E6E4b8f2a923D98304ec87F64353C4D5C853

📦 [8/8] Deploying SEDA Resolution Module...
✅ SEDA Resolution Module: 0x2279B7A0a67DB372996a5FaB50D91eAA73d2eBe6

🔗 Registering SEDA Module with Factory...
✅ SEDA Module registered

💾 Deployment info saved to deployment-info.json
```

**Note:** The deploy script now also deploys:
- **MockSedaCore:** Simulates the SEDA Prover Contract for testing
- **SEDAResolutionModule:** Handles decentralized oracle resolution

### Step 1.3: Create addresses.json

```bash
node -e "const d = require('./deployment-info.json'); const a = {conditionalTokens: d.contracts.conditionalTokens, collateral: d.contracts.usdc, fpmmImplementation: d.contracts.fpmmImplementation, factory: d.contracts.factory, router: d.contracts.router, sedaCore: d.contracts.sedaCore, sedaModule: d.contracts.sedaModule}; require('fs').writeFileSync('addresses.json', JSON.stringify(a, null, 2));"
```

---

## Part 2A: Traditional Admin Resolution Flow

### Step 2A.1: Add Yourself as Market Creator

```bash
npx hardhat run scripts/add-creator.js --network localhost
```

### Step 2A.2: Create Admin-Resolved Market

```bash
npx hardhat run scripts/create-market.js --network localhost
```

This creates a market with `oracleType = bytes32(0)` and empty `oracleData`, indicating admin-only resolution.

**Expected Output:**
```
✓ Market Created!
Condition ID: 0x400b25a6e2c2182bc89ef21f94c57278ab88dbfefeaf7aa5e36d658f9245555d
FPMM Address: 0xb0279Db6a2F1E01fbC8483FCCef0Be2bC6299cC3
Market info saved to market.json
```

### Step 2A.3: Buy Outcome Tokens

```bash
npx hardhat run scripts/buy-outcome.js --network localhost
```

### Step 2A.4: Fast Forward Time

```bash
npx hardhat run scripts/time-travel.js --network localhost
```

### Step 2A.5: Admin Resolves Market

```bash
npx hardhat run scripts/resolve-market.js --network localhost
```

Admin directly calls `factory.resolveMarket()` to resolve the market.

### Step 2A.6: Claim Winnings

```bash
npx hardhat run scripts/claim-winnings.js --network localhost
```

---

## Part 2B: SEDA Oracle Resolution Flow

### Step 2B.1: Add Yourself as Market Creator

```bash
npx hardhat run scripts/add-creator.js --network localhost
```

### Step 2B.2: Create SEDA-Enabled Market

```bash
npx hardhat run scripts/create-seda-market.js --network localhost
```

This script:
1. Registers an Oracle Program (e.g., "hockey")
2. Creates a market with `oracleType = keccak256("hockey")` and `oracleData` containing API parameters

**Expected Output:**
```
Registering Oracle Program...
Oracle Type: 0x86a6fb1ec532bba9ea78ebcc659d1497ce62f3b0eaf465c45bc2786549f6a5e3
Program ID: 0x1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa
✓ Oracle Program registered

Creating SEDA-enabled market...
Question: Toronto Maple Leafs vs Boston Bruins - Jan 15, 2025
Outcomes: [ 'Toronto Wins', 'Boston Wins' ]
Oracle Type: hockey
Oracle Data: {"api_url":"https://api-web.nhle.com/v1","game_id":"2024020123"}

✓ SEDA Market Created!
Condition ID: 0xb8f98f3d7ec163d8c3b947436cc6f91bdda0f4b1dc0f115b7ad7f44d8072abc2
Market info saved to seda-market.json
```

### Step 2B.3: Buy Outcome Tokens (Optional)

```bash
# Modify buy-outcome.js to use seda-market.json instead of market.json
npx hardhat run scripts/buy-outcome.js --network localhost
```

### Step 2B.4: Fast Forward Time

```bash
npx hardhat run scripts/seda-time-travel.js --network localhost
```

This custom script fast-forwards to just after the market's end time (not 1 year like the original).

**Expected Output:**
```
Market End Time: 2025-12-12T03:37:56.000Z
Current Time: 2025-12-05T03:37:56.000Z
Time to travel: 604860 seconds (~7 days)

✓ Time traveled successfully!
```

### Step 2B.5: Request SEDA Resolution

**Anyone can call this** after the market ends.

```bash
npx hardhat run scripts/seda-request-resolution.js --network localhost
```

This posts a data request to the SEDA Prover Contract.

**Expected Output:**
```
Requesting SEDA resolution...
Condition ID: 0xb8f98f3d7ec163d8c3b947436cc6f91bdda0f4b1dc0f115b7ad7f44d8072abc2
Oracle Type: hockey
Estimated Fee: 0.0003 ETH

✓ SEDA Resolution Requested!
Request ID: 0x3e328dec8557b47e565f94bc0e55496fc404018a11a7f6c9c1ed76c110bcfd09
Transaction Hash: 0x53c93394707aaff48ef43a54543e6b17de6109a9dec5f84232d4fc345c09033e
```

### Step 2B.6: Simulate SEDA Oracle (Testing Only)

In production, the SEDA network would process the request. For testing, we simulate it:

```bash
npx hardhat run scripts/seda-simulate-oracle.js --network localhost
```

This admin function sets the oracle result in MockSedaCore.

**Expected Output:**
```
Simulating SEDA Oracle Result...
Request ID: 0x3e328dec8557b47e565f94bc0e55496fc404018a11a7f6c9c1ed76c110bcfd09

Setting oracle result...
Winning Outcome: 0 (Toronto Wins)

✓ Oracle result set!
```

**In Production:**
- SEDA overlay nodes fetch data from NHL API
- Multiple nodes reach consensus
- Result is posted back to SEDA Prover Contract
- Wait 15-60 seconds for processing

### Step 2B.7: Fulfill SEDA Resolution

**Anyone can call this** once SEDA has processed the request.

```bash
npx hardhat run scripts/seda-fulfill-resolution.js --network localhost
```

This pulls the verified result from SEDA Prover and resolves the market.

**Expected Output:**
```
Fulfilling SEDA resolution...
Question: Toronto Maple Leafs vs Boston Bruins - Jan 15, 2025

✓ Market Resolved via SEDA!
Winning Outcome: 0
Winner: Toronto Wins
Transaction Hash: 0x...

Verification:
Market Resolved: true
Winning Outcome: 0
```

### Step 2B.8: Claim Winnings

```bash
npx hardhat run scripts/claim-winnings.js --network localhost
```

---

## Resolution Flow Comparison

| Step | Admin Resolution | SEDA Oracle Resolution |
|------|------------------|------------------------|
| 1. Market Ends | Wait for endTime | Wait for endTime |
| 2. Data Source | Admin verifies manually | SEDA nodes fetch from API |
| 3. Submit Result | Admin calls `resolveMarket()` | Anyone calls `requestResolution()` (pays ~0.0003 ETH) |
| 4. Processing | Immediate | SEDA network processes (15-60s) |
| 5. Finalize | N/A | Anyone calls `fulfillResolution()` |
| 6. Trust | Trust admin | Decentralized consensus (≥66% nodes) |
| 7. Fallback | N/A | Admin can override after 1-hour timeout |

---

## SEDA Resolution Architecture

```
┌─────────────────────────────────────────────────────────────┐
│ User calls: sedaModule.requestResolution()                 │
│ - Pays ~0.0003 ETH fee                                     │
│ - Specifies oracle type & data                             │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ SEDA Resolution Module                                      │
│ - Validates oracle type matches market                      │
│ - Looks up Oracle Program ID                                │
│ - Posts request to SEDA Prover                              │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ SEDA Prover Contract (On-Chain)                            │
│ - Stores request                                            │
│ - Emits event for SEDA network                              │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ SEDA Network (Off-Chain)                                    │
│ - Overlay nodes execute Oracle Program (WASM)               │
│ - Each node fetches data from NHL API                       │
│ - Tally phase aggregates results                            │
│ - Consensus check (≥66% agreement)                          │
│ - Solvers relay result back to Prover                       │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ User calls: sedaModule.fulfillResolution()                 │
│ - Pulls result from SEDA Prover                             │
│ - Verifies consensus flag                                   │
│ - Calls factory.resolveMarketInternal()                     │
└─────────────────────────────────────────────────────────────┘
```

---

## All Available Scripts

**Core Scripts (Work with both methods):**
- **scripts/deploy.js** - Deploy all contracts including SEDA ✅
- **scripts/add-creator.js** - Add market creator ✅
- **scripts/buy-outcome.js** - Buy outcome tokens (place bet) ✅
- **scripts/claim-winnings.js** - Claim winning tokens ✅
- **scripts/verify-balances.js** - Check all balances ✅

**Admin Resolution Scripts:**
- **scripts/create-market.js** - Create admin-resolved market ✅
- **scripts/time-travel.js** - Fast forward 1 year + 1 day ✅
- **scripts/resolve-market.js** - Admin resolves market ✅

**SEDA Resolution Scripts (NEW):**
- **scripts/create-seda-market.js** - Create SEDA-enabled market ✅
- **scripts/seda-time-travel.js** - Smart time travel to market end ✅
- **scripts/seda-request-resolution.js** - Request SEDA resolution ✅
- **scripts/seda-simulate-oracle.js** - Simulate oracle (testing only) ✅
- **scripts/seda-fulfill-resolution.js** - Fulfill SEDA resolution ✅

---

## Oracle Program Example (Hockey)

The Oracle Program is a Rust WASM module deployed to SEDA network:

```rust
#[no_mangle]
pub extern "C" fn execute() {
    // 1. Parse inputs (API URL, game ID)
    let inputs = Process::get_inputs();
    let params: OracleInput = seda_json::from_slice(&inputs).unwrap();

    // 2. Fetch game data from NHL API
    let url = format!("{}/gamecenter/{}/landing", params.api_url, params.game_id);
    let response = http_fetch(&url).unwrap();

    // 3. Parse response
    let game_data: GameData = seda_json::from_slice(&response).unwrap();

    // 4. Verify game is final
    if game_data.game_state != "OFF" && game_data.game_state != "FINAL" {
        Process::error("Game not finished".to_string());
        return;
    }

    // 5. Determine winner
    let outcome = if game_data.home_team.score > game_data.away_team.score {
        0  // Home wins
    } else {
        1  // Away wins
    };

    // 6. Return result
    Process::success(seda_json::to_vec(&outcome).unwrap());
}
```

See `specs.md` Section 3.7 for complete implementation details.

---

## Troubleshooting

### SEDA-Specific Issues

**Issue:** "oracle type mismatch" error
**Solution:** Ensure the `oracleType` passed to `requestResolution()` matches the market's stored `oracleType`.

**Issue:** "!consensus" error during fulfill
**Solution:** In testing, ensure you called `seda-simulate-oracle.js`. In production, SEDA network may not have reached consensus - wait longer or check Oracle Program logs.

**Issue:** "settlement expired" error
**Solution:** Market resolution must happen within 7 days of market end. Use `seda-time-travel.js` instead of the default `time-travel.js`.

**Issue:** "!oracle" error during request
**Solution:** Oracle Program not registered. Run the Oracle Program registration part of `create-seda-market.js` first.

### General Issues

**Issue:** "outcomes" error during market creation
**Solution:** Markets limited to 2-3 outcomes only.

**Issue:** "slip" error during trade
**Solution:** Price moved too much. The script uses 1% slippage, which should be enough for testing.

**Issue:** Contract addresses different from guide
**Solution:** This is normal! Addresses change each time you restart the local node. Use the addresses in your `addresses.json` file.

---

## Production Deployment

For testnet/mainnet with real SEDA oracle:

1. **Check for existing SEDA Prover Contract:**
   - Visit https://docs.seda.xyz/home/for-developers/seda-core/prover-contract-deployments
   - Look for Hyperliquid testnet/mainnet deployment
   - Use existing deployment if available

2. **Deploy Oracle Programs:**
   ```bash
   # Clone SEDA starter kit
   git clone git@github.com:sedaprotocol/seda-starter-kit.git
   cd seda-starter-kit/oracle-programs

   # Create and build your Oracle Program
   cargo build --release --target wasm32-wasip1

   # Deploy to SEDA Network
   cargo xtask deploy hockey-oracle --network testnet
   # Returns: Program ID: 0x1234...
   ```

3. **Deploy prediction market contracts:**
   - Update `.env` with real RPC URL and private key
   - Use `--network hyperliquid` instead of `--network localhost`
   - Use real SEDA Prover address (not MockSedaCore)

4. **Register Oracle Programs:**
   ```javascript
   await sedaModule.registerDataProgram(
       ethers.id("hockey"),
       "0x1234..."  // Real Program ID from deployment
   );
   ```

5. **Create markets with oracle metadata:**
   - Set appropriate `oracleType` (e.g., keccak256("hockey"))
   - Include API parameters in `oracleData`

6. **Resolution flow:**
   - Anyone calls `requestResolution()` (pays ~0.0003 ETH)
   - Wait 15-60 seconds for SEDA network processing
   - Anyone calls `fulfillResolution()` to finalize

---

## Next Steps

- Test 3-outcome SEDA markets
- Deploy custom Oracle Programs for different sports
- Build frontend with SEDA resolution UI
- Monitor SEDA network performance
- Review security audit report (`AUDIT_REPORT.md`)
- Study technical specifications (`specs.md`)

---

**All scripts in this guide have been tested and work correctly.**

For more details, see:
- Technical Specification: `specs.md`
- Security Audit: `AUDIT_REPORT.md`
- SEDA Integration Guide: `SEDA_ORACLE_INTEGRATION.md`
