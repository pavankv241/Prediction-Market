/**
 * Generate verification data for proxy contracts on block explorer
 * 
 * This script helps you verify proxy contracts so you can see write functions
 * on the explorer. It generates the Standard JSON Input needed for verification.
 */

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("=".repeat(80));
  console.log("PROXY CONTRACT VERIFICATION HELPER");
  console.log("=".repeat(80));
  console.log();

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();

  console.log("Network:", network.name);
  console.log("Chain ID:", network.chainId.toString());
  console.log();

  // Load addresses
  let addresses;
  try {
    addresses = require("../addresses.json");
  } catch {
    try {
      addresses = require("../deployment-info.json").contracts;
    } catch {
      console.error("ERROR: Could not find addresses.json or deployment-info.json");
      process.exit(1);
    }
  }

  console.log("=".repeat(80));
  console.log("HOW TO VERIFY PROXY CONTRACTS ON ARBISCAN");
  console.log("=".repeat(80));
  console.log();

  const contracts = [
    { name: "MarketFactory", address: addresses.factory, file: "MarketFactory.sol" },
    { name: "PredictionMarketRouter", address: addresses.router, file: "PredictionMarketRouter.sol" },
    { name: "SEDAResolutionModule", address: addresses.sedaModule, file: "SEDAResolutionModule.sol" }
  ];

  for (const contract of contracts) {
    if (!contract.address) continue;

    console.log(`${contract.name}:`);
    console.log(`  Proxy Address: ${contract.address}`);
    console.log();

    // Get implementation address
    try {
      const { upgrades } = require("hardhat");
      const implAddress = await upgrades.erc1967.getImplementationAddress(contract.address);
      console.log(`  Implementation: ${implAddress}`);
      console.log();

      // Find build info
      const buildInfoDir = path.join(__dirname, "../artifacts/build-info");
      if (fs.existsSync(buildInfoDir)) {
        const files = fs.readdirSync(buildInfoDir).filter(f => f.endsWith(".json"));
        if (files.length > 0) {
          const latestFile = files[files.length - 1];
          const buildInfoPath = path.join(buildInfoDir, latestFile);
          console.log(`  Build Info: ${latestFile}`);
          console.log();
        }
      }

      console.log("  Steps to verify on Arbiscan:");
      console.log("  1. Go to:", `https://sepolia.arbiscan.io/address/${contract.address}#code`);
      console.log("  2. Click 'Verify and Publish'");
      console.log("  3. Select 'Via Standard JSON Input'");
      console.log("  4. Compiler version: 0.8.19");
      console.log("  5. License: MIT");
      console.log("  6. Use the build-info JSON from artifacts/build-info/");
      console.log("  7. Contract name: " + contract.name);
      console.log("  8. Proxy address: " + contract.address);
      console.log();
      console.log("  OR use Hardhat verify plugin:");
      console.log(`    npx hardhat verify --network arbitrumSepolia ${contract.address}`);
      console.log("    (Note: This might not work for proxies, manual verification may be needed)");
      console.log();

    } catch (error) {
      console.log(`  Error: ${error.message}`);
      console.log();
    }

    console.log("-".repeat(80));
    console.log();
  }

  console.log("=".repeat(80));
  console.log("IMPORTANT NOTES");
  console.log("=".repeat(80));
  console.log();
  console.log("1. Proxy contracts need to be verified with implementation contract source");
  console.log("2. After verification, write functions will appear on explorer");
  console.log("3. You can also use scripts to upgrade (easier than manual verification)");
  console.log("4. Run: npx hardhat run scripts/upgrade-contracts.js --network arbitrumSepolia");
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

