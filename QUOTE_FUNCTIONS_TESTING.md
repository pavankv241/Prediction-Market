# Quote Functions Testing Guide

## Overview
This guide explains how to test the new `getBuyQuote()` and `getSellQuote()` functions in the Router contract.

## Test Script
A comprehensive test script is available at: `scripts/test-quote-functions.js`

## How to Run Tests

### Option 1: Test on Local Network
```bash
# Start local node (in one terminal)
npx hardhat node

# Run test script (in another terminal)
npx hardhat run scripts/test-quote-functions.js --network localhost
```

### Option 2: Test on Deployed Network
```bash
# Test on Arbitrum Sepolia (or your deployed network)
npx hardhat run scripts/test-quote-functions.js --network arbitrumSepolia
```

### Option 3: Test on Hardhat Network (forked)
```bash
# Fork mainnet or testnet
npx hardhat node --fork <RPC_URL>

# Then run tests
npx hardhat run scripts/test-quote-functions.js --network localhost
```

## What the Test Script Does

The test script performs the following checks:

### 1. **Buy Quote Tests**
- Tests `getBuyQuote()` with multiple amounts (10, 50, 100, 500 USDC)
- Verifies all returned values:
  - Current price
  - After purchase price
  - Shares received
  - Average price per share
  - Max profit
  - Max payout
  - Protocol fee
  - Total cost
- Compares results with `getExpectedOutput()` for accuracy

### 2. **Sell Quote Tests** (Binary markets only)
- Tests `getSellQuote()` with multiple share amounts
- Verifies all returned values:
  - Current price
  - After sell price
  - Shares to sell
  - Average price per share
  - Collateral received (before fee)
  - Protocol fee
  - Net collateral (after fee)
- Compares results with `getExpectedInput()` for accuracy

### 3. **Price Impact Analysis**
- Tests price impact for different trade sizes
- Shows how price changes with larger trades
- Helps understand slippage

### 4. **Quote vs Actual Transaction** (Optional)
- Compares quote predictions with actual transaction results
- Verifies quotes are accurate

## Manual Testing with Hardhat Console

You can also test interactively:

```bash
npx hardhat console --network <your-network>
```

Then in the console:

```javascript
const addresses = require("./addresses.json");
const marketInfo = require("./market.json"); // or seda-market.json

const Router = await ethers.getContractFactory("PredictionMarketRouter");
const router = Router.attach(addresses.router);

// Test buy quote
const collateralAmount = ethers.parseUnits("100", 6); // 100 USDC
const quote = await router.getBuyQuote(
  marketInfo.conditionId,
  0, // outcomeIndex (0 = YES)
  collateralAmount
);

console.log("Current Price:", quote.currentPrice.toString(), "bps");
console.log("After Purchase Price:", quote.afterPurchasePrice.toString(), "bps");
console.log("Shares:", ethers.formatUnits(quote.shares, 6));
console.log("Avg Price:", quote.avgPrice.toString(), "bps");
console.log("Max Profit:", ethers.formatUnits(quote.maxProfit, 6), "USDC");
console.log("Max Payout:", ethers.formatUnits(quote.maxPayout, 6), "USDC");
console.log("Protocol Fee:", ethers.formatUnits(quote.protocolFee, 6), "USDC");
console.log("Total Cost:", ethers.formatUnits(quote.totalCost, 6), "USDC");

// Test sell quote (for binary markets)
const sharesToSell = ethers.parseUnits("50", 6);
const sellQuote = await router.getSellQuote(
  marketInfo.conditionId,
  0, // outcomeIndex
  sharesToSell
);

console.log("Current Price:", sellQuote.currentPrice.toString(), "bps");
console.log("After Sell Price:", sellQuote.afterSellPrice.toString(), "bps");
console.log("Net Collateral:", ethers.formatUnits(sellQuote.netCollateral, 6), "USDC");
```

## Expected Output Format

