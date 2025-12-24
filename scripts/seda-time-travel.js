const hre = require("hardhat");

async function main() {
  // Skip 2 hours — more than enough for any market endTime
  const timeToSkip = 2 * 60 * 60; // 7200 seconds

  console.log(`Fast forwarding time by ${timeToSkip} seconds (2 hours)...`);

  await hre.network.provider.send("evm_increaseTime", [timeToSkip]);
  await hre.network.provider.send("evm_mine");

  console.log("✓ Time traveled successfully!");

  const block = await hre.ethers.provider.getBlock("latest");
  console.log("New timestamp:", new Date(block.timestamp * 1000).toLocaleString());
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});