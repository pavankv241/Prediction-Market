const hre = require("hardhat");
const { ethers } = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const conditionId = process.env.CONDITION_ID || "0x2a6c9fcde196982775c30fbefc1e7759f21d5b4b9209361129fa7fa257e31cda";
  
  const market = await factory.markets(conditionId);
  const currentTime = Math.floor(Date.now() / 1000);
  const endTime = Number(market.endTime);
  
  console.log("Market Status:");
  console.log("  Condition ID:", conditionId);
  console.log("  End Time:", endTime, "(" + new Date(endTime * 1000).toISOString() + ")");
  console.log("  Current Time:", currentTime, "(" + new Date(currentTime * 1000).toISOString() + ")");
  console.log("  Market Ended:", endTime < currentTime);
  console.log("  Market Resolved:", market.resolved);
  console.log("  Winning Outcome:", market.winningOutcome.toString());
  
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);
  const signer = await sedaModule.sedaFastSigner();
  console.log("\nSEDA Resolution Module:");
  console.log("  SEDA FAST Signer set:", signer !== ethers.ZeroAddress);
  console.log("  SEDA FAST Signer address:", signer);
}

main().catch(console.error);