### Buy Quote Structure
```solidity
struct BuyQuote {
    uint256 currentPrice;      // Basis points (0-10000, where 10000 = 100%)
    uint256 afterPurchasePrice; // Basis points
    uint256 shares;            // Outcome tokens received
    uint256 avgPrice;          // Basis points (cost per share)
    uint256 maxProfit;         // USDC (if outcome wins)
    uint256 maxPayout;         // USDC (if outcome wins)
    uint256 protocolFee;       // USDC (0.3% of collateral)
    uint256 totalCost;         // USDC (collateral + fee)
}
```

### Sell Quote Structure
```solidity
struct SellQuote {
    uint256 currentPrice;      // Basis points
    uint256 afterSellPrice;    // Basis points
    uint256 shares;            // Tokens being sold
    uint256 avgPrice;          // Basis points (collateral per share)
    uint256 collateralReceived; // USDC (before fee)
    uint256 protocolFee;       // USDC (0.3% of collateral received)
    uint256 netCollateral;      // USDC (after fee)
}
```

## Verification Checklist

✅ **Buy Quote Verification:**
- [ ] `shares` matches `getExpectedOutput().expectedOutcome`
- [ ] `protocolFee` matches `getExpectedOutput().protocolFee`
- [ ] `totalCost` = `collateralAmount + protocolFee`
- [ ] `maxPayout` = `shares` (1:1 if outcome wins)
- [ ] `maxProfit` = `maxPayout - collateralAmount`
- [ ] `afterPurchasePrice` > `currentPrice` (when buying increases demand)
- [ ] `avgPrice` = `(collateralAmount * 10000) / shares`

✅ **Sell Quote Verification:**
- [ ] `netCollateral` matches `getExpectedInput().expectedCollateral`
- [ ] `protocolFee` matches `getExpectedInput().protocolFee`
- [ ] `netCollateral` = `collateralReceived - protocolFee`
- [ ] `afterSellPrice` < `currentPrice` (when selling decreases demand)
- [ ] `avgPrice` = `(collateralReceived * 10000) / shares`

## Common Issues

### Issue: "Market does not exist"
**Solution:** Make sure you have a valid `market.json` or `seda-market.json` file with the correct `conditionId`.

### Issue: "Cannot connect to network"
**Solution:** 
- For localhost: Start `npx hardhat node` first
- For testnets: Check your RPC URL and network configuration
- Ensure you have the correct network name in `--network` flag

### Issue: "Trading not active"
**Solution:** Make sure the market has liquidity and trading is enabled.

### Issue: "Market resolved" or "Market ended"
**Solution:** Use a market that hasn't been resolved and hasn't passed its end time.

## Frontend Integration Example

```javascript
// In your frontend (using ethers.js)
const router = new ethers.Contract(routerAddress, routerABI, provider);

// Get buy quote
const collateralAmount = ethers.parseUnits("10", 6); // 10 USDC
const buyQuote = await router.getBuyQuote(conditionId, outcomeIndex, collateralAmount);

// Display to user
console.log(`Current Price: ${(buyQuote.currentPrice / 100).toFixed(2)}%`);
console.log(`After Purchase: ${(buyQuote.afterPurchasePrice / 100).toFixed(2)}%`);
console.log(`Shares: ${ethers.formatUnits(buyQuote.shares, 6)}`);
console.log(`Max Profit: ${ethers.formatUnits(buyQuote.maxProfit, 6)} USDC`);
console.log(`Fee: ${ethers.formatUnits(buyQuote.protocolFee, 6)} USDC`);
console.log(`Total Cost: ${ethers.formatUnits(buyQuote.totalCost, 6)} USDC`);
```

## Next Steps

1. Run the test script on your deployed network
2. Verify all outputs match expected values
3. Compare quotes with actual transaction results
4. Integrate into your frontend
5. Test with real user scenarios

For questions or issues, check the contract code comments or test the functions directly using Hardhat console.

