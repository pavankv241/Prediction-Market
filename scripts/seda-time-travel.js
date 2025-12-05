const hre = require("hardhat");

async function main() {
  const marketInfo = require("../seda-market.json");

  // Calculate how much time to travel based on market's end time
  const currentBlock = await hre.ethers.provider.getBlock('latest');
  const currentTime = currentBlock.timestamp;

  // Get market details to find actual end time
  const addresses = require("../addresses.json");
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const market = await factory.getMarket(marketInfo.conditionId);

  const endTime = Number(market.endTime);
  const timeToTravel = endTime - currentTime + 60; // 1 minute past end time

  console.log("Market End Time:", new Date(endTime * 1000).toISOString());
  console.log("Current Time:", new Date(currentTime * 1000).toISOString());
  console.log("Time to travel:", timeToTravel, "seconds (~" + Math.floor(timeToTravel / 86400) + " days)");

  await hre.network.provider.send("evm_increaseTime", [timeToTravel]);
  await hre.network.provider.send("evm_mine");

  const newBlock = await hre.ethers.provider.getBlock('latest');
  console.log("\n✓ Time traveled successfully!");
  console.log("New timestamp:", new Date(newBlock.timestamp * 1000).toISOString());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
