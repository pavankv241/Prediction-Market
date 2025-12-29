# Complete Flow Guide: Deployment to Market Resolution

This guide covers the complete flow from deploying contracts to resolving markets and claiming winnings.

## Overview

1. **Deploy Contracts** - Deploy all system contracts
2. **Register Oracle Programs** - Register SEDA oracle programs
3. **Create Market** - Create a prediction market
4. **Add Liquidity** - Add initial liquidity to the market
5. **Buy Outcome** - Users buy outcome tokens
6. **Sell Outcome** - Users sell outcome tokens (optional)
7. **Market Resolution** - Resolve the market (admin or SEDA oracle)
8. **Claim Winnings** - Users claim their winnings

---

## Step-by-Step Guide

### Step 1: Deploy All Contracts

Deploy all contracts to your network:

```bash
npx hardhat run scripts/deploy.js --network arbitrumSepolia
```

**What it does:**
- Deploys MockERC20 (USDC)
- Deploys MockConditionalTokens
- Deploys FPMM Implementation
- Deploys MarketFactory
- Deploys PredictionMarketRouter
- Deploys/Configures SEDA Prover
- Deploys SEDA Resolution Module
- Registers SEDA Module with Factory
- Saves addresses to `deployment-info.json` and `addresses.json`

**Output:**
- `addresses.json` - All contract addresses
- `deployment-info.json` - Full deployment details

---

### Step 2: Register Oracle Programs

Register oracle programs with the SEDA Resolution Module:

```bash
npx hardhat run scripts/register-oracle-programs.js --network arbitrumSepolia
```

**What it does:**
- Registers Hockey Oracle Program
- Registers Football Oracle Program
- Verifies registrations

**Note:** This step is only needed if you're using SEDA oracles. For admin-only resolution, skip this step.

---

### Step 3: Create Market

Create a new prediction market:

#### Option A: Admin-Only Resolution Market

```bash
npx hardhat run scripts/create-market.js --network arbitrumSepolia
```

**What it does:**
- Creates market with admin-only resolution
- Sets initial liquidity (10,000 USDC)
- Sets initial odds (50-50)
- Saves market info to `market.json`

#### Option B: SEDA Oracle Market

```bash
npx hardhat run scripts/create-seda-market.js --network arbitrumSepolia
```

**What it does:**
- Creates market with SEDA oracle resolution
- Sets oracle type and data
- Sets initial liquidity
- Saves market info to `seda-market.json`

**Market Parameters:**
- `question` - Market question
- `outcomes` - Array of outcome labels (e.g., ["YES", "NO"])
- `endTime` - Market end timestamp
- `initialLiquidity` - Initial liquidity in USDC
- `initialOdds` - Initial odds in basis points (e.g., [5000, 5000] = 50-50)

---

### Step 4: Add Liquidity (Optional)

If you want to add more liquidity to the market:

```bash
# Use the router's addLiquiditySimple function
# Or interact directly with the FPMM contract
```

**Note:** Initial liquidity is added automatically when creating the market.

---

### Step 5: Buy Outcome Tokens

Users can buy outcome tokens:

```bash
npx hardhat run scripts/buy-outcome.js --network arbitrumSepolia
```

**What it does:**
- Approves USDC for router
- Buys YES outcome (1000 USDC)
- Buys NO outcome (500 USDC)
- Shows tokens received

**Customize:**
- Edit `buy-outcome.js` to change amounts or outcomes
- Or use router directly: `router.buyOutcome(conditionId, outcomeIndex, amount, minOutcomeTokens)`

---

### Step 6: Sell Outcome Tokens (Optional)

Users can sell outcome tokens back before market ends:

```bash
npx hardhat run scripts/sell-outcome.js --network arbitrumSepolia
```

**What it does:**
- Checks user's outcome token balance
- Shows expected collateral return
- Sells outcome tokens
- Returns collateral (minus fees)

**Customize:**
```bash
# Sell specific amount
npx hardhat run scripts/sell-outcome.js --network arbitrumSepolia -- 0 500
# Args: [outcomeIndex] [amountInUSDC]
```

