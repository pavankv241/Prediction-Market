/**
 * Inspect Proxy Contracts
 * 
 * Shows all proxy contract addresses and their current implementation addresses.
 * 
 * In UUPS upgradeable pattern:
 * - Proxy Address: The address users interact with (stays the same)
 * - Implementation Address: The actual contract code (changes when upgraded)
 * 
 * Usage:
 *   npx hardhat run scripts/inspect-proxies.js --network arbitrumSepolia
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("PROXY CONTRACT INSPECTION");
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
  console.log("UPGRADEABLE CONTRACT PROXIES");
  console.log("=".repeat(80));
  console.log();

  const proxyContracts = [];

  // MarketFactory Proxy
  if (addresses.factory) {
    try {
      const implementation = await upgrades.erc1967.getImplementationAddress(addresses.factory);
      proxyContracts.push({
        name: "MarketFactory",
        proxyAddress: addresses.factory,
        implementationAddress: implementation,
        isProxy: true
      });
    } catch (error) {
      proxyContracts.push({
        name: "MarketFactory",
        proxyAddress: addresses.factory,
        implementationAddress: "Not a proxy or error reading",
        isProxy: false,
        error: error.message
      });
    }
  }

  // PredictionMarketRouter Proxy
  if (addresses.router) {
    try {
      const implementation = await upgrades.erc1967.getImplementationAddress(addresses.router);
      proxyContracts.push({
        name: "PredictionMarketRouter",
        proxyAddress: addresses.router,
        implementationAddress: implementation,
        isProxy: true
      });
    } catch (error) {
      proxyContracts.push({
        name: "PredictionMarketRouter",
        proxyAddress: addresses.router,
        implementationAddress: "Not a proxy or error reading",
        isProxy: false,
        error: error.message
      });
    }
  }

  // SEDAResolutionModule Proxy
  if (addresses.sedaModule) {
    try {
      const implementation = await upgrades.erc1967.getImplementationAddress(addresses.sedaModule);
      proxyContracts.push({
        name: "SEDAResolutionModule",
        proxyAddress: addresses.sedaModule,
        implementationAddress: implementation,
        isProxy: true
      });
    } catch (error) {
      proxyContracts.push({
        name: "SEDAResolutionModule",
        proxyAddress: addresses.sedaModule,
        implementationAddress: "Not a proxy or error reading",
        isProxy: false,
        error: error.message
      });
    }
  }

  // Display proxy contracts
  for (const contract of proxyContracts) {
    console.log(`${contract.name}:`);
    console.log(`  Proxy Address:      ${contract.proxyAddress}`);
    if (contract.isProxy) {
      console.log(`  Implementation:      ${contract.implementationAddress}`);
      console.log(`  This is a UUPS proxy`);
    } else {
      console.log(`  Implementation:      ${contract.implementationAddress}`);
      if (contract.error) {
        console.log(`  Error: ${contract.error}`);
      }
    }
    console.log();
  }

  // Show implementation contracts (not proxies)
  console.log("=".repeat(80));
  console.log("IMPLEMENTATION CONTRACTS (Not Proxies)");
  console.log("=".repeat(80));
  console.log();

  if (addresses.fpmmImplementation) {
    console.log("FixedProductMarketMaker Implementation:");
    console.log(`  Address: ${addresses.fpmmImplementation}`);
    console.log(`  Note: This is the implementation used by market proxies`);
    console.log();
  }

  // List all market proxies if factory exists
  if (addresses.factory) {
    try {
      const Factory = await hre.ethers.getContractFactory("MarketFactory");
      const factory = Factory.attach(addresses.factory);
      const marketCount = await factory.marketCount();

      if (marketCount > 0n) {
        console.log("=".repeat(80));
        console.log(`MARKET PROXIES (${marketCount} markets)`);
        console.log("=".repeat(80));
        console.log();

        for (let i = 0; i < marketCount; i++) {
          const conditionId = await factory.conditionIdByIndex(i);
          const market = await factory.getMarket(conditionId);
          
          try {
            const implementation = await upgrades.erc1967.getImplementationAddress(market.fpmm);
            console.log(`Market #${i}:`);
            console.log(`  Proxy Address:      ${market.fpmm}`);
            console.log(`  Implementation:     ${implementation}`);
            console.log(`  Condition ID:       ${conditionId}`);
            console.log();
          } catch (error) {
            console.log(`Market #${i}:`);
            console.log(`  Proxy Address:      ${market.fpmm}`);
            console.log(`  Implementation:     Error reading - ${error.message}`);
            console.log(`  Condition ID:       ${conditionId}`);
            console.log();
          }
        }
      } else {
        console.log("No markets created yet.");
        console.log();
      }
    } catch (error) {
      console.log(`Could not read markets: ${error.message}`);
      console.log();
    }
  }

  // Summary
  console.log("=".repeat(80));
  console.log("SUMMARY");
  console.log("=".repeat(80));
  console.log();
  console.log("Proxy Pattern Explanation:");
  console.log("  • Proxy Address: The address users interact with (never changes)");
  console.log("  • Implementation: The actual contract code (changes on upgrade)");
  console.log("  • When you upgrade, the proxy address stays the same,");
  console.log("    but it points to a new implementation address.");
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

