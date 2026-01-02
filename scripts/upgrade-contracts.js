/**
 * Upgrade Existing Contracts (UUPS Upgrade)
 * 
 * This script upgrades existing upgradeable contracts to new implementations.
 * Use this when you've made changes and want to upgrade existing contracts (keep same addresses).
 * 
 * IMPORTANT: Only upgrades contracts that are already deployed as UUPS proxies.
 * 
 * Usage:
 *   npx hardhat run scripts/upgrade-contracts.js --network arbitrumSepolia
 */

const hre = require("hardhat");
const fs = require("fs");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("UPGRADING EXISTING CONTRACTS");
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

  const upgradedContracts = { ...addresses };

  try {
    // Upgrade MarketFactory
    if (addresses.factory) {
      console.log("[1/3] Upgrading MarketFactory...");
      const Factory = await hre.ethers.getContractFactory("MarketFactory");
      const factory = await upgrades.upgradeProxy(addresses.factory, Factory, {
        timeout: 0
      });
      await factory.waitForDeployment();
      console.log("[OK] MarketFactory upgraded");
      console.log("  Proxy Address:", addresses.factory);
      console.log("  New Implementation:", await upgrades.erc1967.getImplementationAddress(addresses.factory));
      console.log();
    } else {
      console.log("[WARN] No factory address found, skipping");
    }

    // Upgrade PredictionMarketRouter
    if (addresses.router) {
      console.log("[2/3] Upgrading PredictionMarketRouter...");
      const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
      const router = await upgrades.upgradeProxy(addresses.router, Router, {
        timeout: 0
      });
      await router.waitForDeployment();
      console.log("[OK] PredictionMarketRouter upgraded");
      console.log("  Proxy Address:", addresses.router);
      console.log("  New Implementation:", await upgrades.erc1967.getImplementationAddress(addresses.router));
      console.log();
    } else {
      console.log("[WARN] No router address found, skipping");
    }

    // Upgrade SEDAResolutionModule
    if (addresses.sedaModule) {
      console.log("[3/4] Upgrading SEDA Resolution Module...");
      const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
      const sedaModule = await upgrades.upgradeProxy(addresses.sedaModule, SEDAModule, {
        timeout: 0
      });
      await sedaModule.waitForDeployment();
      console.log("[OK] SEDA Resolution Module upgraded");
      console.log("  Proxy Address:", addresses.sedaModule);
      console.log("  New Implementation:", await upgrades.erc1967.getImplementationAddress(addresses.sedaModule));
      console.log();
    } else {
      console.log("[WARN] No SEDA module address found, skipping");
    }

    // Deploy new FPMM Implementation
    // Note: This doesn't upgrade existing market proxies - they need to be upgraded individually
    // Use list-and-upgrade-markets.js to upgrade all market proxies
    if (addresses.fpmmImplementation) {
      console.log("[4/4] Deploying new FPMM Implementation...");
      console.log("  Note: This is a new implementation contract, not an upgrade.");
      console.log("  Existing market proxies will continue using old implementation.");
      console.log("  Use scripts/list-and-upgrade-markets.js to upgrade market proxies.");
      console.log();
      
      const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
      const newFPMMImpl = await FPMM.deploy({ gasLimit: 6000000 });
      await newFPMMImpl.waitForDeployment();
      const newFPMMAddress = await newFPMMImpl.getAddress();
      
      console.log("[OK] New FPMM Implementation deployed");
      console.log("  Old Implementation:", addresses.fpmmImplementation);
      console.log("  New Implementation:", newFPMMAddress);
      upgradedContracts.fpmmImplementation = newFPMMAddress;
      console.log();
      console.log("  IMPORTANT: Update MarketFactory to use new implementation:");
      console.log("     await factory.setFPMMImplementation('" + newFPMMAddress + "');");
      console.log();
    } else {
      console.log("[WARN] No FPMM implementation address found, skipping");
    }

    // Summary
    console.log("=".repeat(80));
    console.log("UPGRADE SUCCESSFUL!");
    console.log("=".repeat(80));
    console.log();
    console.log("Upgraded Contracts (same addresses, new implementations):");
    if (addresses.factory) {
      console.log("  MarketFactory:          ", addresses.factory);
    }
    if (addresses.router) {
      console.log("  PredictionMarketRouter: ", addresses.router);
    }
    if (addresses.sedaModule) {
      console.log("  SEDA Resolution Module: ", addresses.sedaModule);
    }
    console.log();

    // Save upgrade info
    const upgradeInfo = {
      network: network.name,
      chainId: network.chainId.toString(),
      timestamp: new Date().toISOString(),
      deployer: deployer.address,
      contracts: upgradedContracts,
    };

    fs.writeFileSync(
      "upgrade-info.json",
      JSON.stringify(upgradeInfo, null, 2)
    );

    console.log("[OK] Upgrade info saved to upgrade-info.json");
    console.log();

    console.log("Note: Contract addresses remain the same. Only implementations were upgraded.");
    console.log("All existing markets and data are preserved.");
    console.log();
    console.log("IMPORTANT: If you upgraded FPMM implementation:");
    console.log("   1. Update MarketFactory to use new implementation (see above)");
    console.log("   2. Upgrade existing market proxies using:");
    console.log("      npx hardhat run scripts/list-and-upgrade-markets.js --network <network> --upgrade");
    console.log();

  } catch (error) {
    console.error("\nUPGRADE FAILED:");
    console.error(error.message);
    if (error.receipt) {
      console.error("Gas used:", error.receipt.gasUsed.toString());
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

