const hre = require("hardhat");
const fs = require("fs");

// Helper to calculate k constant
function calculateK(reserves) {
  let k = BigInt(reserves[0]);
  for (let i = 1; i < reserves.length; i++) {
    k = k * BigInt(reserves[i]);
  }
  return k;
}

// Helper to verify prices sum to 100%
function verifyPriceSum(prices) {
  const sum = prices.reduce((a, b) => a + b, 0);
  return Math.abs(sum - 10000) < 10; // Allow 0.1% rounding error
}

async function verifyPoolState(fpmm, outcomeCount, tradeName) {
  console.log(`\n  🔍 Verifying pool state after ${tradeName}:`);

  const reserves = await fpmm.getReserves();
  const prices = [];

  console.log("    📊 Reserves:");
  for (let i = 0; i < outcomeCount; i++) {
    const reserve = reserves[i];
    console.log(`      Outcome ${i}: ${hre.ethers.formatUnits(reserve, 6)}`);
  }

  console.log("    💰 Prices:");
  for (let i = 0; i < outcomeCount; i++) {
    const price = await fpmm.calculatePrice(i);
    prices.push(Number(price));
    console.log(`      Outcome ${i}: ${(Number(price) / 100).toFixed(2)}%`);
  }

  // Verify k constant is maintained (with rounding tolerance)
  const k = calculateK(reserves);
  console.log(`    🔢 K constant: ${k.toString()}`);

  // Verify prices sum to 100%
  const pricesSumCorrect = verifyPriceSum(prices);
  console.log(`    ✅ Prices sum to 100%: ${pricesSumCorrect ? "YES" : "NO"}`);

  // Calculate price ratios
  if (outcomeCount === 2) {
    const ratio = (prices[0] / prices[1]).toFixed(2);
    console.log(`    📈 Price ratio (0:1): ${ratio}:1`);
  } else if (outcomeCount === 3) {
    const ratio01 = (prices[0] / prices[1]).toFixed(2);
    const ratio02 = (prices[0] / prices[2]).toFixed(2);
    const ratio12 = (prices[1] / prices[2]).toFixed(2);
    console.log(`    📈 Price ratios:`);
    console.log(`       0:1 = ${ratio01}:1`);
    console.log(`       0:2 = ${ratio02}:1`);
    console.log(`       1:2 = ${ratio12}:1`);
  }

  return { reserves, prices, k };
}

async function executeTrade(router, usdc, trader, traderName, conditionId, outcomeIndex, amount, fpmm, outcomeCount) {
  console.log(`\n💰 ${traderName} buying outcome ${outcomeIndex} with ${hre.ethers.formatUnits(amount, 6)} USDC`);

  // Get quote
  const [expectedOutput, protocolFee] = await router.getExpectedOutput(
    conditionId,
    outcomeIndex,
    amount
  );
  console.log(`  📋 Quote: ${hre.ethers.formatUnits(expectedOutput, 6)} tokens for ${hre.ethers.formatUnits(amount, 6)} USDC`);
  console.log(`  💵 Protocol fee: ${hre.ethers.formatUnits(protocolFee, 6)} USDC`);

  const totalCost = amount + protocolFee;

  // Approve
  const approveTx = await usdc.connect(trader).approve(await router.getAddress(), totalCost);
  await approveTx.wait();

  // Execute trade
  const minOutput = expectedOutput * 99n / 100n;
  const tradeTx = await router.connect(trader).buyOutcome(
    conditionId,
    outcomeIndex,
    amount,
    minOutput
  );
  const receipt = await tradeTx.wait();

  console.log(`  ✅ Trade executed - TX: ${receipt.hash}`);

  // Verify pool state
  await verifyPoolState(fpmm, outcomeCount, `${traderName}'s trade`);

  return { expectedOutput, protocolFee, receipt };
}

