const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const ConditionalTokens = await hre.ethers.getContractFactory("MockConditionalTokens");
  const ct = ConditionalTokens.attach(addresses.conditionalTokens);

  console.log("Checking token balances for:", deployer.address);
  console.log("Condition ID:", marketInfo.conditionId);

  // Get position IDs for each outcome
  const outcomeCount = 2; // Binary market
  const partition = [];
  for (let i = 0; i < outcomeCount; i++) {
    partition.push(1 << i);
  }

  const collectionId = await ct.getCollectionId(
    hre.ethers.ZeroHash,
    marketInfo.conditionId,
    partition[0] | partition[1] // All outcomes
  );

  console.log("\nPosition Balances:");
  for (let i = 0; i < outcomeCount; i++) {
    const positionId = await ct.getPositionId(addresses.collateral, collectionId);
    // Actually, we need to get individual position IDs
    const singleCollectionId = await ct.getCollectionId(
      hre.ethers.ZeroHash,
      marketInfo.conditionId,
      partition[i]
    );
    const singlePositionId = await ct.getPositionId(addresses.collateral, singleCollectionId);
    const balance = await ct.balanceOf(deployer.address, singlePositionId);
    console.log(`  Outcome ${i} (${marketInfo.outcomes[i]}):`, hre.ethers.formatUnits(balance, 6));
  }

  // Check market resolution
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const market = await factory.markets(marketInfo.conditionId);
  
  console.log("\nMarket Status:");
  console.log("  Resolved:", market.resolved);
  console.log("  Winning Outcome:", market.winningOutcome.toString());
}

main().catch(console.error);

