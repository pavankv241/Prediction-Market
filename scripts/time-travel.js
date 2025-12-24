const hre = require("hardhat");

async function main() {
  // Fast forward 2 hours (more than enough for your market)
  const timeToSkip = 2 * 60 * 60; // 2 hours in seconds

  console.log(`Fast forwarding time by ${timeToSkip} seconds (2 hours)...`);

  await hre.network.provider.send("evm_increaseTime", [timeToSkip]);
  await hre.network.provider.send("evm_mine");

  console.log("✓ Time traveled successfully!");

  // Verify new timestamp
  const block = await hre.ethers.provider.getBlock("latest");
  console.log("New timestamp:", new Date(block.timestamp * 1000).toLocaleString());
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});