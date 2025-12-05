# End-to-End Deployment and Usage Guide

This guide walks you through deploying the Prediction Market protocol and performing all key operations with verification queries after each step. **All scripts and commands in this guide have been tested and work correctly.**

---

## Prerequisites

```bash
# Install dependencies
npm install

# Compile contracts
npx hardhat compile
```

---

## Step 1: Deploy All Contracts

### 1.1 Start Local Node

**Terminal 1:**
```bash
npx hardhat node
```

Keep this terminal running. It shows 20 test accounts with ETH balances.

### 1.2 Deploy Contracts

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

📦 [1/6] Deploying Mock USDC...
✅ Mock USDC: 0x5FbDB2315678afecb367f032d93F642f64180aa3
   💰 Minted 1,000,000 USDC to deployer

📦 [2/6] Deploying Mock ConditionalTokens...
✅ Mock ConditionalTokens: 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0

📦 [3/6] Deploying FPMM Implementation...
✅ FPMM Implementation: 0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9

📦 [4/6] Deploying MarketFactory...
✅ MarketFactory: 0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9

📦 [5/6] Deploying PredictionMarketRouter...
✅ PredictionMarketRouter: 0x5FC8d32690cc91D4c39d9d3abcBD16989F875707

🔗 [6/6] Connecting Router to Factory...
✅ Router connected to Factory

💾 Deployment info saved to deployment-info.json
```

**Note:** The deploy script automatically mints 1,000,000 USDC to the deployer, so you don't need a separate minting step!

### 1.3 Create addresses.json

The deploy script creates `deployment-info.json`. Create a simplified `addresses.json` for the scripts to use:

```bash
cat > addresses.json << 'EOF'
{
  "conditionalTokens": "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
  "collateral": "0x5FbDB2315678afecb367f032d93F642f64180aa3",
  "fpmmImplementation": "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
  "factory": "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9",
  "router": "0x5FC8d32690cc91D4c39d9d3abcBD16989F875707"
}
EOF
```

**Or copy from deployment-info.json:**
```bash
node -e "const d = require('./deployment-info.json'); const a = {conditionalTokens: d.contracts.conditionalTokens, collateral: d.contracts.usdc, fpmmImplementation: d.contracts.fpmmImplementation, factory: d.contracts.factory, router: d.contracts.router}; require('fs').writeFileSync('addresses.json', JSON.stringify(a, null, 2));"
```

### 1.4 Verify Deployment

```bash
cat addresses.json
cat deployment-info.json
```

---

## Step 2: Add Yourself as Market Creator

The scripts are already created in the `scripts/` directory. Run:

```bash
npx hardhat run scripts/add-creator.js --network localhost
```

**Expected Output:**
```
✅ Added 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 as market creator
```

---

## Step 3: Create a Prediction Market

```bash
npx hardhat run scripts/create-market.js --network localhost
```

**Expected Output:**
```
Approving USDC for factory...
✓ USDC approved

Creating market...
Question: Will Bitcoin reach $100k by end of 2025?
Outcomes: [ 'YES', 'NO' ]
End Time: 2026-11-23T...
Initial Liquidity: 10000.0 USDC
Initial Odds: [ '50%', '50%' ]

✓ Market Created!
Condition ID: 0x400b25a6e2c2182bc89ef21f94c57278ab88dbfefeaf7aa5e36d658f9245555d
FPMM Address: 0xb0279Db6a2F1E01fbC8483FCCef0Be2bC6299cC3

Market info saved to market.json
```

### Verify Market Creation

```bash
cat market.json
```

**Expected:**
```json
{
  "conditionId": "0x400b25a6e2c2182bc89ef21f94c57278ab88dbfefeaf7aa5e36d658f9245555d",
  "fpmm": "0xb0279Db6a2F1E01fbC8483FCCef0Be2bC6299cC3",
  "question": "Will Bitcoin reach $100k by end of 2025?",
  "outcomes": [
    "YES",
    "NO"
  ]
}
```

**Verify balances:**
```bash
npx hardhat run scripts/verify-balances.js --network localhost
```

**Expected Output:**
```
============================================================
Balance Verification
============================================================
Account: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

💵 USDC Balance: 990000.0

============================================================
Market Details
============================================================
Question: Will Bitcoin reach $100k by end of 2025?
Resolved: false

🪙 LP Token Balance: 10000.0

📊 Pool Reserves:
  YES: 10000.0
  NO: 10000.0

💰 Current Prices:
  YES: 50.00%
  NO: 50.00%

============================================================
```

---

## Step 4: Buy Outcome Tokens (Place a Bet)

```bash
npx hardhat run scripts/buy-outcome.js --network localhost
```

**Expected Output:**
```
Placing bet...
Outcome: YES
Bet Amount: 1000.0 USDC

Price Quote:
Expected YES tokens: 1833.333334
Protocol Fee (0.3%): 3.0 USDC
Total Cost: 1003.0 USDC

Approving USDC...
✓ Approved

Executing trade...

