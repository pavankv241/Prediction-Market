const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  console.log("Requesting SEDA resolution...");
  console.log("Question:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log("Oracle Type:", marketInfo.oracleType);
  console.log("Oracle Data:", marketInfo.oracleData);

  // Get estimated fee
  const fee = await sedaModule.getResolutionFee();
  console.log("\nEstimated Fee:", hre.ethers.formatEther(fee), "ETH");

  // Request resolution (anyone can call this after market ends)
  const oracleType = hre.ethers.id(marketInfo.oracleType);
  const tx = await sedaModule.requestResolution(
    marketInfo.conditionId,
    oracleType,
    marketInfo.oracleData,
    { value: fee }
  );

  const receipt = await tx.wait();

  // Parse the ResolutionRequested event
  const event = receipt.logs.find(log => {
    try {
      const parsed = sedaModule.interface.parseLog(log);
      return parsed.name === 'ResolutionRequested';
    } catch {
      return false;
    }
  });

  if (event) {
    const parsed = sedaModule.interface.parseLog(event);
    console.log("\n✓ SEDA Resolution Requested!");
    console.log("Request ID:", parsed.args.requestId);
    console.log("Transaction Hash:", receipt.hash);

    // Save request ID
    const fs = require('fs');
    marketInfo.sedaRequestId = parsed.args.requestId;
    fs.writeFileSync('seda-market.json', JSON.stringify(marketInfo, null, 2));
    console.log("\nRequest ID saved to seda-market.json");
    console.log("\nNext step: Run seda-fulfill-resolution.js after SEDA processes the request");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
