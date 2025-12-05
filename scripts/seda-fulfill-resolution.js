const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  console.log("Fulfilling SEDA resolution...");
  console.log("Question:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log("Request ID:", marketInfo.sedaRequestId);

  // Fulfill resolution (pulls verified result from SEDA Prover)
  const tx = await sedaModule.fulfillResolution(marketInfo.conditionId);
  const receipt = await tx.wait();

  // Parse the ResolutionFulfilled event
  const event = receipt.logs.find(log => {
    try {
      const parsed = sedaModule.interface.parseLog(log);
      return parsed.name === 'ResolutionFulfilled';
    } catch {
      return false;
    }
  });

  if (event) {
    const parsed = sedaModule.interface.parseLog(event);
    console.log("\n✓ Market Resolved via SEDA!");
    console.log("Winning Outcome:", parsed.args.outcome.toString());
    console.log("Winner:", marketInfo.outcomes[Number(parsed.args.outcome)]);
    console.log("Transaction Hash:", receipt.hash);

    // Verify resolution
    const market = await factory.getMarket(marketInfo.conditionId);
    console.log("\nVerification:");
    console.log("Market Resolved:", market.resolved);
    console.log("Winning Outcome:", market.winningOutcome.toString());
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
