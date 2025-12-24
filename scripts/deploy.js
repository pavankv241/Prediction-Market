const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("=".repeat(60));
  console.log("🚀 HYPERLIQUID TESTNET DEPLOYMENT");
  console.log("=".repeat(60));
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
    console.error("❌ ERROR: Account has 0 balance");
    process.exit(1);
  }

  const deployedContracts = {};

  try {
    // Step 1: Deploy Mock USDC
    console.log("📦 [1/8] Deploying Mock USDC...");
    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const usdc = await MockERC20.deploy("USD Coin", "USDC", 6, { gasLimit: 1500000 });
    await usdc.waitForDeployment();
    deployedContracts.usdc = await usdc.getAddress();
    console.log("✅ Mock USDC:", deployedContracts.usdc);

    // Mint USDC to deployer
    const mintTx = await usdc.mint(deployer.address, hre.ethers.parseUnits("1000000", 6), { gasLimit: 100000 });
    await mintTx.wait();
    console.log("   💰 Minted 1,000,000 USDC to deployer");
    console.log();

    // Step 2: Deploy Mock ConditionalTokens
    console.log("📦 [2/8] Deploying Mock ConditionalTokens...");
    const MockCT = await hre.ethers.getContractFactory("MockConditionalTokens");
    const ct = await MockCT.deploy({ gasLimit: 2000000 });
    await ct.waitForDeployment();
    deployedContracts.conditionalTokens = await ct.getAddress();
    console.log("✅ Mock ConditionalTokens:", deployedContracts.conditionalTokens);
    console.log();

    // Step 3: Deploy FPMM Implementation
    console.log("📦 [3/8] Deploying FPMM Implementation...");
    const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
    const fpmmImpl = await FPMM.deploy({ gasLimit: 3000000 });
    await fpmmImpl.waitForDeployment();
    deployedContracts.fpmmImplementation = await fpmmImpl.getAddress();
    console.log("✅ FPMM Implementation:", deployedContracts.fpmmImplementation);
    console.log();

    // Step 4: Deploy MarketFactory
    console.log("📦 [4/8] Deploying MarketFactory...");
    const Factory = await hre.ethers.getContractFactory("MarketFactory");
    const factory = await Factory.deploy(
      deployedContracts.conditionalTokens,
      deployedContracts.usdc,
      deployer.address,
      deployedContracts.fpmmImplementation,
      { gasLimit: 3000000 }
    );
    await factory.waitForDeployment();
    deployedContracts.factory = await factory.getAddress();
    console.log("✅ MarketFactory:", deployedContracts.factory);
    console.log();

    // Step 5: Deploy PredictionMarketRouter
    console.log("📦 [5/8] Deploying PredictionMarketRouter...");
    const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
    const router = await Router.deploy(
      deployedContracts.conditionalTokens,
      deployedContracts.usdc,
      deployedContracts.factory,
      deployer.address, // treasury
      deployer.address, // admin
      { gasLimit: 3000000 }
    );
    await router.waitForDeployment();
    deployedContracts.router = await router.getAddress();
    console.log("✅ PredictionMarketRouter:", deployedContracts.router);
    console.log();

    // Step 6: Connect Router to Factory
    console.log("🔗 [6/8] Connecting Router to Factory...");
    const setRouterTx = await factory.setRouter(deployedContracts.router, { gasLimit: 100000 });
    await setRouterTx.wait();
    console.log("✅ Router connected to Factory");
    console.log();

    // Step 7: Use real SEDA Prover on Arbitrum/Base Sepolia, deploy Mock for localhost/testing
    const networkName = network.name.toLowerCase();
    if ((networkName.includes("arbitrum") || networkName.includes("base")) && process.env.SEDA_PROVER_ADDRESS) {
      // Use real SEDA Prover on Arbitrum/Base Sepolia
      deployedContracts.sedaCore = process.env.SEDA_PROVER_ADDRESS;
      console.log("📦 [7/8] Using Real SEDA Prover Contract on " + networkName + "...");
      console.log("✅ SEDA Prover Address:", deployedContracts.sedaCore);
      console.log();
    } else {
      // Deploy MockSedaCore for localhost/testing
    console.log("📦 [7/8] Deploying Mock SEDA Prover Contract...");
    const MockSedaCore = await hre.ethers.getContractFactory("MockSedaCore");
    const sedaCore = await MockSedaCore.deploy({ gasLimit: 1500000 });
    await sedaCore.waitForDeployment();
    deployedContracts.sedaCore = await sedaCore.getAddress();
    console.log("✅ Mock SEDA Prover:", deployedContracts.sedaCore);
    console.log();
    }

    // Step 8: Deploy SEDAResolutionModule
    console.log("📦 [8/8] Deploying SEDA Resolution Module...");
    const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
    const sedaModule = await SEDAModule.deploy(
      deployedContracts.sedaCore,
      deployedContracts.factory,
      deployer.address,
      { gasLimit: 2000000 }
    );
    await sedaModule.waitForDeployment();
    deployedContracts.sedaModule = await sedaModule.getAddress();
    console.log("✅ SEDA Resolution Module:", deployedContracts.sedaModule);
    console.log();

    // Register SEDAResolutionModule with MarketFactory
    console.log("🔗 Registering SEDA Module with Factory...");
    const registerTx = await factory.setResolutionModule(deployedContracts.sedaModule, true, { gasLimit: 100000 });
    await registerTx.wait();
    console.log("✅ SEDA Module registered");
    console.log();

    // Summary
    console.log("=".repeat(60));
    console.log("🎉 DEPLOYMENT SUCCESSFUL!");
    console.log("=".repeat(60));
    console.log();
    console.log("📋 Deployed Contracts:");
    console.log("   Mock USDC:              ", deployedContracts.usdc);
    console.log("   Mock ConditionalTokens: ", deployedContracts.conditionalTokens);
    console.log("   FPMM Implementation:    ", deployedContracts.fpmmImplementation);
    console.log("   MarketFactory:          ", deployedContracts.factory);
    console.log("   PredictionMarketRouter: ", deployedContracts.router);
    console.log("   Mock SEDA Prover:       ", deployedContracts.sedaCore);
    console.log("   SEDA Resolution Module: ", deployedContracts.sedaModule);
    console.log();

    // Save deployment info
    const deploymentInfo = {
      network: network.name,
      chainId: network.chainId.toString(),
      timestamp: new Date().toISOString(),
      deployer: deployer.address,
      contracts: deployedContracts,
    };

    fs.writeFileSync(
      "deployment-info.json",
      JSON.stringify(deploymentInfo, null, 2)
    );
    console.log("💾 Deployment info saved to deployment-info.json");
    console.log();

    console.log("📝 Next Steps:");
    console.log("   1. Run E2E tests: npx hardhat run scripts/test-e2e.js --network hyperliquid");
    console.log("   2. Create a test market");
    console.log("   3. Test trading operations");
    console.log();

  } catch (error) {
    console.error("\n❌ DEPLOYMENT FAILED:");
    console.error(error.message);
    if (error.receipt) {
      console.error("Gas used:", error.receipt.gasUsed.toString());
    }
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
