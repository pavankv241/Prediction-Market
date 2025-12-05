const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const marketInfo = require("../market.json");

  console.log("=".repeat(60));
  console.log("Balance Verification");
  console.log("=".repeat(60));
  console.log("Account:", deployer.address);
  console.log();

  // Check USDC balance
  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);
  const usdcBalance = await usdc.balanceOf(deployer.address);
  console.log("💵 USDC Balance:", hre.ethers.formatUnits(usdcBalance, 6));

  // Check market details
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const market = await factory.getMarket(marketInfo.conditionId);

  console.log("\n" + "=".repeat(60));
  console.log("Market Details");
  console.log("=".repeat(60));
  console.log("Question:", marketInfo.question);
  console.log("Resolved:", market.resolved);
  if (market.resolved) {
    console.log("Winning Outcome:", marketInfo.outcomes[Number(market.winningOutcome)]);
  }

  // Check FPMM
  const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
  const fpmm = FPMM.attach(market.fpmm);

  // Check LP tokens
  const lpBalance = await fpmm.balanceOf(deployer.address);
  console.log("\n🪙 LP Token Balance:", hre.ethers.formatUnits(lpBalance, 6));

  // Check reserves
  const reserves = await fpmm.getReserves();
  console.log("\n📊 Pool Reserves:");
  for (let i = 0; i < marketInfo.outcomes.length; i++) {
    console.log(`  ${marketInfo.outcomes[i]}:`, hre.ethers.formatUnits(reserves[i], 6));
  }

  // Check prices (if not resolved)
  if (!market.resolved) {
    console.log("\n💰 Current Prices:");
    for (let i = 0; i < marketInfo.outcomes.length; i++) {
      const price = await fpmm.calculatePrice(i);
      console.log(`  ${marketInfo.outcomes[i]}: ${(Number(price) / 100).toFixed(2)}%`);
    }
  }

  console.log("\n" + "=".repeat(60));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