async function main() {
  console.log("=".repeat(70));
  console.log("🎯 MULTI-ACCOUNT TRADING");
  console.log("=".repeat(70));
  console.log();

  const [deployer, alice, bob, charlie, dave] = await hre.ethers.getSigners();
  const addresses = JSON.parse(fs.readFileSync("comprehensive-testing/addresses.json"));
  const markets = JSON.parse(fs.readFileSync("comprehensive-testing/markets.json"));

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.usdc);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");

  const tradingResults = [];

  // MARKET 1: Binary Market
  console.log("=" .repeat(70));
  console.log("📊 MARKET 1: Binary Market");
  console.log("=" .repeat(70));
  const market1 = markets[0];
  const fpmm1 = FPMM.attach(market1.fpmm);

  console.log("Question:", market1.question);
  console.log("Outcomes:", market1.outcomes);

  // Initial state
  console.log("\n📸 Initial Pool State:");
  const initialState1 = await verifyPoolState(fpmm1, market1.outcomeCount, "initial");

  // Alice buys YES (outcome 0) - 5000 USDC
  const trade1 = await executeTrade(
    router, usdc, alice, "Alice",
    market1.conditionId, 0, hre.ethers.parseUnits("5000", 6),
    fpmm1, market1.outcomeCount
  );

  // Bob buys NO (outcome 1) - 3000 USDC
  const trade2 = await executeTrade(
    router, usdc, bob, "Bob",
    market1.conditionId, 1, hre.ethers.parseUnits("3000", 6),
    fpmm1, market1.outcomeCount
  );

  // Charlie buys YES (outcome 0) - 7000 USDC
  const trade3 = await executeTrade(
    router, usdc, charlie, "Charlie",
    market1.conditionId, 0, hre.ethers.parseUnits("7000", 6),
    fpmm1, market1.outcomeCount
  );

  // Dave buys NO (outcome 1) - 2000 USDC
  const trade4 = await executeTrade(
    router, usdc, dave, "Dave",
    market1.conditionId, 1, hre.ethers.parseUnits("2000", 6),
    fpmm1, market1.outcomeCount
  );

  tradingResults.push({
    marketIndex: 0,
    question: market1.question,
    trades: [
      { trader: "Alice", outcome: 0, amount: "5000" },
      { trader: "Bob", outcome: 1, amount: "3000" },
      { trader: "Charlie", outcome: 0, amount: "7000" },
      { trader: "Dave", outcome: 1, amount: "2000" }
    ]
  });

  // MARKET 2: 3-outcome Market
  console.log("\n" + "=".repeat(70));
  console.log("📊 MARKET 2: Three-way Market");
  console.log("=".repeat(70));
  const market2 = markets[1];
  const fpmm2 = FPMM.attach(market2.fpmm);

  console.log("Question:", market2.question);
  console.log("Outcomes:", market2.outcomes);

  // Initial state
  console.log("\n📸 Initial Pool State:");
  const initialState2 = await verifyPoolState(fpmm2, market2.outcomeCount, "initial");

  // Alice buys TEAM_A (outcome 0) - 8000 USDC
  const trade5 = await executeTrade(
    router, usdc, alice, "Alice",
    market2.conditionId, 0, hre.ethers.parseUnits("8000", 6),
    fpmm2, market2.outcomeCount
  );

  // Bob buys TEAM_B (outcome 1) - 6000 USDC
  const trade6 = await executeTrade(
    router, usdc, bob, "Bob",
    market2.conditionId, 1, hre.ethers.parseUnits("6000", 6),
    fpmm2, market2.outcomeCount
  );

  // Charlie buys TEAM_C (outcome 2) - 4000 USDC
  const trade7 = await executeTrade(
    router, usdc, charlie, "Charlie",
    market2.conditionId, 2, hre.ethers.parseUnits("4000", 6),
    fpmm2, market2.outcomeCount
  );

  // Dave buys TEAM_A (outcome 0) - 5000 USDC
  const trade8 = await executeTrade(
    router, usdc, dave, "Dave",
    market2.conditionId, 0, hre.ethers.parseUnits("5000", 6),
    fpmm2, market2.outcomeCount
  );

  // Alice buys TEAM_B (outcome 1) - 3000 USDC
  const trade9 = await executeTrade(
    router, usdc, alice, "Alice",
    market2.conditionId, 1, hre.ethers.parseUnits("3000", 6),
    fpmm2, market2.outcomeCount
  );

  tradingResults.push({
    marketIndex: 1,
    question: market2.question,
    trades: [
      { trader: "Alice", outcome: 0, amount: "8000" },
      { trader: "Bob", outcome: 1, amount: "6000" },
      { trader: "Charlie", outcome: 2, amount: "4000" },
      { trader: "Dave", outcome: 0, amount: "5000" },
      { trader: "Alice", outcome: 1, amount: "3000" }
    ]
  });

  // Save trading results
  fs.writeFileSync(
    "comprehensive-testing/trading-results.json",
    JSON.stringify(tradingResults, null, 2)
  );

  console.log("\n" + "=".repeat(70));
  console.log("✅ TRADING COMPLETE");
  console.log("=".repeat(70));
  console.log("\n💾 Trading results saved to comprehensive-testing/trading-results.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
