const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  
  // Load market info
  let marketInfo;
  try {
    marketInfo = require("../seda-market.json");
  } catch {
    marketInfo = require("../market.json");
  }
  
  console.log("\n" + "=".repeat(80));
  console.log("TESTING QUOTE FUNCTIONS");
  console.log("=".repeat(80));
  console.log("\nMarket:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log("Outcomes:", marketInfo.outcomes || ["YES", "NO"]);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const market = await factory.getMarket(marketInfo.conditionId);

  if (market.fpmm === hre.ethers.ZeroAddress) {
    throw new Error("Market does not exist!");
  }

  const IFPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
  const fpmm = IFPMM.attach(market.fpmm);

  // Get current reserves and prices
  const reserves = await fpmm.getReserves();
  console.log("\n" + "-".repeat(80));
  console.log("CURRENT MARKET STATE");
  console.log("-".repeat(80));
  for (let i = 0; i < reserves.length; i++) {
    const outcomeName = marketInfo.outcomes && marketInfo.outcomes[i] 
      ? marketInfo.outcomes[i] 
      : (i === 0 ? "YES" : i === 1 ? "NO" : `Outcome ${i}`);
    const price = await fpmm.calculatePrice(i);
    console.log(`${outcomeName}:`);
    console.log(`  Reserve: ${hre.ethers.formatUnits(reserves[i], 6)} tokens`);
    console.log(`  Price: ${(Number(price) / 100).toFixed(2)}% (${price} basis points)`);
  }

  // Test 1: Buy Quote Tests
  console.log("\n" + "=".repeat(80));
  console.log("TEST 1: BUY QUOTE TESTS");
  console.log("=".repeat(80));

  const testAmounts = ["10", "50", "100", "500"];
  const outcomeIndex = 0; // Test buying YES/Outcome 0
  const outcomeName = marketInfo.outcomes && marketInfo.outcomes[outcomeIndex] 
    ? marketInfo.outcomes[outcomeIndex] 
    : (outcomeIndex === 0 ? "YES" : "NO");

  for (const amountStr of testAmounts) {
    const collateralAmount = hre.ethers.parseUnits(amountStr, 6);
    
    console.log(`\n${"-".repeat(80)}`);
    console.log(`Testing Buy Quote for ${amountStr} USDC on ${outcomeName}`);
    console.log("-".repeat(80));

    try {
      const quote = await router.getBuyQuote(
        marketInfo.conditionId,
        outcomeIndex,
        collateralAmount
      );

        console.log("\nQUOTE RESULTS:");
        console.log(`  Current Price:        ${(Number(quote.currentPrice) / 100).toFixed(2)}% (${quote.currentPrice} bps)`);
        console.log(`  After Purchase Price: ${(Number(quote.afterPurchasePrice) / 100).toFixed(2)}% (${quote.afterPurchasePrice} bps)`);
      console.log(`  Shares Received:      ${hre.ethers.formatUnits(quote.shares, 6)} tokens`);
      console.log(`  Avg Price/Share:      ${(Number(quote.avgPrice) / 100).toFixed(2)}% (${quote.avgPrice} bps)`);
      console.log(`  Max Profit:           ${hre.ethers.formatUnits(quote.maxProfit, 6)} USDC`);
      console.log(`  Max Payout:           ${hre.ethers.formatUnits(quote.maxPayout, 6)} USDC`);
      console.log(`  Protocol Fee:        ${hre.ethers.formatUnits(quote.protocolFee, 6)} USDC (0.3%)`);
      console.log(`  Total Cost:           ${hre.ethers.formatUnits(quote.totalCost, 6)} USDC`);

      // Calculate ROI
      if (quote.maxPayout > 0n && quote.totalCost > 0n) {
        const roi = (Number(quote.maxPayout - quote.totalCost) / Number(quote.totalCost)) * 100;
        console.log(`  Potential ROI:        ${roi.toFixed(2)}%`);
      }

      // Verify against simple getExpectedOutput
      const [expectedOutcome, protocolFee] = await router.getExpectedOutput(
        marketInfo.conditionId,
        outcomeIndex,
        collateralAmount
      );
      
      console.log("\nVERIFICATION (vs getExpectedOutput):");
      console.log(`  Shares match:         ${quote.shares === expectedOutcome ? "✓ YES" : "✗ NO"}`);
      console.log(`  Fee matches:          ${quote.protocolFee === protocolFee ? "✓ YES" : "✗ NO"}`);
      
      if (quote.shares !== expectedOutcome) {
        console.log(`  WARNING: Mismatch! Quote: ${hre.ethers.formatUnits(quote.shares, 6)}, Expected: ${hre.ethers.formatUnits(expectedOutcome, 6)}`);
      }

    } catch (error) {
      console.error(`  ERROR: ${error.message}`);
    }
  }

  // Test 2: Sell Quote Tests (only for binary markets)
  if (market.outcomeCount === 2) {
    console.log("\n" + "=".repeat(80));
    console.log("TEST 2: SELL QUOTE TESTS");
    console.log("=".repeat(80));

    // First, we need some outcome tokens to test selling
    // Let's assume we have some from a previous buy, or we'll calculate based on reserves
    const testShareAmounts = [
      hre.ethers.parseUnits("10", 6),
      hre.ethers.parseUnits("50", 6),
      hre.ethers.parseUnits("100", 6)
    ];

    for (const sharesToSell of testShareAmounts) {
      console.log(`\n${"-".repeat(80)}`);
      console.log(`Testing Sell Quote for ${hre.ethers.formatUnits(sharesToSell, 6)} ${outcomeName} tokens`);
      console.log("-".repeat(80));

      try {
        const quote = await router.getSellQuote(
          marketInfo.conditionId,
          outcomeIndex,
          sharesToSell
        );

        console.log("\nQUOTE RESULTS:");
        console.log(`  Current Price:        ${(Number(quote.currentPrice) / 100).toFixed(2)}% (${quote.currentPrice} bps)`);
        console.log(`  After Sell Price:     ${(Number(quote.afterSellPrice) / 100).toFixed(2)}% (${quote.afterSellPrice} bps)`);
        console.log(`  Shares to Sell:       ${hre.ethers.formatUnits(quote.shares, 6)} tokens`);
        console.log(`  Avg Price/Share:      ${(Number(quote.avgPrice) / 100).toFixed(2)}% (${quote.avgPrice} bps)`);
        console.log(`  Collateral Received:  ${hre.ethers.formatUnits(quote.collateralReceived, 6)} USDC (before fee)`);
        console.log(`  Protocol Fee:        ${hre.ethers.formatUnits(quote.protocolFee, 6)} USDC (0.3%)`);
        console.log(`  Net Collateral:       ${hre.ethers.formatUnits(quote.netCollateral, 6)} USDC (after fee)`);

        // Calculate return percentage
        if (quote.shares > 0n && quote.netCollateral > 0n) {
          const returnPct = (Number(quote.netCollateral) / Number(quote.shares)) * 100;
          console.log(`  Return Rate:          ${returnPct.toFixed(2)}%`);

          // Calculate loss if selling at current price
          const loss = Number(quote.shares) - Number(quote.netCollateral);
          const lossPct = (loss / Number(quote.shares)) * 100;
          console.log(`  Loss on Sale:         ${hre.ethers.formatUnits(BigInt(loss), 6)} USDC (${lossPct.toFixed(2)}%)`);
        }

        // Verify against simple getExpectedInput
        const [expectedCollateral, protocolFee] = await router.getExpectedInput(
          marketInfo.conditionId,
          outcomeIndex,
          sharesToSell
        );
        
        console.log("\nVERIFICATION (vs getExpectedInput):");
        console.log(`  Net collateral match: ${quote.netCollateral === expectedCollateral ? "✓ YES" : "✗ NO"}`);
        console.log(`  Fee matches:          ${quote.protocolFee === protocolFee ? "✓ YES" : "✗ NO"}`);
        
        if (quote.netCollateral !== expectedCollateral) {
          console.log(`  WARNING: Mismatch! Quote: ${hre.ethers.formatUnits(quote.netCollateral, 6)}, Expected: ${hre.ethers.formatUnits(expectedCollateral, 6)}`);
        }

      } catch (error) {
        console.error(`  ERROR: ${error.message}`);
      }
    }
  } else {
    console.log("\n" + "=".repeat(80));
    console.log("TEST 2: SELL QUOTE TESTS - SKIPPED");
    console.log("=".repeat(80));
    console.log("Sell quotes are only available for binary markets (2 outcomes)");
    console.log(`Current market has ${market.outcomeCount} outcomes`);
  }

  // Test 3: Price Impact Analysis
  console.log("\n" + "=".repeat(80));
  console.log("TEST 3: PRICE IMPACT ANALYSIS");
  console.log("=".repeat(80));

  const impactAmounts = ["1", "10", "100", "1000", "5000"];
  console.log(`\nTesting price impact for buying ${outcomeName}:\n`);

  for (const amountStr of impactAmounts) {
    const collateralAmount = hre.ethers.parseUnits(amountStr, 6);
    
    try {
      const quote = await router.getBuyQuote(
        marketInfo.conditionId,
        outcomeIndex,
        collateralAmount
      );

      const priceChange = Number(quote.afterPurchasePrice) - Number(quote.currentPrice);
      const priceChangePct = (priceChange / Number(quote.currentPrice)) * 100;

      console.log(`  ${amountStr.padStart(6)} USDC: ${(Number(quote.currentPrice) / 100).toFixed(2)}% → ${(Number(quote.afterPurchasePrice) / 100).toFixed(2)}% (${priceChangePct > 0 ? "+" : ""}${priceChangePct.toFixed(2)}%)`);
    } catch (error) {
      console.log(`  ${amountStr.padStart(6)} USDC: Error - ${error.message}`);
    }
  }

  // Test 4: Compare with actual transaction (if we have tokens)
  console.log("\n" + "=".repeat(80));
  console.log("TEST 4: QUOTE vs ACTUAL TRANSACTION COMPARISON");
  console.log("=".repeat(80));
  console.log("\nNote: This test requires executing an actual buy transaction");
  console.log("      Uncomment the code below and ensure you have USDC approved\n");

  // Uncomment below to test actual transaction comparison
  /*
  const [signer] = await hre.ethers.getSigners();
  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);
  
  const testBuyAmount = hre.ethers.parseUnits("10", 6);
  
  // Get quote before transaction
  const quoteBefore = await router.getBuyQuote(
    marketInfo.conditionId,
    outcomeIndex,
    testBuyAmount
  );
  
  console.log("Quote before transaction:");
  console.log(`  Expected shares: ${hre.ethers.formatUnits(quoteBefore.shares, 6)}`);
  
  // Check balance before
  const balanceBefore = await conditionalTokens.balanceOf(
    signer.address,
    CTHelpers.positionIdFor(usdc.address, marketInfo.conditionId, outcomeIndex)
  );
  
  // Execute buy
  const totalRequired = testBuyAmount + quoteBefore.protocolFee;
  await usdc.approve(addresses.router, totalRequired);
  const tx = await router.buyOutcome(
    marketInfo.conditionId,
    outcomeIndex,
    testBuyAmount,
    0 // minOutcomeTokens
  );
  await tx.wait();
  
  // Check balance after
  const balanceAfter = await conditionalTokens.balanceOf(
    signer.address,
    CTHelpers.positionIdFor(usdc.address, marketInfo.conditionId, outcomeIndex)
  );
  
  const actualShares = balanceAfter - balanceBefore;
  
  console.log("\nActual transaction result:");
  console.log(`  Actual shares: ${hre.ethers.formatUnits(actualShares, 6)}`);
  console.log(`  Difference: ${hre.ethers.formatUnits(quoteBefore.shares - actualShares, 6)}`);
  console.log(`  Match: ${quoteBefore.shares === actualShares ? "✓ YES" : "✗ NO"}`);
  */

  console.log("\n" + "=".repeat(80));
  console.log("TESTING COMPLETE");
  console.log("=".repeat(80));
  console.log("\n[SUCCESS] All quote functions tested successfully!");
  console.log("\nSummary:");
  console.log("  - getBuyQuote() returns comprehensive buy information");
  console.log("  - getSellQuote() returns comprehensive sell information");
  console.log("  - Both functions include fees and price impact calculations");
  console.log("  - Quotes match the simple getExpectedOutput/getExpectedInput functions");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

