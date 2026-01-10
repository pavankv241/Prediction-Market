/**
 * Upgrade SEDAResolutionModule Only
 * 
 * This script upgrades only the SEDAResolutionModule to the latest implementation.
 * Use this when you've made changes to SEDAResolutionModule and want to upgrade.
 * 
 * Usage:
 *   npx hardhat run scripts/upgrade-seda-module.js --network skaleBaseSepolia
 */

const hre = require("hardhat");
const fs = require("fs");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("UPGRADING SEDAResolutionModule");
  console.log("=".repeat(80));
  console.log();

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  const balance = await hre.ethers.provider.getBalance(deployer.address);

  console.log("Network:", network.name);
  console.log("Chain ID:", network.chainId.toString());
  console.log("Deployer:", deployer.address);
  console.log("Balance:", hre.ethers.formatEther(balance), "ETH");
  console.log();

  if (balance === 0n) {
    console.error("ERROR: Account has 0 balance");
    process.exit(1);
  }

  // Load existing addresses
  let addresses;
  try {
    addresses = require("../addresses.json");
    console.log("[OK] Loaded existing addresses from addresses.json");
  } catch {
    console.error("ERROR: addresses.json not found. Deploy new contracts first using deploy-new.js");
    process.exit(1);
  }

  if (!addresses.sedaModule) {
    console.error("ERROR: sedaModule address not found in addresses.json");
    process.exit(1);
  }

  try {
    // Check current implementation
    console.log("Checking current implementation...");
    const oldImplementation = await upgrades.erc1967.getImplementationAddress(addresses.sedaModule);
    console.log("  Current Implementation:", oldImplementation);
    console.log();

    // Get current implementation bytecode size
    const oldCode = await hre.ethers.provider.getCode(oldImplementation);
    console.log("  Old Implementation Code Size:", oldCode.length / 2 - 1, "bytes");
    console.log();

    // Upgrade SEDAResolutionModule
    console.log("Upgrading SEDAResolutionModule...");
    const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
    
    // Get new implementation bytecode size (from source)
    console.log("  New Implementation Code Size:", SEDAModule.bytecode.length / 2 - 1, "bytes");
    console.log();

    const sedaModule = await upgrades.upgradeProxy(addresses.sedaModule, SEDAModule, {
      timeout: 0
    });
    await sedaModule.waitForDeployment();
    
    console.log("[OK] SEDA Resolution Module upgraded");
    console.log("  Proxy Address (unchanged):", addresses.sedaModule);
    
    // Get new implementation address
    const newImplementation = await upgrades.erc1967.getImplementationAddress(addresses.sedaModule);
    console.log("  New Implementation:", newImplementation);
    console.log();

    // Verify the new implementation has the function
    console.log("Verifying upgrade...");
    try {
      const currentSigner = await sedaModule.sedaFastSigner();
      console.log("  [OK] Can read sedaFastSigner:", currentSigner === ethers.ZeroAddress ? "(not set)" : currentSigner);
    } catch (error) {
      console.log("  [WARN] Cannot read sedaFastSigner yet (may need to be set):", error.message);
    }

    // Try to call setSedaFastSigner to verify it exists
    try {
      // Just estimate gas - don't actually call it
      await sedaModule.setSedaFastSigner.estimateGas("0x0000000000000000000000000000000000000001");
      console.log("  [OK] Function setSedaFastSigner exists and is callable");
    } catch (error) {
      console.log("  [WARN] Function setSedaFastSigner may have issues:", error.message);
    }
    console.log();

    // Summary
    console.log("=".repeat(80));
    console.log("UPGRADE SUCCESSFUL!");
    console.log("=".repeat(80));
    console.log();
    console.log("Proxy Address (unchanged):", addresses.sedaModule);
    console.log("Old Implementation:", oldImplementation);
    console.log("New Implementation:", newImplementation);
    console.log();
    console.log("You can now set the SEDA FAST signer address:");
    console.log(`  SEDA_FAST_SIGNER_ADDRESS=0x593cebb17c116d48d69b108711f2d8c419ed8758 \\`);
    console.log(`  npx hardhat run scripts/set-seda-fast-signer.js --network skaleBaseSepolia`);
    console.log();

  } catch (error) {
    console.error("\nUPGRADE FAILED:");
    console.error(error.message);
    if (error.receipt) {
      console.error("Gas used:", error.receipt.gasUsed.toString());
    }
    if (error.reason) {
      console.error("Reason:", error.reason);
    }
    console.error("\nFull error:", error);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
