const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("=".repeat(70));
  console.log("⏰ TIME TRAVEL");
  console.log("=".repeat(70));
  console.log();

  const markets = JSON.parse(fs.readFileSync("comprehensive-testing/markets.json"));

  // Get the latest end time
  const latestEndTime = Math.max(...markets.map(m => m.endTime));
  const currentTime = Math.floor(Date.now() / 1000);
  const timeToSkip = latestEndTime - currentTime + 86400; // 1 day after end

  console.log("⏱️  Current timestamp:", currentTime);
  console.log("⏱️  Latest market end:", latestEndTime);
  console.log("⏱️  Skipping forward:", timeToSkip, "seconds (~", Math.floor(timeToSkip / 86400), "days)");

  await hre.network.provider.send("evm_increaseTime", [timeToSkip]);
  await hre.network.provider.send("evm_mine");

  const block = await hre.ethers.provider.getBlock("latest");
  console.log("✅ New timestamp:", Number(block.timestamp));
  console.log("✅ New date:", new Date(Number(block.timestamp) * 1000).toISOString());

  console.log("\n" + "=".repeat(70));
  console.log("✅ TIME TRAVEL COMPLETE");
  console.log("=".repeat(70));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
