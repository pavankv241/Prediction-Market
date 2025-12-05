const hre = require("hardhat");
const fs = require("fs");

async function removeLiquidity(fpmm, user, userName, marketQuestion) {
  console.log(`\n💧 ${userName} removing liquidity from: ${marketQuestion}`);

  const lpBalance = await fpmm.balanceOf(user.address);
  if (lpBalance === 0n) {
    console.log(`  ⚠️  ${userName} has no LP tokens`);
    return;
  }

  console.log(`  📊 LP Token Balance: ${hre.ethers.formatUnits(lpBalance, 6)}`);

  const balanceBefore = await fpmm.balanceOf(user.address);

  // Remove all liquidity
  const removeTx = await fpmm.connect(user).removeLiquidity(lpBalance, [0, 0, 0]);
  const receipt = await removeTx.wait();

  const balanceAfter = await fpmm.balanceOf(user.address);

  console.log(`  ✅ Liquidity removed - TX: ${receipt.hash}`);
  console.log(`  📊 LP tokens burned: ${hre.ethers.formatUnits(balanceBefore - balanceAfter, 6)}`);
  console.log(`  📊 Remaining LP tokens: ${hre.ethers.formatUnits(balanceAfter, 6)}`);
}

async function main() {
  console.log("=".repeat(70));
  console.log("💧 LIQUIDITY REMOVAL");
  console.log("=".repeat(70));
  console.log();

  const [deployer, alice, bob, charlie, dave] = await hre.ethers.getSigners();
  const addresses = JSON.parse(fs.readFileSync("comprehensive-testing/addresses.json"));
  const markets = JSON.parse(fs.readFileSync("comprehensive-testing/markets.json"));

  const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");

  console.log("⏰ Note: Markets must be resolved before LPs can withdraw after end time");
  console.log();

  // Market 1
  console.log("📊 Market 1:", markets[0].question);
  const fpmm1 = FPMM.attach(markets[0].fpmm);

  // Only deployer provided initial liquidity
  await removeLiquidity(fpmm1, deployer, "Deployer", markets[0].question);

  // Market 2
  console.log("\n" + "=".repeat(70));
  console.log("📊 Market 2:", markets[1].question);
  const fpmm2 = FPMM.attach(markets[1].fpmm);

  // Only deployer provided initial liquidity
  await removeLiquidity(fpmm2, deployer, "Deployer", markets[1].question);

  console.log("\n" + "=".repeat(70));
  console.log("✅ LIQUIDITY REMOVAL COMPLETE");
  console.log("=".repeat(70));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
