/**
 * Manual Proxy Upgrade Script
 *
 * This script shows how to manually upgrade a proxy contract to a new implementation.
 *
 * IMPORTANT: Only the OWNER of each contract can upgrade it.
 *
 * UUPS Upgrade Pattern:
 * 1. Deploy new implementation contract
 * 2. Call upgradeTo(newImplementation) on the PROXY contract (not implementation)
 * 3. The proxy will delegate to _authorizeUpgrade() which checks onlyOwner
 *
 * Usage:
 *   npx hardhat run scripts/upgrade-proxy-manual.js --network arbitrumSepolia
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("MANUAL PROXY UPGRADE GUIDE");
  console.log("=".repeat(80));
  console.log();

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();

  console.log("Network:", network.name);
  console.log("Chain ID:", network.chainId.toString());
  console.log("Deployer:", deployer.address);
  console.log();

  // Load existing addresses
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
  console.log("UPGRADE AUTHORIZATION");
  console.log("=".repeat(80));
  console.log();
  console.log("Who can upgrade?");
  console.log("  • Only the OWNER of each contract can upgrade it");
  console.log("  • Owner is set during initialization");
  console.log();

  // Check ownership
  const contracts = [
    { name: "MarketFactory", address: addresses.factory },
    { name: "PredictionMarketRouter", address: addresses.router },
    { name: "SEDAResolutionModule", address: addresses.sedaModule }
  ];

  console.log("Current Ownership:");
  for (const contract of contracts) {
    if (contract.address) {
      try {
        const Contract = await hre.ethers.getContractFactory(contract.name);
        const instance = Contract.attach(contract.address);
        const owner = await instance.owner();
        const isDeployerOwner = owner.toLowerCase() === deployer.address.toLowerCase();
        console.log(`  ${contract.name}:`);
        console.log(`    Owner: ${owner}`);
        console.log(`    Can upgrade: ${isDeployerOwner ? "YES" : "NO"}`);
        console.log();
      } catch (error) {
        console.log(`  ${contract.name}: Error checking ownership - ${error.message}`);
        console.log();
      }
    }
  }

  console.log("=".repeat(80));
  console.log("HOW TO UPGRADE");
  console.log("=".repeat(80));
  console.log();
  console.log("Method 1: Using Hardhat Upgrades Plugin (Recommended)");
  console.log("  This is what upgrade-contracts.js uses - it's safer and validates storage.");
  console.log();
  console.log("Method 2: Manual upgradeTo() call");
  console.log("  Step 1: Deploy new implementation");
  console.log("  Step 2: Call upgradeTo(newImpl) on the PROXY address");
  console.log();

  // Example: Show how to upgrade MarketFactory manually
  if (addresses.factory) {
    console.log("=".repeat(80));
    console.log("EXAMPLE: Upgrading MarketFactory");
    console.log("=".repeat(80));
    console.log();
    
    try {
      const Factory = await hre.ethers.getContractFactory("MarketFactory");
      const factory = Factory.attach(addresses.factory);
      const owner = await factory.owner();
      const currentImpl = await upgrades.erc1967.getImplementationAddress(addresses.factory);
      
      console.log("Current State:");
      console.log(`  Proxy Address: ${addresses.factory}`);
      console.log(`  Current Implementation: ${currentImpl}`);
      console.log(`  Owner: ${owner}`);
      console.log();

      // Check if deployer is owner
      if (owner.toLowerCase() === deployer.address.toLowerCase()) {
        console.log("You are the owner - you can upgrade!");
        console.log();
        console.log("To upgrade manually:");
        console.log("  1. Deploy new implementation:");
        console.log("     const NewFactory = await ethers.getContractFactory('MarketFactory');");
        console.log("     const newImpl = await NewFactory.deploy();");
        console.log("     await newImpl.waitForDeployment();");
        console.log("     const newImplAddress = await newImpl.getAddress();");
        console.log();
        console.log("  2. Call upgradeTo on the PROXY:");
        console.log("     const factory = Factory.attach('" + addresses.factory + "');");
        console.log("     await factory.upgradeTo(newImplAddress);");
        console.log();
        console.log("  OR use Hardhat upgrades (safer):");
        console.log("     await upgrades.upgradeProxy('" + addresses.factory + "', Factory);");
        console.log();
      } else {
        console.log("You are NOT the owner - you cannot upgrade");
        console.log(`  Current owner: ${owner}`);
        console.log(`  Your address: ${deployer.address}`);
        console.log();
      }
    } catch (error) {
      console.log(`Error: ${error.message}`);
      console.log();
    }
  }

  console.log("=".repeat(80));
  console.log("UPGRADE CHECKLIST");
  console.log("=".repeat(80));
  console.log();
  console.log("Before upgrading:");
  console.log("  [ ] Verify you are the owner of the contract");
  console.log("  [ ] Test new implementation on testnet/localhost");
  console.log("  [ ] Verify storage layout compatibility (Hardhat upgrades does this)");
  console.log("  [ ] Have enough gas for the upgrade transaction");
  console.log();
  console.log("During upgrade:");
  console.log("  [ ] Deploy new implementation contract");
  console.log("  [ ] Call upgradeTo(newImpl) on PROXY address (not implementation)");
  console.log("  [ ] Wait for transaction confirmation");
  console.log();
  console.log("After upgrade:");
  console.log("  [ ] Verify new implementation address");
  console.log("  [ ] Test contract functionality");
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

