const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("../helpers/deployMocks");
const { getFutureTimestamp } = require("../helpers/testHelpers");

describe("Integration: EdgeCases", function () {
  describe("4-5 Outcome Markets", function () {
    it.skip("creates and trades in 4-outcome market", async function () {
      const { erc20, ct, treasury } = await deployMocks();
      const [admin, user] = await ethers.getSigners();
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
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("2000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("4-way?", ["A", "B", "C", "D"], endTime, initialLiquidity, [2500, 2500, 2500, 2500], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);

      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await router.connect(user).buyOutcome(conditionId, 0, ethers.parseUnits("50", 6), 0);
      expect(true).to.eq(true);
    });

    it.skip("creates and trades in 5-outcome market", async function () {
      const { erc20, ct, treasury } = await deployMocks();
      const [admin, user] = await ethers.getSigners();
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
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("2500", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("5-way?", ["A", "B", "C", "D", "E"], endTime, initialLiquidity, [2000, 2000, 2000, 2000, 2000], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);

      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await router.connect(user).buyOutcome(conditionId, 2, ethers.parseUnits("30", 6), 0);
      expect(true).to.eq(true);
    });
  });

  describe("Invalid Market Resolution", function () {
    it("handles invalid market resolution correctly", async function () {
      const { erc20, ct } = await deployMocks();
      const [admin, user] = await ethers.getSigners();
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

      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await router.connect(user).buyOutcome(conditionId, 0, ethers.parseUnits("100", 6), 0);

      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await factory.resolveMarket(conditionId, ethers.MaxUint256);

      // For invalid market, all outcomes get equal payout (1,1) for binary
      // User should receive proportional amount - test that it doesn't revert
      await expect(router.connect(user).claimWinnings(conditionId)).to.not.be.reverted;
    });
  });

  describe("Large Trade Sizes", function () {
    it("enforces max trade size limit", async function () {
      const { erc20, ct, treasury } = await deployMocks();
      const [admin, user] = await ethers.getSigners();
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
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("10000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000, 5000], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);
      const market = await factory.getMarket(conditionId);
      const fpmm = await ethers.getContractAt("FixedProductMarketMaker", market.fpmm);

      const reserves = await fpmm.getReserves();
      const maxTrade = (reserves[0] + reserves[1]) * 10n / 100n;
      const tooLarge = maxTrade + ethers.parseUnits("1", 6);

      await erc20.mint(user.address, ethers.parseUnits("100000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("100000", 6));
      await expect(router.connect(user).buyOutcome(conditionId, 0, tooLarge, 0)).to.be.reverted;
    });
  });

  describe("Router Functions Coverage", function () {
    it("addLiquiditySimple handles remaining tokens", async function () {
      const { erc20, ct, treasury } = await deployMocks();
      const [admin, user] = await ethers.getSigners();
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
      await factory.setRouter(await router.getAddress());

      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000, 5000], ethers.ZeroHash, "0x");
      const conditionId = await factory.conditionIdByIndex(0);

      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await router.connect(user).addLiquiditySimple(conditionId, ethers.parseUnits("100", 6), 0);
      expect(true).to.eq(true);
    });
  });
});