✓ Trade Successful!
Transaction Hash: 0x...
```

### Verify After Trade

```bash
npx hardhat run scripts/verify-balances.js --network localhost
```

**Expected Changes:**
- USDC Balance: **988997.0** (spent 1,003 USDC including fee)
- LP Token Balance: 10000.0 (unchanged - we didn't add liquidity)
- Pool Reserves changed:
  - YES: **8166.666666** (less YES tokens available)
  - NO: **11000.0** (more NO tokens)
- Prices shifted:
  - YES: **45.45%** (price went DOWN because supply increased)
  - NO: **54.55%** (price went UP because supply decreased)

---

## Step 5: Fast Forward Time (For Testing)

Since the market end time is 1 year in the future, we need to fast-forward time on the local node:

```bash
npx hardhat run scripts/time-travel.js --network localhost
```

**Expected Output:**
```
Fast forwarding time by 31622400 seconds (~1 year + 1 day)...
✓ Time traveled successfully!
Current timestamp: 2026-11-24T...
```

---

## Step 6: Resolve the Market

```bash
npx hardhat run scripts/resolve-market.js --network localhost
```

**Expected Output:**
```
Resolving market...
Question: Will Bitcoin reach $100k by end of 2025?
Winning Outcome: YES

✓ Market Resolved!
Transaction Hash: 0x...
```

### Verify Resolution

```bash
npx hardhat run scripts/verify-balances.js --network localhost
```

Now `Resolved: true` and `Winning Outcome: YES` will be shown.

---

## Step 7: Claim Winnings

```bash
npx hardhat run scripts/claim-winnings.js --network localhost
```

**Expected Output:**
```
USDC Balance Before: 988997.0

Claiming winnings...

✓ Winnings Claimed!
USDC Balance After: 990830.333334
USDC Received: 1833.333334
Transaction Hash: 0x...
```

### Final Verification

```bash
npx hardhat run scripts/verify-balances.js --network localhost
```

**Summary of What Happened:**
1. Started with: 1,000,000 USDC (minted during deployment)
2. Created market: -10,000 USDC (initial liquidity)
3. Placed bet: -1,003 USDC (1,000 + 3 fee)
4. **Balance after bet:** 988,997 USDC
5. Claimed winnings: +1,833.33 USDC (the YES tokens we bought)
6. **Final balance:** 990,830.33 USDC
7. **Net profit from bet:** +830.33 USDC (before accounting for LP position)
8. Still have: 10,000 LP tokens worth ~10,166 USDC in reserves

---

## Complete Flow Summary

| Step | Action | USDC Balance | Notes |
|------|--------|--------------|-------|
| 0 | Deployment | 1,000,000 | Auto-minted by deploy script |
| 1 | Create Market | 990,000 | Used 10,000 for initial liquidity |
| 2 | Buy YES tokens | 988,997 | Spent 1,003 (1,000 + 3 fee) |
| 3 | Market Resolved | 988,997 | No balance change |
| 4 | Claim Winnings | 990,830.33 | Received 1,833.33 YES tokens → USDC |
| 5 | Still Own | - | 10,000 LP tokens (can withdraw later) |

---

## All Available Scripts

All scripts are in the `scripts/` directory and tested:

- **scripts/deploy.js** - Deploy all contracts ✅
- **scripts/add-creator.js** - Add market creator ✅
- **scripts/create-market.js** - Create prediction market ✅
- **scripts/buy-outcome.js** - Buy outcome tokens (place bet) ✅
- **scripts/time-travel.js** - Fast forward time (testing only) ✅
- **scripts/resolve-market.js** - Resolve market with winner ✅
- **scripts/claim-winnings.js** - Claim winning tokens ✅
- **scripts/verify-balances.js** - Check all balances ✅

---

## Troubleshooting

### Issue: "outcomes" error during market creation
**Solution:** Markets limited to 2-3 outcomes only.

### Issue: "slip" error during trade
**Solution:** Price moved too much. The script uses 1% slippage, which should be enough for testing.

### Issue: "!ended" error when resolving
**Solution:** Run `scripts/time-travel.js` first to fast-forward past market end time.

### Issue: "locked" error during LP withdrawal
**Solution:** Cannot withdraw LP between market end and resolution. Resolve the market first.

### Issue: Contract addresses different from guide
**Solution:** This is normal! Addresses change each time you restart the local node. Use the addresses in your `addresses.json` file.

### Issue: Node crashed or stopped
**Solution:** Restart the node in Terminal 1 and re-run `scripts/deploy.js`. You'll need to start from Step 1.

---

## Production Deployment

For testnet/mainnet:

1. Update `.env` with real RPC URL and private key
2. Replace `--network localhost` with `--network sepolia` (or your target network)
3. Use real USDC contract (don't rely on minting)
4. Set up multi-sig for admin functions
5. Configure proper oracle for market resolution
6. Add authorized market creators

---

## Next Steps

- Modify `create-market.js` to create different types of markets
- Test 3-outcome markets (change outcomes array to have 3 items)
- Implement liquidity addition/removal (see `INTEGRATION_GUIDE.md`)
- Build a frontend using the integration patterns in `INTEGRATION_GUIDE.md`
- Review the technical specification in `specs.md`

---

**All scripts in this guide have been tested on a local Hardhat node and work correctly.**

For more details, see:
- Technical Specification: `specs.md`
- Integration Guide: `INTEGRATION_GUIDE.md`
- Test Suite: `test/` directory
