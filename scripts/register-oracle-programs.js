const hre = require("hardhat");
const fs = require("fs");
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') }); // Load .env from root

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

  // Real Oracle Program IDs from SEDA deployment (updated after rebuild)
  // These are the new program IDs with fixed _start() entrypoint and tally phase
  const HOCKEY_PROGRAM_ID = process.env.SEDA_FAST_PROGRAM_ID_HOCKEY || "0x9fe4badfd5d612d613928401c6f7203952fd921f9bd91046fd8c59b42a9e74c9";
  const FOOTBALL_PROGRAM_ID = process.env.SEDA_FAST_PROGRAM_ID_FOOTBALL || "0xf8ebab9f9a825378500004f2d0c00a6e16a5e4f4656d99caf1ece7b7c90ba560";
  const CRICKET_PROGRAM_ID = ""; // TODO: Update after deploying cricket oracle to SEDA network

  console.log("\n============================================================");
  console.log("Registering Oracle Programs on SEDAResolutionModule");
  console.log("============================================================\n");

  // Register Hockey Oracle
  const hockeyOracleType = hre.ethers.id("hockey");
  console.log("Registering Hockey Oracle...");
  console.log("  Oracle Type:", hockeyOracleType);
  console.log("  Program ID:", HOCKEY_PROGRAM_ID);
  
  // Ensure program ID has 0x prefix and is proper bytes32 format
  let hockeyProgramId = HOCKEY_PROGRAM_ID;
  if (!hockeyProgramId.startsWith('0x')) {
    hockeyProgramId = '0x' + hockeyProgramId;
  }
  if (hockeyProgramId.length !== 66) {
    console.error("  [ERROR] Invalid Program ID format (should be 64 hex chars + 0x prefix = 66 chars)");
    process.exit(1);
  }

  try {
    const hockeyTx = await sedaModule.registerDataProgram(hockeyOracleType, hockeyProgramId);
    await hockeyTx.wait();
    console.log("  [OK] Hockey Oracle Program registered\n");
  } catch (error) {
    if (error.message.includes("already registered") || error.message.includes("DataProgramRegistered") || error.reason?.includes("already")) {
      console.log("  [WARN] Hockey Oracle already registered (skipping)\n");
    } else {
      console.error("  [ERROR] Failed to register:", error.message);
      throw error;
    }
  }

  // Register Football Oracle
  const footballOracleType = hre.ethers.id("football");
  console.log("Registering Football Oracle...");
  console.log("  Oracle Type:", footballOracleType);
  console.log("  Program ID:", FOOTBALL_PROGRAM_ID);
  
  // Ensure program ID has 0x prefix and is proper bytes32 format
  let footballProgramId = FOOTBALL_PROGRAM_ID;
  if (!footballProgramId.startsWith('0x')) {
    footballProgramId = '0x' + footballProgramId;
  }
  if (footballProgramId.length !== 66) {
    console.error("  [ERROR] Invalid Program ID format (should be 64 hex chars + 0x prefix = 66 chars)");
    process.exit(1);
  }

  try {
    const footballTx = await sedaModule.registerDataProgram(footballOracleType, footballProgramId);
    await footballTx.wait();
    console.log("  [OK] Football Oracle Program registered\n");
  } catch (error) {
    if (error.message.includes("already registered") || error.message.includes("DataProgramRegistered") || error.reason?.includes("already")) {
      console.log("  [WARN] Football Oracle already registered (skipping)\n");
    } else {
      console.error("  [ERROR] Failed to register:", error.message);
      throw error;
    }
  }

  // Register Cricket Oracle
  if (CRICKET_PROGRAM_ID) {
    const cricketOracleType = hre.ethers.id("cricket");
    console.log("Registering Cricket Oracle...");
    console.log("  Oracle Type:", cricketOracleType);
    console.log("  Program ID:", CRICKET_PROGRAM_ID);

    try {
      const cricketTx = await sedaModule.registerDataProgram(cricketOracleType, CRICKET_PROGRAM_ID);
      await cricketTx.wait();
      console.log("  [OK] Cricket Oracle Program registered\n");
    } catch (error) {
      if (error.message.includes("already registered") || error.message.includes("DataProgramRegistered")) {
        console.log("  [WARN] Cricket Oracle already registered (skipping)\n");
      } else {
        throw error;
      }
    }
  } else {
    console.log("  [SKIP] Cricket Oracle Program ID not set (deploy cricket oracle first)\n");
  }

  // Verify registrations
  console.log("Verifying registrations...");
  const hockeyRegistered = await sedaModule.dataRequestPrograms(hockeyOracleType);
  const footballRegistered = await sedaModule.dataRequestPrograms(footballOracleType);

  console.log("  Hockey Program ID:", hockeyRegistered);
  console.log("  Football Program ID:", footballRegistered);

  if (CRICKET_PROGRAM_ID) {
    const cricketOracleType = hre.ethers.id("cricket");
    const cricketRegistered = await sedaModule.dataRequestPrograms(cricketOracleType);
    console.log("  Cricket Program ID:", cricketRegistered);
    
    if (hockeyRegistered === HOCKEY_PROGRAM_ID && 
        footballRegistered === FOOTBALL_PROGRAM_ID && 
        cricketRegistered === CRICKET_PROGRAM_ID) {
      console.log("\n[SUCCESS] All Oracle Programs successfully registered!");
    } else {
      console.log("\n[WARN] Registration verification failed - please check manually");
    }
  } else {
    if (hockeyRegistered === HOCKEY_PROGRAM_ID && footballRegistered === FOOTBALL_PROGRAM_ID) {
      console.log("\n[SUCCESS] Hockey and Football Oracle Programs successfully registered!");
      console.log("[INFO] Cricket Oracle not yet deployed - deploy it and update CRICKET_PROGRAM_ID");
    } else {
      console.log("\n[WARN] Registration verification failed - please check manually");
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

