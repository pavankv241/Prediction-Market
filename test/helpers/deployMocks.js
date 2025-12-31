const { ethers, upgrades } = require("hardhat");

async function deployMocks() {
  const [deployer, a, b] = await ethers.getSigners();
  const CT = await ethers.getContractFactory("MockConditionalTokens");
  const ct = await CT.deploy();
  await ct.waitForDeployment();
  const Collateral = await ethers.getContractFactory("MockERC20");
  const erc20 = await Collateral.deploy("MockUSDC", "USDC", 6);
  await erc20.waitForDeployment();
  const oneM = ethers.parseUnits("1000000", 6);
  await (await erc20.mint(deployer.address, oneM)).wait();
  await (await erc20.mint(a.address, oneM)).wait();
  await (await erc20.mint(b.address, oneM)).wait();
  return { ct, erc20, treasury: a };
}

async function deployFullSystem() {
  const [admin, user, treasury] = await ethers.getSigners();

  // Deploy mocks
  const CT = await ethers.getContractFactory("MockConditionalTokens");
  const ct = await CT.deploy();
  await ct.waitForDeployment();

  const Collateral = await ethers.getContractFactory("MockERC20");
  const erc20 = await Collateral.deploy("MockUSDC", "USDC", 6);
  await erc20.waitForDeployment();

  // Mint tokens
  const oneM = ethers.parseUnits("1000000", 6);
  await (await erc20.mint(admin.address, oneM)).wait();
  await (await erc20.mint(user.address, oneM)).wait();
  await (await erc20.mint(treasury.address, oneM)).wait();

  // Deploy FPMM implementation
  const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
  const fpmmImpl = await FPMMImpl.deploy();
  await fpmmImpl.waitForDeployment();

  // Deploy Factory proxy with FPMM implementation (UUPS upgradeable)
  const Factory = await ethers.getContractFactory("MarketFactory");
  const factory = await upgrades.deployProxy(
    Factory,
    [
      await ct.getAddress(),
      await erc20.getAddress(),
      admin.address,
      await fpmmImpl.getAddress(),
    ],
    { kind: "uups" }
  );
  await factory.waitForDeployment();

  // Deploy Router proxy (UUPS upgradeable)
  const Router = await ethers.getContractFactory("PredictionMarketRouter");
  const router = await upgrades.deployProxy(
    Router,
    [
      await ct.getAddress(),
      await erc20.getAddress(),
      await factory.getAddress(),
      treasury.address,
      admin.address,
    ],
    { kind: "uups" }
  );
  await router.waitForDeployment();

  // Set router in factory
  await factory.setRouter(await router.getAddress());

  return {
    ct,
    erc20,
    factory,
    router,
    fpmmImpl,
    admin,
    user,
    treasury
  };
}

module.exports = { deployMocks, deployFullSystem };
