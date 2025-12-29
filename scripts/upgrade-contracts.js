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
      console.log("[3/3] Upgrading SEDA Resolution Module...");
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