---

### Step 7: Market Resolution

Resolve the market after it ends:

#### Option A: Admin Resolution

```bash
npx hardhat run scripts/resolve-market.js --network arbitrumSepolia
```

**What it does:**
- Resolves market with admin authority
- Sets winning outcome (default: outcome 0 = YES)
- Market becomes resolved

**Customize:**
- Edit `resolve-market.js` to change winning outcome

#### Option B: SEDA Oracle Resolution

For SEDA oracle markets:

```bash
# Step 7a: Request Resolution
npx hardhat run scripts/seda-request-resolution.js --network arbitrumSepolia

# Step 7b: Wait for oracle fulfillment (or simulate)
npx hardhat run scripts/seda-simulate-oracle.js --network arbitrumSepolia

# Step 7c: Fulfill Resolution
npx hardhat run scripts/seda-fulfill-resolution.js --network arbitrumSepolia
```

**What it does:**
- Requests resolution from SEDA oracle
- Oracle fetches real-world data
- Fulfills resolution with winning outcome
- Market becomes resolved

---

### Step 8: Claim Winnings

Users claim their winnings after market resolution:

```bash
npx hardhat run scripts/claim-winnings.js --network arbitrumSepolia
```

**What it does:**
- Merges outcome positions
- Redeems winning outcome tokens to collateral
- Transfers collateral to user
- Shows transaction hash

**Note:** Only users with winning outcome tokens can claim. Losing positions become worthless.

---

## Complete Example Flow

Here's a complete example running all steps:

```bash
# 1. Deploy
npx hardhat run scripts/deploy.js --network arbitrumSepolia

# 2. Register Oracles (if using SEDA)
npx hardhat run scripts/register-oracle-programs.js --network arbitrumSepolia

# 3. Create Market
npx hardhat run scripts/create-market.js --network arbitrumSepolia

# 4. Buy Outcomes
npx hardhat run scripts/buy-outcome.js --network arbitrumSepolia

# 5. (Optional) Sell Outcomes
npx hardhat run scripts/sell-outcome.js --network arbitrumSepolia

# 6. Wait for market to end (or use time-travel for testing)
npx hardhat run scripts/time-travel.js --network arbitrumSepolia

# 7. Resolve Market
npx hardhat run scripts/resolve-market.js --network arbitrumSepolia

# 8. Claim Winnings
npx hardhat run scripts/claim-winnings.js --network arbitrumSepolia
```

---

## File Structure

After running the flow, you'll have:

```
project/
├── addresses.json          # Contract addresses
├── deployment-info.json    # Full deployment details
├── market.json            # Admin market info (if created)
└── seda-market.json       # SEDA market info (if created)
```

---

## Important Notes

### Fees
- **Protocol Fee:** 0.3% (30 basis points) on both buy and sell
- Fees are deducted from collateral and sent to protocol treasury

### Slippage Protection
- Always set `minOutcomeTokens` when buying
- Always set `minCollateralOut` when selling
- Use `getExpectedOutput()` and `getExpectedInput()` to calculate expected amounts

### Market States
- **Active:** Market is open for trading
- **Ended:** Market end time has passed, trading stops
- **Resolved:** Market has been resolved with winning outcome
- **Claimable:** Users can claim winnings after resolution

### Testing
For local testing with Hardhat:
```bash
# Use hardhat network (no real transactions)
npx hardhat run scripts/deploy.js --network hardhat
npx hardhat run scripts/create-market.js --network hardhat
# ... etc
```

---

## Troubleshooting

### "Market not found"
- Check `addresses.json` has correct factory address
- Verify market was created successfully

### "Insufficient balance"
- Mint more USDC tokens (for MockERC20)
- Check user has enough collateral

### "Market already resolved"
- Cannot trade on resolved markets
- Only claim winnings is allowed

### "Market not ended"
- Wait for `endTime` to pass
- Or use `time-travel.js` for testing

---

## Next Steps

- Add more markets
- Integrate with frontend
- Set up monitoring/events
- Configure oracle programs for your use case

