const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  const fee = await sedaModule.getResolutionFee();
  const oracleType = hre.ethers.id(marketInfo.oracleType);

  console.log("Attempting static call to get revert reason...");
  
  try {
    const result = await sedaModule.requestResolution.staticCall(
      marketInfo.conditionId,
      oracleType,
      marketInfo.oracleData,
      { value: fee }
    );
    console.log("[OK] Static call succeeded, transaction should work!");
  } catch (error) {
    console.log("\n[ERROR] Static call failed:");
    console.log("Message:", error.message);
    if (error.reason) {
      console.log("Revert reason:", error.reason);
    }
    if (error.data) {
      console.log("Error data:", error.data);
      // Try to decode if it's a custom error
      try {
        const decoded = sedaModule.interface.parseError(error.data);
        console.log("Decoded error:", decoded);
      } catch (e) {
        // Not a custom error, might be a string revert
        try {
          const reason = hre.ethers.toUtf8String(error.data.slice(138));
          console.log("Revert string:", reason);
        } catch (e2) {
          console.log("Could not decode error data");
        }
      }
    }
  }
}

main().catch(console.error);

