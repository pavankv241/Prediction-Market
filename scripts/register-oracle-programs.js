const hre = require("hardhat");
const fs = require("fs");

async function main() {
  const [deployer] = await hre.ethers.getSigners();

  // Try to load addresses from addresses.json, fallback to deployment-info.json
  let addresses;
  try {
    addresses = require("../addresses.json");
  } catch {
    const deploymentInfo = require("../deployment-info.json");
    addresses = {
      sedaModule: deploymentInfo.contracts.sedaModule,
      sedaCore: deploymentInfo.contracts.sedaCore
    };

    // Create addresses.json for future use
    const allAddresses = {
      conditionalTokens: deploymentInfo.contracts.conditionalTokens,
      collateral: deploymentInfo.contracts.usdc,
      fpmmImplementation: deploymentInfo.contracts.fpmmImplementation,
      factory: deploymentInfo.contracts.factory,
      router: deploymentInfo.contracts.router,
      sedaCore: deploymentInfo.contracts.sedaCore,
      sedaModule: deploymentInfo.contracts.sedaModule
    };
    fs.writeFileSync("addresses.json", JSON.stringify(allAddresses, null, 2));
    console.log("Created addresses.json from deployment-info.json\n");
  }

  if (!addresses.sedaModule) {
    console.error("ERROR: SEDAResolutionModule not found in addresses.json or deployment-info.json");
    console.error("\nPlease deploy the SEDA contracts first:");
    console.error("   npx hardhat run scripts/deploy.js --network hyperliquid");
    console.error("\nOr if you have the SEDA Prover address on Hyperliquid, deploy SEDAResolutionModule manually.");
    process.exit(1);
  }

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  // Real Oracle Program IDs from SEDA deployment
  const HOCKEY_PROGRAM_ID = "0x1f8c17a68f853e8817b2cb76b5f31639f46f1032ab506b522c9845c7e4fd55ec";
  const FOOTBALL_PROGRAM_ID = "0x4307ec7d8c569669608762da0f7d34ed1f4672295f42e23b11108b95bfa17d38";

  console.log("\n============================================================");
  console.log("Registering Oracle Programs on SEDAResolutionModule");
  console.log("============================================================\n");

  // Register Hockey Oracle
  const hockeyOracleType = hre.ethers.id("hockey");
  console.log("Registering Hockey Oracle...");
  console.log("  Oracle Type:", hockeyOracleType);
  console.log("  Program ID:", HOCKEY_PROGRAM_ID);

  try {
    const hockeyTx = await sedaModule.registerDataProgram(hockeyOracleType, HOCKEY_PROGRAM_ID);
    await hockeyTx.wait();
    console.log("  [OK] Hockey Oracle Program registered\n");
  } catch (error) {
    if (error.message.includes("already registered") || error.message.includes("DataProgramRegistered")) {
      console.log("  [WARN] Hockey Oracle already registered (skipping)\n");
    } else {
      throw error;
    }
  }

  // Register Football Oracle
  const footballOracleType = hre.ethers.id("football");
  console.log("Registering Football Oracle...");
  console.log("  Oracle Type:", footballOracleType);
  console.log("  Program ID:", FOOTBALL_PROGRAM_ID);

  try {
    const footballTx = await sedaModule.registerDataProgram(footballOracleType, FOOTBALL_PROGRAM_ID);
    await footballTx.wait();
    console.log("  [OK] Football Oracle Program registered\n");
  } catch (error) {
    if (error.message.includes("already registered") || error.message.includes("DataProgramRegistered")) {
      console.log("  [WARN] Football Oracle already registered (skipping)\n");
    } else {
      throw error;
    }
  }

  // Verify registrations
  console.log("Verifying registrations...");
  const hockeyRegistered = await sedaModule.dataRequestPrograms(hockeyOracleType);
  const footballRegistered = await sedaModule.dataRequestPrograms(footballOracleType);

  console.log("  Hockey Program ID:", hockeyRegistered);
  console.log("  Football Program ID:", footballRegistered);

  if (hockeyRegistered === HOCKEY_PROGRAM_ID && footballRegistered === FOOTBALL_PROGRAM_ID) {
    console.log("\n[SUCCESS] All Oracle Programs successfully registered!");
  } else {
    console.log("\n[WARN] Registration verification failed - please check manually");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

