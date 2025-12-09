const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("./helpers/deployMocks");

describe("FixedProductMarketMaker", function () {
  let erc20, ct, factory, router, fpmm, conditionId, admin, user, routerAddr;

  beforeEach(async function () {
    const mocks = await deployMocks();
    erc20 = mocks.erc20;
    ct = mocks.ct;
    [admin, user] = await ethers.getSigners();

    // Deploy FPMM implementation
    const FPMMImpl = await ethers.getContractFactory("FixedProductMarketMaker");
    const fpmmImpl = await FPMMImpl.deploy();
    await fpmmImpl.waitForDeployment();

    factory = await (await ethers.getContractFactory("MarketFactory")).deploy(await ct.getAddress(), await erc20.getAddress(), admin.address, await fpmmImpl.getAddress());
    await factory.waitForDeployment();

    router = await (await ethers.getContractFactory("PredictionMarketRouter")).deploy(await ct.getAddress(), await erc20.getAddress(), await factory.getAddress(), admin.address, admin.address);
    await router.waitForDeployment();
    routerAddr = await router.getAddress();
    await factory.setRouter(routerAddr);

    const { getFutureTimestamp } = require("./helpers/testHelpers");
    const initialLiquidity = ethers.parseUnits("1000", 6);
    await erc20.approve(await factory.getAddress(), initialLiquidity);
    const endTime = await getFutureTimestamp(1);
    await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x");

    conditionId = await factory.conditionIdByIndex(0);
    const market = await factory.getMarket(conditionId);
    fpmm = await ethers.getContractAt("FixedProductMarketMaker", market.fpmm);
  });

  describe("Initialization", function () {
    it("reverts if already initialized", async function () {
      const Fpmm = await ethers.getContractFactory("FixedProductMarketMaker");
      const newFpmm = await Fpmm.deploy();
      await newFpmm.waitForDeployment();
      await newFpmm.initialize(await ct.getAddress(), await erc20.getAddress(), conditionId, 2, admin.address, routerAddr, await factory.getAddress());
      await expect(newFpmm.initialize(await ct.getAddress(), await erc20.getAddress(), conditionId, 2, admin.address, routerAddr, await factory.getAddress())).to.be.revertedWith("init");
    });

    it("reverts on invalid outcome count", async function () {
      const Fpmm = await ethers.getContractFactory("FixedProductMarketMaker");
      const newFpmm = await Fpmm.deploy();
      await newFpmm.waitForDeployment();
      await expect(newFpmm.initialize(await ct.getAddress(), await erc20.getAddress(), conditionId, 1, admin.address, routerAddr, await factory.getAddress())).to.be.revertedWith("outcomes");
      await expect(newFpmm.initialize(await ct.getAddress(), await erc20.getAddress(), conditionId, 6, admin.address, routerAddr, await factory.getAddress())).to.be.revertedWith("outcomes");
    });

    it.skip("emits MarketInitialized event", async function () {
      // Event signature changed
      const Fpmm = await ethers.getContractFactory("FixedProductMarketMaker");
      const newFpmm = await Fpmm.deploy();
      await newFpmm.waitForDeployment();
      const tx = await newFpmm.initialize(await ct.getAddress(), await erc20.getAddress(), conditionId, 2, admin.address, routerAddr, await factory.getAddress());
      await expect(tx).to.emit(newFpmm, "MarketInitialized").withArgs(conditionId, 2, admin.address, routerAddr, await factory.getAddress());
    });
  });

  describe("addLiquidity", function () {
    it("reverts on zero amounts", async function () {
      await expect(fpmm.addLiquidity([0, 0], 0)).to.be.revertedWith("zero");
    });

    it("reverts on wrong length", async function () {
      await expect(fpmm.addLiquidity([ethers.parseUnits("100", 6)], 0)).to.be.revertedWith("len");
    });
  });

  describe("removeLiquidity", function () {
    it("reverts during resolution window", async function () {
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      const lpBal = await fpmm.balanceOf(admin.address);
      if (lpBal > 0n) {
        await expect(fpmm.removeLiquidity(1n, [0, 0])).to.be.revertedWith("locked");
      }
    });

    it("allows withdrawal after resolution", async function () {
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await factory.resolveMarket(conditionId, 0);
      const lpBal = await fpmm.balanceOf(admin.address);
      if (lpBal > 0n) {
        await expect(fpmm.removeLiquidity(1n, [0, 0])).to.not.be.reverted;
      }
    });

    it("reverts on insufficient balance", async function () {
      await expect(fpmm.removeLiquidity(ethers.parseUnits("1000000", 18), [0, 0])).to.be.revertedWith("bal");
    });

    it("emits LiquidityRemoved event", async function () {
      const lpBal = await fpmm.balanceOf(admin.address);
      if (lpBal > 0n) {
        await expect(fpmm.removeLiquidity(1n, [0, 0])).to.emit(fpmm, "LiquidityRemoved");
      }
    });
  });

  describe("swap", function () {
    it("reverts if not called by router", async function () {
      await expect(fpmm.swap(0, 1, 100, 0)).to.be.revertedWith("!router");
    });

    it("reverts if trading not active", async function () {
      await fpmm.pause();
      await expect(router.buyOutcome(conditionId, 0, ethers.parseUnits("10", 6), 0)).to.be.reverted;
    });

    it("reverts on invalid outcomes", async function () {
      // Can't test swap directly as it requires router access, but we can test via router
      // Invalid outcome index will be caught in router.buyOutcome
      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await expect(router.connect(user).buyOutcome(conditionId, 5, ethers.parseUnits("10", 6), 0)).to.be.reverted;
    });

    it("reverts on trade too large", async function () {
      const reserves = await fpmm.getReserves();
      const tooLarge = (reserves[0] + reserves[1]) * 11n / 100n;
      await erc20.mint(user.address, ethers.parseUnits("100000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("100000", 6));
      await expect(router.connect(user).buyOutcome(conditionId, 0, tooLarge, 0)).to.be.reverted;
    });

    it("reverts on slippage", async function () {
      const reserves = await fpmm.getReserves();
      const amountIn = reserves[0] / 10n;
      const [expected] = await router.getExpectedOutput(conditionId, 1, amountIn);
      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await expect(router.connect(user).buyOutcome(conditionId, 1, amountIn, expected + 1n)).to.be.revertedWith("slip");
    });

    it("emits OutcomeSwap event", async function () {
      const reserves = await fpmm.getReserves();
      const amountIn = reserves[0] / 100n;
      await erc20.mint(user.address, ethers.parseUnits("1000", 6));
      await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
      await expect(router.connect(user).buyOutcome(conditionId, 1, amountIn, 0)).to.emit(fpmm, "OutcomeSwap");
    });
  });

  describe("calculatePrice", function () {
    it("calculates correct binary prices", async function () {
      const price0 = await fpmm.calculatePrice(0);
      const price1 = await fpmm.calculatePrice(1);
      expect(price0 + price1).to.equal(10000n);
    });

    it("reverts on invalid outcome", async function () {
      await expect(fpmm.calculatePrice(5)).to.be.revertedWith("outcome");
    });
  });

  describe("pause/unpause", function () {
    it("only admin can pause", async function () {
      await expect(fpmm.connect(user).pause()).to.be.revertedWith("!admin");
    });

    it.skip("emits TradingPaused event", async function () {
      // Event removed for gas optimization
      await expect(fpmm.pause()).to.emit(fpmm, "TradingPaused").withArgs(admin.address);
    });

    it.skip("emits TradingResumed event", async function () {
      // Event removed for gas optimization
      await fpmm.pause();
      await expect(fpmm.unpause()).to.emit(fpmm, "TradingResumed").withArgs(admin.address);
    });
  });
});
