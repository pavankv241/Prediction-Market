const hre = require("hardhat");
const fs = require("fs");

async function claimWinnings(router, usdc, user, userName, conditionId, marketQuestion) {
  console.log(`\n🎁 ${userName} claiming winnings for: ${marketQuestion}`);

  const balanceBefore = await usdc.balanceOf(user.address);

  try {
    const claimTx = await router.connect(user).claimWinnings(conditionId);
    const receipt = await claimTx.wait();

    const balanceAfter = await usdc.balanceOf(user.address);
    const claimed = balanceAfter - balanceBefore;

    console.log(`  ✅ Claimed - TX: ${receipt.hash}`);
    console.log(`  💵 Amount received: ${hre.ethers.formatUnits(claimed, 6)} USDC`);
    console.log(`  💰 New balance: ${hre.ethers.formatUnits(balanceAfter, 6)} USDC`);

    return { claimed, balanceAfter };
  } catch (error) {
    console.log(`  ⚠️  No winnings to claim (likely held losing tokens)`);
    return { claimed: 0n, balanceAfter: balanceBefore };
  }
}

async function main() {
  console.log("=".repeat(70));
  console.log("🏆 RESOLVE MARKETS AND CLAIM WINNINGS");
  console.log("=".repeat(70));
  console.log();

  const [deployer, alice, bob, charlie, dave] = await hre.ethers.getSigners();
  const addresses = JSON.parse(fs.readFileSync("comprehensive-testing/addresses.json"));
  const markets = JSON.parse(fs.readFileSync("comprehensive-testing/markets.json"));

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.usdc);

  const results = [];

  // RESOLVE MARKET 1 - YES wins (outcome 0)
  console.log("=" .repeat(70));
  console.log("📊 MARKET 1:", markets[0].question);
  console.log("=".repeat(70));
  const market1WinningOutcome = 0; // YES wins
  console.log(`🏆 Resolving with winner: ${markets[0].outcomes[market1WinningOutcome]}`);

  const resolveTx1 = await factory.resolveMarket(markets[0].conditionId, market1WinningOutcome);
  await resolveTx1.wait();
  console.log("✅ Market resolved");

  // Claim for all users
  const market1Claims = {};
  for (const [name, user] of [["Alice", alice], ["Bob", bob], ["Charlie", charlie], ["Dave", dave]]) {
    const result = await claimWinnings(router, usdc, user, name, markets[0].conditionId, markets[0].question);
    market1Claims[name] = result;
  }

  results.push({
    marketIndex: 0,
    question: markets[0].question,
    winningOutcome: market1WinningOutcome,
    winningOutcomeName: markets[0].outcomes[market1WinningOutcome],
    claims: market1Claims
  });

  // RESOLVE MARKET 2 - TEAM_A wins (outcome 0)
  console.log("\n" + "=".repeat(70));
  console.log("📊 MARKET 2:", markets[1].question);
  console.log("=".repeat(70));
  const market2WinningOutcome = 0; // TEAM_A wins
  console.log(`🏆 Resolving with winner: ${markets[1].outcomes[market2WinningOutcome]}`);

  const resolveTx2 = await factory.resolveMarket(markets[1].conditionId, market2WinningOutcome);
  await resolveTx2.wait();
  console.log("✅ Market resolved");

  // Claim for all users
  const market2Claims = {};
  for (const [name, user] of [["Alice", alice], ["Bob", bob], ["Charlie", charlie], ["Dave", dave]]) {
    const result = await claimWinnings(router, usdc, user, name, markets[1].conditionId, markets[1].question);
    market2Claims[name] = result;
  }

  results.push({
    marketIndex: 1,
    question: markets[1].question,
    winningOutcome: market2WinningOutcome,
    winningOutcomeName: markets[1].outcomes[market2WinningOutcome],
    claims: market2Claims
  });

  // Save results
  fs.writeFileSync(
    "comprehensive-testing/resolution-results.json",
    JSON.stringify(results, null, 2)
  );

  console.log("\n" + "=".repeat(70));
  console.log("✅ RESOLUTION AND CLAIMS COMPLETE");
  console.log("=".repeat(70));
  console.log("\n💾 Results saved to comprehensive-testing/resolution-results.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
