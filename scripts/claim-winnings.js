const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  // Prefer market.json (admin market); fallback to seda-market.json if present
  let marketInfo;
  try {
    marketInfo = require("../market.json");
  } catch {
    marketInfo = require("../seda-market.json");
  }

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  console.log("Claiming winnings for market...");
  console.log("Condition ID:", marketInfo.conditionId);

  const tx = await router.claimWinnings(marketInfo.conditionId);
  const receipt = await tx.wait();

  console.log("\n[SUCCESS] Winnings Claimed!");
  console.log("Transaction Hash:", receipt.hash);
  console.log("View on Arbiscan: https://sepolia.arbiscan.io/tx/" + receipt.hash);
  console.log("\nCheck your USDC balance — profit should be there!");
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});