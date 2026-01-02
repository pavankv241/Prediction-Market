/**
 * List and Upgrade Market Proxies
 * 
 * This script lists all market proxy addresses and can upgrade them to a new implementation.
 * 
 * Each market has its own ERC1967Proxy that points to the fpmmImplementation.
 * When you upgrade FixedProductMarketMaker, you need to upgrade each market proxy individually.
 * 
 * Usage:
 *   # List all markets
 *   npx hardhat run scripts/list-and-upgrade-markets.js --network arbitrumSepolia
 * 
 *   # Upgrade all markets to new implementation
 *   npx hardhat run scripts/list-and-upgrade-markets.js --network arbitrumSepolia --upgrade
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("MARKET PROXY MANAGEMENT");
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

  if (!addresses.factory) {
    console.error("ERROR: Factory address not found");
    process.exit(1);
  }

  // Get factory contract
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Get market count
  const marketCount = await factory.marketCount();
  console.log(`Found ${marketCount} markets`);
  console.log();

  if (marketCount === 0n) {
    console.log("No markets found. Create a market first.");
    return;
  }

  // Get current implementation address
  const currentImplementation = addresses.fpmmImplementation;
  console.log("Current FPMM Implementation:", currentImplementation);
  console.log();

  // List all markets
  const markets = [];
  for (let i = 0; i < marketCount; i++) {
    const conditionId = await factory.conditionIdByIndex(i);
    const market = await factory.getMarket(conditionId);
    const question = await factory.marketQuestions(conditionId);
    
    markets.push({
      index: i,
      conditionId: conditionId,
      proxyAddress: market.fpmm,
      question: question,
      createdAt: market.createdAt,
      endTime: market.endTime,
      resolved: market.resolved,
      outcomeCount: market.outcomeCount
    });
  }

  console.log("=".repeat(80));
  console.log("MARKET PROXIES:");
  console.log("=".repeat(80));
  console.log();

  for (const market of markets) {
    console.log(`Market #${market.index}:`);
    console.log(`  Condition ID: ${market.conditionId}`);
    console.log(`  Proxy Address: ${market.proxyAddress}`);
    console.log(`  Question: ${market.question}`);
    console.log(`  Created: ${new Date(Number(market.createdAt) * 1000).toISOString()}`);
    console.log(`  End Time: ${new Date(Number(market.endTime) * 1000).toISOString()}`);
    console.log(`  Resolved: ${market.resolved}`);
    console.log(`  Outcomes: ${market.outcomeCount}`);
    
    // Get current implementation
    try {
      const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmProxy = FPMM.attach(market.proxyAddress);
      const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
      const implementationAddress = await hre.ethers.provider.getStorage(market.proxyAddress, implementationSlot);
      const implAddress = "0x" + implementationAddress.slice(-40);
      console.log(`  Current Implementation: ${implAddress}`);
      console.log(`  Matches Expected: ${implAddress.toLowerCase() === currentImplementation.toLowerCase()}`);
    } catch (error) {
      console.log(`  Could not read implementation: ${error.message}`);
    }
    console.log();
  }

  // Check if upgrade flag is set
  const shouldUpgrade = process.argv.includes("--upgrade");
  
  if (!shouldUpgrade) {
    console.log("=".repeat(80));
    console.log("To upgrade all market proxies, run with --upgrade flag:");
    console.log("  npx hardhat run scripts/list-and-upgrade-markets.js --network <network> --upgrade");
    console.log("=".repeat(80));
    return;
  }

  // Upgrade all market proxies
  console.log("=".repeat(80));
  console.log("UPGRADING ALL MARKET PROXIES");
  console.log("=".repeat(80));
  console.log();

  // Deploy new implementation
  console.log("[1/2] Deploying new FPMM implementation...");
  const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
  const newImplementation = await FPMM.deploy({ gasLimit: 6000000 });
  await newImplementation.waitForDeployment();
  const newImplAddress = await newImplementation.getAddress();
  console.log("[OK] New implementation deployed:", newImplAddress);
  console.log();

  // Upgrade each market proxy
  console.log("[2/2] Upgrading market proxies...");
  let upgradedCount = 0;
  let failedCount = 0;

  for (const market of markets) {
    try {
      console.log(`Upgrading market #${market.index} (${market.proxyAddress})...`);
      
      // Get the proxy contract
      const proxy = await upgrades.upgradeProxy(market.proxyAddress, FPMM, {
        timeout: 0
      });
      await proxy.waitForDeployment();
      
      // Verify implementation
      const implementationAddress = await upgrades.erc1967.getImplementationAddress(market.proxyAddress);
      console.log(`  Upgraded. New implementation: ${implementationAddress}`);
      upgradedCount++;
    } catch (error) {
      console.log(`  Failed: ${error.message}`);
      failedCount++;
    }
    console.log();
  }

  console.log("=".repeat(80));
  console.log("UPGRADE SUMMARY");
  console.log("=".repeat(80));
  console.log(`Total Markets: ${markets.length}`);
  console.log(`Upgraded: ${upgradedCount}`);
  console.log(`Failed: ${failedCount}`);
  console.log(`New Implementation: ${newImplAddress}`);
  console.log();
  
  if (upgradedCount > 0) {
    console.log("Note: Update fpmmImplementation in addresses.json to:", newImplAddress);
    console.log("This ensures new markets use the new implementation.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

