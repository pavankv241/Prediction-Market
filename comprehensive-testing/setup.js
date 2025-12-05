const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("=".repeat(70));
  console.log("📦 COMPREHENSIVE E2E TESTING - SETUP");
  console.log("=".repeat(70));
  console.log();

  const [deployer, alice, bob, charlie, dave] = await hre.ethers.getSigners();

  console.log("🔑 Test Accounts:");
  console.log("  Deployer:", deployer.address);
  console.log("  Alice:   ", alice.address);
  console.log("  Bob:     ", bob.address);
  console.log("  Charlie: ", charlie.address);
  console.log("  Dave:    ", dave.address);
  console.log();

  // Deploy contracts
  console.log("📦 [1/6] Deploying Mock USDC...");
  const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
  const usdc = await MockERC20.deploy("USD Coin", "USDC", 6);
  await usdc.waitForDeployment();
  const usdcAddress = await usdc.getAddress();
  console.log("✅ USDC:", usdcAddress);

  // Mint USDC to all test accounts
  console.log("\n💰 Minting USDC to test accounts...");
  const mintAmount = hre.ethers.parseUnits("100000", 6); // 100k each
  for (const account of [deployer, alice, bob, charlie, dave]) {
    const tx = await usdc.mint(account.address, mintAmount);
    await tx.wait();
    console.log(`  ✅ ${account.address}: 100,000 USDC`);
  }

  console.log("\n📦 [2/6] Deploying Mock ConditionalTokens...");
  const MockCT = await hre.ethers.getContractFactory("MockConditionalTokens");
  const ct = await MockCT.deploy();
  await ct.waitForDeployment();
  const ctAddress = await ct.getAddress();
  console.log("✅ ConditionalTokens:", ctAddress);

  console.log("\n📦 [3/6] Deploying FPMM Implementation...");
  const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
  const fpmmImpl = await FPMM.deploy();
  await fpmmImpl.waitForDeployment();
  const fpmmImplAddress = await fpmmImpl.getAddress();
  console.log("✅ FPMM Implementation:", fpmmImplAddress);

  console.log("\n📦 [4/6] Deploying MarketFactory...");
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = await Factory.deploy(
    ctAddress,
    usdcAddress,
    deployer.address,
    fpmmImplAddress
  );
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log("✅ MarketFactory:", factoryAddress);

  console.log("\n📦 [5/6] Deploying PredictionMarketRouter...");
  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = await Router.deploy(
    ctAddress,
    usdcAddress,
    factoryAddress,
    deployer.address, // treasury
    deployer.address  // admin
  );
  await router.waitForDeployment();
  const routerAddress = await router.getAddress();
  console.log("✅ Router:", routerAddress);

  console.log("\n📦 [6/6] Connecting Router to Factory...");
  const setRouterTx = await factory.setRouter(routerAddress);
  await setRouterTx.wait();
  console.log("✅ Router connected");

  // Add deployer as market creator
  console.log("\n👤 Adding deployer as market creator...");
  const addCreatorTx = await factory.addMarketCreator(deployer.address);
  await addCreatorTx.wait();
  console.log("✅ Market creator added");

  // Save addresses
  const addresses = {
    usdc: usdcAddress,
    conditionalTokens: ctAddress,
    fpmmImplementation: fpmmImplAddress,
    factory: factoryAddress,
    router: routerAddress,
    accounts: {
      deployer: deployer.address,
      alice: alice.address,
      bob: bob.address,
      charlie: charlie.address,
      dave: dave.address
    }
  };

  fs.writeFileSync(
    "comprehensive-testing/addresses.json",
    JSON.stringify(addresses, null, 2)
  );
  console.log("\n💾 Addresses saved to comprehensive-testing/addresses.json");

  console.log("\n" + "=".repeat(70));
  console.log("✅ SETUP COMPLETE");
  console.log("=".repeat(70));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
