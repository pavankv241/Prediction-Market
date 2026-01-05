/**
 * Deploy New Contracts (Fresh Deployment)
 *
 * This script deploys new contracts with updated code.
 * Use this when you've made changes to smart contracts and want fresh deployments.
 *
 * Usage:
 *   npx hardhat run scripts/deploy-new.js --network arbitrumSepolia
 */

const hre = require("hardhat");
const fs = require("fs");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("DEPLOYING NEW CONTRACTS (Updated Code)");
  console.log("=".repeat(80));
  console.log();

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  const balance = await hre.ethers.provider.getBalance(deployer.address);
  
  // Determine native token symbol (CREDIT for SKALE, ETH for others)
  const isSkale = network.chainId.toString() === "324705682" || network.name.toLowerCase().includes("skale");
  const nativeToken = isSkale ? "CREDIT" : "ETH";

  console.log("Network:", network.name);
  console.log("Chain ID:", network.chainId.toString());
  console.log("Deployer:", deployer.address);
  console.log("Balance:", hre.ethers.formatEther(balance), nativeToken);
  console.log();

  if (balance === 0n) {
    console.error("ERROR: Account has 0 balance");
    process.exit(1);
  }

  const deployedContracts = {};

  try {
    // Step 1: Deploy Mock USDC (not upgradeable)
    console.log("[1/9] Deploying Mock USDC...");
    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const usdc = await MockERC20.deploy("USD Coin", "USDC", 6, { gasLimit: 1500000 });
    await usdc.waitForDeployment();
    deployedContracts.usdc = await usdc.getAddress();
    console.log("[OK] Mock USDC:", deployedContracts.usdc);

    // Mint USDC to deployer
    const mintTx = await usdc.mint(deployer.address, hre.ethers.parseUnits("1000000", 6), { gasLimit: 100000 });
    await mintTx.wait();
    console.log("   Minted 1,000,000 USDC to deployer");
    console.log();

    // Step 2: Deploy Mock ConditionalTokens (not upgradeable)
    console.log("[2/9] Deploying Mock ConditionalTokens...");
    const MockCT = await hre.ethers.getContractFactory("MockConditionalTokens");
    const ct = await MockCT.deploy({ gasLimit: 2000000 });
    await ct.waitForDeployment();
    deployedContracts.conditionalTokens = await ct.getAddress();
    console.log("[OK] Mock ConditionalTokens:", deployedContracts.conditionalTokens);
    console.log();

    // Step 3: Deploy FPMM Implementation (not upgradeable - used as implementation)
    console.log("[3/9] Deploying FPMM Implementation...");
    const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
    // FPMM has complex math functions - needs higher gas limit
    const fpmmImpl = await FPMM.deploy({ gasLimit: 6000000 });
    await fpmmImpl.waitForDeployment();
    deployedContracts.fpmmImplementation = await fpmmImpl.getAddress();
    console.log("[OK] FPMM Implementation:", deployedContracts.fpmmImplementation);
    console.log();

    // Step 4: Deploy MarketFactory (UUPS Upgradeable Proxy)
    console.log("[4/9] Deploying MarketFactory (UUPS Proxy)...");
    const Factory = await hre.ethers.getContractFactory("MarketFactory");
    const factory = await upgrades.deployProxy(
      Factory,
      [
        deployedContracts.conditionalTokens,
        deployedContracts.usdc,
        deployer.address,
        deployedContracts.fpmmImplementation
      ],
      { 
        kind: 'uups',
        initializer: 'initialize',
        timeout: 0
      }
    );
    await factory.waitForDeployment();
    deployedContracts.factory = await factory.getAddress();
    console.log("[OK] MarketFactory Proxy:", deployedContracts.factory);
    console.log();

    // Step 5: Deploy PredictionMarketRouter (UUPS Upgradeable Proxy)
    console.log("[5/9] Deploying PredictionMarketRouter (UUPS Proxy)...");
    const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
    const router = await upgrades.deployProxy(
      Router,
      [
        deployedContracts.conditionalTokens,
        deployedContracts.usdc,
        deployedContracts.factory,
        deployer.address, // treasury
        deployer.address  // admin
      ],
      {
        kind: 'uups',
        initializer: 'initialize',
        timeout: 0
      }
    );
    await router.waitForDeployment();
    deployedContracts.router = await router.getAddress();
    console.log("[OK] PredictionMarketRouter Proxy:", deployedContracts.router);
    console.log();

    // Step 6: Connect Router to Factory
    console.log("[6/9] Connecting Router to Factory...");
    const setRouterTx = await factory.setRouter(deployedContracts.router, { gasLimit: 100000 });
    await setRouterTx.wait();
    console.log("[OK] Router connected to Factory");
    console.log();

    // Step 7: Deploy/Configure SEDA Prover
    console.log("[7/9] Configuring SEDA Prover...");
    const networkName = network.name.toLowerCase();
    if ((networkName.includes("arbitrum") || networkName.includes("base") || networkName.includes("skale")) && process.env.SEDA_PROVER_ADDRESS) {
      deployedContracts.sedaCore = process.env.SEDA_PROVER_ADDRESS;
      console.log("[OK] Using Real SEDA Prover:", deployedContracts.sedaCore);
    } else {
      const MockSedaCore = await hre.ethers.getContractFactory("MockSedaCore");
      const sedaCore = await MockSedaCore.deploy({ gasLimit: 1500000 });
      await sedaCore.waitForDeployment();
      deployedContracts.sedaCore = await sedaCore.getAddress();
      console.log("[OK] Mock SEDA Prover:", deployedContracts.sedaCore);
    }
    console.log();

    // Step 8: Deploy SEDAResolutionModule (UUPS Upgradeable Proxy)
    console.log("[8/9] Deploying SEDA Resolution Module (UUPS Proxy)...");
    const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
    const sedaModule = await upgrades.deployProxy(
      SEDAModule,
      [
        deployedContracts.sedaCore,
        deployedContracts.factory,
        deployer.address
      ],
      { 
        kind: 'uups',
        initializer: 'initialize',
        timeout: 0
      }
    );
    await sedaModule.waitForDeployment();
    deployedContracts.sedaModule = await sedaModule.getAddress();
    console.log("[OK] SEDA Resolution Module Proxy:", deployedContracts.sedaModule);
    console.log();

    // Step 9: Register SEDAResolutionModule with MarketFactory
    console.log("[9/11] Registering SEDA Module with Factory...");
    const registerTx = await factory.setResolutionModule(deployedContracts.sedaModule, true, { gasLimit: 100000 });
    await registerTx.wait();
    console.log("[OK] SEDA Module registered");
    console.log();

    // Step 10: Deploy ChallengeModule (UUPS Upgradeable Proxy)
    console.log("[10/10] Deploying Challenge Module (UUPS Proxy)...");
    const ChallengeModule = await hre.ethers.getContractFactory("ChallengeModule");
    
    // Default values: 30 minutes window, $100 USDC stake
    const CHALLENGE_WINDOW = 30 * 60; // 30 minutes in seconds
    const CHALLENGE_STAKE = 100 * 1e6; // $100 USDC (6 decimals)
    
    // Use same treasury as Router for slashed stakes
    const routerContract = await hre.ethers.getContractAt("PredictionMarketRouter", deployedContracts.router);
    const protocolTreasury = await routerContract.protocolTreasury();
    
    const challengeModule = await upgrades.deployProxy(
      ChallengeModule,
      [
        deployedContracts.factory,
        deployedContracts.usdc,
        deployer.address, // admin
        protocolTreasury,  // treasury (for slashed stakes)
        CHALLENGE_WINDOW,
        CHALLENGE_STAKE
      ],
      { 
        kind: 'uups',
        initializer: 'initialize',
        timeout: 0
      }
    );
    await challengeModule.waitForDeployment();
    deployedContracts.challengeModule = await challengeModule.getAddress();
    console.log("[OK] Challenge Module Proxy:", deployedContracts.challengeModule);
    console.log();

    // Step 11: Connect ChallengeModule to Router
    console.log("[11/11] Connecting Challenge Module to Router...");
    const setChallengeModuleTx = await router.setChallengeModule(deployedContracts.challengeModule, { gasLimit: 100000 });
    await setChallengeModuleTx.wait();
    console.log("[OK] Challenge Module connected to Router");
    console.log();

    // Summary
    console.log("=".repeat(80));
    console.log("DEPLOYMENT SUCCESSFUL!");
    console.log("=".repeat(80));
    console.log();
    console.log("Deployed Contracts:");
    console.log("  Mock USDC:              ", deployedContracts.usdc);
    console.log("  Mock ConditionalTokens: ", deployedContracts.conditionalTokens);
    console.log("  FPMM Implementation:    ", deployedContracts.fpmmImplementation);
    console.log("  MarketFactory:          ", deployedContracts.factory);
    console.log("  PredictionMarketRouter: ", deployedContracts.router);
    console.log("  SEDA Prover:            ", deployedContracts.sedaCore);
    console.log("  SEDA Resolution Module: ", deployedContracts.sedaModule);
    console.log("  Challenge Module:       ", deployedContracts.challengeModule);
    console.log();

    // Save deployment info
    const deploymentInfo = {
      network: network.name,
      chainId: network.chainId.toString(),
      timestamp: new Date().toISOString(),
      deployer: deployer.address,
      contracts: deployedContracts,
    };

    // Backup old addresses.json if it exists
    if (fs.existsSync("addresses.json")) {
      const backupName = `addresses.json.backup.${Date.now()}`;
      fs.copyFileSync("addresses.json", backupName);
      console.log(`[INFO] Backed up old addresses.json to ${backupName}`);
    }

    // Save new addresses
    fs.writeFileSync(
      "addresses.json",
      JSON.stringify({
        conditionalTokens: deployedContracts.conditionalTokens,
        collateral: deployedContracts.usdc,
        fpmmImplementation: deployedContracts.fpmmImplementation,
        factory: deployedContracts.factory,
        router: deployedContracts.router,
        sedaCore: deployedContracts.sedaCore,
        sedaModule: deployedContracts.sedaModule,
        challengeModule: deployedContracts.challengeModule
      }, null, 2)
    );

    fs.writeFileSync(
      "deployment-info.json",
      JSON.stringify(deploymentInfo, null, 2)
    );

    console.log("[OK] Deployment info saved to:");
    console.log("  - addresses.json");
    console.log("  - deployment-info.json");
    console.log();

    console.log("Next Steps:");
    console.log("  1. Register oracles: npx hardhat run scripts/register-oracle-programs.js --network " + network.name);
    console.log("  2. Create market: npx hardhat run scripts/create-market.js --network " + network.name);
    console.log("  3. Test trading: npx hardhat run scripts/buy-outcome.js --network " + network.name);
    console.log();

  } catch (error) {
    console.error("\nDEPLOYMENT FAILED:");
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

