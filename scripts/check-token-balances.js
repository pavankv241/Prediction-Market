const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const ConditionalTokens = await hre.ethers.getContractFactory("MockConditionalTokens");
  const ct = ConditionalTokens.attach(addresses.conditionalTokens);

  console.log("Checking token balances for:", deployer.address);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log("Question:", marketInfo.question);
  console.log();

  // Helper to get position ID (matches CTHelpers.positionIdFor)
  const getPositionId = (conditionId, outcomeIndex) => {
    const collateralAddr = addresses.collateral;
    const indexSet = 1n << BigInt(outcomeIndex);
    const collectionId = hre.ethers.keccak256(
      hre.ethers.AbiCoder.defaultAbiCoder().encode(
        ["bytes32", "bytes32", "uint256"],
        [hre.ethers.ZeroHash, conditionId, indexSet]
      )
    );
    const positionId = hre.ethers.keccak256(
      hre.ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "bytes32"],
        [collateralAddr, collectionId]
      )
    );
    return BigInt(positionId);
  };

  // Get outcome count from market
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const market = await factory.getMarket(marketInfo.conditionId);
  const outcomeCount = Number(market.outcomeCount);

  console.log("Outcome Token Balances:");
  console.log("=".repeat(60));
  
  let totalTokens = 0n;
  for (let i = 0; i < outcomeCount; i++) {
    const positionId = getPositionId(marketInfo.conditionId, i);
    const balance = await ct.balanceOf(deployer.address, positionId);
    const balanceFormatted = hre.ethers.formatUnits(balance, 6);
    totalTokens += balance;
    
    console.log(`  Outcome ${i} (${marketInfo.outcomes[i]}): ${balanceFormatted} tokens`);
    console.log(`    Position ID: ${positionId.toString()}`);
  }
  
  console.log("=".repeat(60));
  console.log(`Total Outcome Tokens: ${hre.ethers.formatUnits(totalTokens, 6)}`);
  console.log();

  // Check market resolution and USDC balance
  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);
  const usdcBalance = await usdc.balanceOf(deployer.address);
  
  console.log("Market Status:");
  console.log("=".repeat(60));
  console.log("  Resolved:", market.resolved);
  console.log("  Winning Outcome:", market.winningOutcome.toString());
  console.log("  End Time:", new Date(Number(market.endTime) * 1000).toISOString());
  console.log("  Current Time:", new Date().toISOString());
  console.log();
  
  console.log("USDC Balance:");
  console.log("=".repeat(60));
  console.log(`  ${hre.ethers.formatUnits(usdcBalance, 6)} USDC`);
  console.log();
}

main().catch(console.error);

