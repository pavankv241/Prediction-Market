/**
 * Direct Contract Call Upgrade
 * 
 * Shows how to call upgradeTo() directly on the proxy contract.
 * You can use this same approach in any interface (block explorer, web3, etc.)
 * 
 * The key: Use the IMPLEMENTATION contract's ABI, but call it on the PROXY address
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("DIRECT CONTRACT CALL UPGRADE");
  console.log("=".repeat(80));
  console.log();

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();

  console.log("Network:", network.name);
  console.log("Deployer:", deployer.address);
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

  if (!addresses.factory) {
    console.error("ERROR: Factory address not found");
    process.exit(1);
  }

  console.log("Proxy Address:", addresses.factory);
  console.log();

  // Method 1: Using Hardhat upgrades plugin (easiest)
  console.log("=".repeat(80));
  console.log("METHOD 1: Using Hardhat Upgrades Plugin (Recommended)");
  console.log("=".repeat(80));
  console.log();
  console.log("This is the safest way - it validates storage layout:");
  console.log();
  console.log("const Factory = await ethers.getContractFactory('MarketFactory');");
  console.log("await upgrades.upgradeProxy(proxyAddress, Factory);");
  console.log();

  // Method 2: Direct contract call (what you'd do on block explorer)
  console.log("=".repeat(80));
  console.log("METHOD 2: Direct Contract Call (Block Explorer Compatible)");
  console.log("=".repeat(80));
  console.log();
  console.log("To call upgradeTo() directly on the proxy:");
  console.log();
  console.log("1. Deploy new implementation first:");
  console.log("   const Factory = await ethers.getContractFactory('MarketFactory');");
  console.log("   const newImpl = await Factory.deploy();");
  console.log("   await newImpl.waitForDeployment();");
  console.log("   const newImplAddress = await newImpl.getAddress();");
  console.log();
  console.log("2. Call upgradeTo on PROXY using implementation ABI:");
  console.log("   const factory = Factory.attach(proxyAddress);");
  console.log("   await factory.upgradeTo(newImplAddress);");
  console.log();
  console.log("IMPORTANT: Use the implementation contract's ABI, but call on proxy address!");
  console.log();

  // Show actual example
  console.log("=".repeat(80));
  console.log("ACTUAL EXAMPLE");
  console.log("=".repeat(80));
  console.log();

  try {
    // Get current implementation
    const currentImpl = await upgrades.erc1967.getImplementationAddress(addresses.factory);
    console.log("Current Implementation:", currentImpl);
    console.log();

    // Check if we're owner
    const Factory = await hre.ethers.getContractFactory("MarketFactory");
    const factory = Factory.attach(addresses.factory);
    const owner = await factory.owner();
    
    console.log("Owner:", owner);
    console.log("You are owner:", owner.toLowerCase() === deployer.address.toLowerCase());
    console.log();

    if (owner.toLowerCase() === deployer.address.toLowerCase()) {
      console.log("You can upgrade! Here's how to do it directly:");
      console.log();
      console.log("// Step 1: Deploy new implementation");
      console.log("const Factory = await ethers.getContractFactory('MarketFactory');");
      console.log("const newImpl = await Factory.deploy();");
      console.log("await newImpl.waitForDeployment();");
      console.log("const newImplAddress = await newImpl.getAddress();");
      console.log();
      console.log("// Step 2: Call upgradeTo on proxy (using implementation ABI)");
      console.log(`const factory = Factory.attach('${addresses.factory}');`);
      console.log("await factory.upgradeTo(newImplAddress);");
      console.log();
      console.log("This same approach works on block explorers:");
      console.log("1. Connect your wallet (must be owner)");
      console.log("2. Use MarketFactory ABI (implementation contract)");
      console.log(`3. Call upgradeTo() on proxy address: ${addresses.factory}`);
      console.log("4. Pass new implementation address as parameter");
      console.log();
    } else {
      console.log("You are not the owner, so you cannot upgrade.");
      console.log();
    }

  } catch (error) {
    console.log("Error:", error.message);
    console.log();
  }

  console.log("=".repeat(80));
  console.log("BLOCK EXPLORER INSTRUCTIONS");
  console.log("=".repeat(80));
  console.log();
  console.log("To upgrade via block explorer (e.g., Arbiscan):");
  console.log();
  console.log("1. Go to the PROXY address:", addresses.factory);
  console.log("2. Click 'Contract' tab");
  console.log("3. Click 'Write Contract'");
  console.log("4. Connect wallet (must be owner)");
  console.log("5. Find 'upgradeTo' function");
  console.log("6. Enter new implementation address");
  console.log("7. Click 'Write'");
  console.log();
  console.log("Note: If you don't see upgradeTo(), you need to:");
  console.log("  - Use the implementation contract's ABI (MarketFactory.sol)");
  console.log("  - But call it on the proxy address");
  console.log("  - The proxy delegates the call to implementation");
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

