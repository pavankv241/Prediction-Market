const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  // For admin resolution, use the latest locally created market
  const marketInfo = require("../market.json");

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Resolve with YES (outcome 0) as the winner
  const winningOutcome = 0;

  console.log("Resolving market...");
  console.log("Question:", marketInfo.question);
  console.log("Winning Outcome:", marketInfo.outcomes[winningOutcome]);

  const tx = await factory.resolveMarket(marketInfo.conditionId, winningOutcome);
  const receipt = await tx.wait();

  console.log("\n[SUCCESS] Market Resolved!");
  console.log("Transaction Hash:", receipt.hash);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
