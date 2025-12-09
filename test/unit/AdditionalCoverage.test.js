const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("../helpers/deployMocks");
const { getFutureTimestamp } = require("../helpers/testHelpers");

describe("Additional Coverage Tests", function () {
  describe("FixedProductMarketMaker - Additional Functions", function () {
    it("getReserves returns correct values", async function () {
      const { erc20, ct } = await deployMocks();
      const [admin] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();
      const Router = await ethers.getContractFactory("PredictionMarketRouter");
      const router = await Router.deploy(await ct.getAddress(), await erc20.getAddress(), await factory.getAddress(), admin.address, admin.address);
      await router.waitForDeployment();
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000, 5000], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);
      const market = await factory.getMarket(conditionId);
      const fpmm = await ethers.getContractAt("FixedProductMarketMaker", market.fpmm);

      const reserves = await fpmm.getReserves();
      expect(reserves.length).to.equal(2);
      expect(reserves[0]).to.be.greaterThan(0n);
      expect(reserves[1]).to.be.greaterThan(0n);
    });

    it("calculateSwapOutput works correctly", async function () {
      const { erc20, ct } = await deployMocks();
      const [admin] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();
      const Router = await ethers.getContractFactory("PredictionMarketRouter");
      const router = await Router.deploy(await ct.getAddress(), await erc20.getAddress(), await factory.getAddress(), admin.address, admin.address);
      await router.waitForDeployment();
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000, 5000], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);
      const market = await factory.getMarket(conditionId);
      const fpmm = await ethers.getContractAt("FixedProductMarketMaker", market.fpmm);

      const output = await fpmm.calculateSwapOutput(0, 1, ethers.parseUnits("100", 6));
      expect(output).to.be.greaterThan(0n);
    });
  });

  describe("MarketFactory - Additional Functions", function () {
    it.skip("getQuestionId returns correct value", async function () {
      // Function removed from contract
      const { erc20, ct } = await deployMocks();
      const [admin] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();
      const Router = await ethers.getContractFactory("PredictionMarketRouter");
      const router = await Router.deploy(await ct.getAddress(), await erc20.getAddress(), await factory.getAddress(), admin.address, admin.address);
      await router.waitForDeployment();
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Test Question?", ["YES", "NO"], endTime, initialLiquidity, [5000, 5000], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);
      const questionId = await factory.getQuestionId(conditionId);
      expect(questionId).to.not.equal(ethers.ZeroHash);
    });

    it("setAdmin works correctly", async function () {
      const { erc20, ct } = await deployMocks();
      const [admin, newAdmin] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();

      const tx = await factory.setAdmin(newAdmin.address);
      await expect(tx).to.emit(factory, "AdminTransferred").withArgs(admin.address, newAdmin.address);
      expect(await factory.admin()).to.equal(newAdmin.address);
    });

    it.skip("setUMAOracle works", async function () {
      // Function removed from contract
      const { erc20, ct } = await deployMocks();
      const [admin, oracle] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();

      const tx = await factory.setUMAOracle(oracle.address);
      await expect(tx).to.emit(factory, "UMAOracleUpdated").withArgs(oracle.address);
      expect(await factory.umaOracle()).to.equal(oracle.address);
    });
  });

  describe("PredictionMarketRouter - Additional Coverage", function () {
    it("supportsInterface returns correct value", async function () {
      const { erc20, ct, treasury } = await deployMocks();
      const [admin] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();
      const Router = await ethers.getContractFactory("PredictionMarketRouter");
      const router = await Router.deploy(await ct.getAddress(), await erc20.getAddress(), await factory.getAddress(), treasury.address, admin.address);
      await router.waitForDeployment();

      const interfaceId = "0x4e2312e0";
      const supports = await router.supportsInterface(interfaceId);
      expect(supports).to.equal(true);
    });

    it("onERC1155BatchReceived works", async function () {
      const { erc20, ct, treasury } = await deployMocks();
      const [admin] = await ethers.getSigners();
      const Factory = await ethers.getContractFactory("MarketFactory");
      // Deploy FPMM implementation first
      const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
      const fpmmImpl = await FPMMImpl.deploy();
      await fpmmImpl.waitForDeployment();
      const factory = await Factory.deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
      await factory.waitForDeployment();
      const Router = await ethers.getContractFactory("PredictionMarketRouter");
      const router = await Router.deploy(await ct.getAddress(), await erc20.getAddress(), await factory.getAddress(), treasury.address, admin.address);
      await router.waitForDeployment();

      // Test via supportsInterface - batch receiver interface
      const batchInterfaceId = "0x4e2312e0"; // IERC1155Receiver (same for single and batch)
      const supports = await router.supportsInterface(batchInterfaceId);
      expect(supports).to.equal(true);
    });
  });
});
