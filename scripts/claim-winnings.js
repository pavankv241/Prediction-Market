const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const marketInfo = require("../market.json");

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  // Check USDC balance before claiming
  const balanceBefore = await usdc.balanceOf(deployer.address);
  console.log("USDC Balance Before:", hre.ethers.formatUnits(balanceBefore, 6));

  console.log("\nClaiming winnings...");
  const tx = await router.claimWinnings(marketInfo.conditionId);
  const receipt = await tx.wait();

  // Check USDC balance after claiming
  const balanceAfter = await usdc.balanceOf(deployer.address);
  console.log("\n✓ Winnings Claimed!");
  console.log("USDC Balance After:", hre.ethers.formatUnits(balanceAfter, 6));
  console.log("USDC Received:", hre.ethers.formatUnits(balanceAfter - balanceBefore, 6));
  console.log("Transaction Hash:", receipt.hash);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
