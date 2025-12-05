const { ethers } = require("hardhat");
const fs = require("fs");

/**
 * SEPOLIA DEPLOYMENT SCRIPT
 * 
 * Deploys the prediction market system to Sepolia testnet.
 * Requires SEPOLIA_RPC_URL and PRIVATE_KEY in .env file.
 */

async function main() {
  console.log("🚀 Deploying Prediction Market System to Sepolia...");
  
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  
  // Check balance
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Account balance:", ethers.formatEther(balance), "ETH");
  
  if (balance < ethers.parseEther("0.1")) {
    throw new Error("Insufficient balance. Need at least 0.1 ETH for deployment.");
  }
  
  // Deploy MockConditionalTokens (for testing purposes)
  console.log("\n📋 Deploying MockConditionalTokens...");
  const CT = await ethers.getContractFactory("MockConditionalTokens");
  const ct = await CT.deploy();
  await ct.waitForDeployment();
  console.log("MockConditionalTokens deployed to:", await ct.getAddress());
  
  // Deploy MockERC20 (USDC for testing)
  console.log("\n💰 Deploying MockERC20 (Test USDC)...");
  const Collateral = await ethers.getContractFactory("MockERC20");
  const usdc = await Collateral.deploy("Test USDC", "TUSDC", 6);
  await usdc.waitForDeployment();
  console.log("Test USDC deployed to:", await usdc.getAddress());
  
  // Deploy MarketFactory
  console.log("\n🏭 Deploying MarketFactory...");
  const Factory = await ethers.getContractFactory("MarketFactory");
  const factory = await Factory.deploy(
    await ct.getAddress(),
    await usdc.getAddress(),
    deployer.address
  );
  await factory.waitForDeployment();
  console.log("MarketFactory deployed to:", await factory.getAddress());
  
  // Deploy PredictionMarketRouter
  console.log("\n🛣️  Deploying PredictionMarketRouter...");
  const Router = await ethers.getContractFactory("PredictionMarketRouter");
  const router = await Router.deploy(
    await ct.getAddress(),
    await usdc.getAddress(),
    await factory.getAddress(),
    deployer.address, // Treasury (using deployer for simplicity)
    deployer.address  // Admin
  );
  await router.waitForDeployment();
  console.log("PredictionMarketRouter deployed to:", await router.getAddress());
  
  // Configure Factory with Router
  console.log("\n⚙️  Configuring Factory with Router...");
  const setRouterTx = await factory.setRouter(await router.getAddress());
  await setRouterTx.wait();
  console.log("Factory configured with Router");
  
  // Mint some test USDC for the deployer
  console.log("\n💸 Minting test USDC for deployer...");
  const mintAmount = ethers.parseUnits("1000000", 6); // 1M test USDC
  const mintTx = await usdc.mint(deployer.address, mintAmount);
  await mintTx.wait();
  console.log("Minted", ethers.formatUnits(mintAmount, 6), "test USDC");
  
  // Save deployment addresses
  const deploymentInfo = {
    network: "sepolia",
    timestamp: new Date().toISOString(),
    deployer: deployer.address,
    contracts: {
      conditionalTokens: await ct.getAddress(),
      collateral: await usdc.getAddress(),
      factory: await factory.getAddress(),
      router: await router.getAddress()
    }
  };
  
  const deploymentPath = "sepolia-deployment.json";
  fs.writeFileSync(deploymentPath, JSON.stringify(deploymentInfo, null, 2));
  
  console.log("\n✅ Deployment completed successfully!");
  console.log("📄 Deployment info saved to:", deploymentPath);
  console.log("\n📋 Contract Addresses:");
  console.log("ConditionalTokens:", deploymentInfo.contracts.conditionalTokens);
  console.log("Test USDC:", deploymentInfo.contracts.collateral);
  console.log("MarketFactory:", deploymentInfo.contracts.factory);
  console.log("PredictionMarketRouter:", deploymentInfo.contracts.router);
  
  console.log("\n🧪 You can now run the comprehensive test with these addresses!");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});