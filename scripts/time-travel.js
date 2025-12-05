const hre = require("hardhat");

async function main() {
  // Fast forward 1 year + 1 day
  const timeToSkip = 365 * 24 * 60 * 60 + 86400; // 1 year + 1 day in seconds

  console.log("Fast forwarding time by", timeToSkip, "seconds (~1 year + 1 day)...");

  await hre.network.provider.send("evm_increaseTime", [timeToSkip]);
  await hre.network.provider.send("evm_mine");

  console.log("✓ Time traveled successfully!");

  // Get current block timestamp to verify
  const block = await hre.ethers.provider.getBlock("latest");
  console.log("Current timestamp:", new Date(Number(block.timestamp) * 1000).toISOString());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
