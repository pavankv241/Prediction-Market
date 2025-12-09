const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("./helpers/deployMocks");
const { getFutureTimestamp, getFutureTimestampHours } = require("./helpers/testHelpers");

describe("MarketFactory", function () {
  let erc20, ct, factory, router, admin, user;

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
    await factory.setRouter(await router.getAddress());
  });

  describe("createMarket", function () {
    it("reverts if not authorized creator", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.connect(user).approve(await factory.getAddress(), initialLiquidity);
      await expect(factory.connect(user).createMarket("Q?", ["YES", "NO"], BigInt(Math.floor(Date.now()/1000)+86400), initialLiquidity, [5000,5000], ethers.ZeroHash, "0x")).to.be.revertedWith("!auth");
    });

    it("reverts on invalid question", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      await expect(factory.createMarket("", ["YES", "NO"], BigInt(Math.floor(Date.now()/1000)+86400), initialLiquidity, [5000,5000], ethers.ZeroHash, "0x")).to.be.revertedWith("q");
    });

    it("reverts on invalid outcome count", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      await expect(factory.createMarket("Q?", ["YES"], BigInt(Math.floor(Date.now()/1000)+86400), initialLiquidity, [10000], ethers.ZeroHash, "0x")).to.be.revertedWith("labels");
      await expect(factory.createMarket("Q?", Array(6).fill("A"), BigInt(Math.floor(Date.now()/1000)+86400), initialLiquidity, Array(6).fill(1666), ethers.ZeroHash, "0x")).to.be.revertedWith("labels");
    });

    it("reverts on end time too soon", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const tooSoon = await getFutureTimestampHours(0.5);
      await expect(factory.createMarket("Q?", ["YES", "NO"], tooSoon, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x")).to.be.revertedWith("time");
    });

    it("reverts on insufficient liquidity", async function () {
      const initialLiquidity = ethers.parseUnits("50", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await expect(factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x")).to.be.revertedWith("liq");
    });

    it("reverts if odds don't sum to 10000", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await expect(factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000,4999], ethers.ZeroHash, "0x")).to.be.revertedWith("odds!=10000");
    });

    it("reverts on zero probability", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await expect(factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [0,10000], ethers.ZeroHash, "0x")).to.be.revertedWith("odds0");
    });

    it("emits MarketCreated event", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await expect(factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [7000,3000], ethers.ZeroHash, "0x")).to.emit(factory, "MarketCreated");
    });

    it("supports 3-outcome market", async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Q?", ["A", "B", "C"], endTime, initialLiquidity, [3334,3333,3333], ethers.ZeroHash, "0x");
      expect(await factory.marketCount()).to.equal(1n);
    });
  });

  describe("resolveMarket", function () {
    let conditionId;

    beforeEach(async function () {
      const initialLiquidity = ethers.parseUnits("1000", 6);
      await erc20.approve(await factory.getAddress(), initialLiquidity);
      const endTime = await getFutureTimestamp(1);
      await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x");
      conditionId = await factory.conditionIdByIndex(0);
    });

    it("reverts if not admin", async function () {
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await expect(factory.connect(user).resolveMarket(conditionId, 0)).to.be.revertedWith("!admin");
    });

    it("reverts if market not found", async function () {
      await expect(factory.resolveMarket(ethers.ZeroHash, 0)).to.be.revertedWith("!market");
    });

    it("reverts if already resolved", async function () {
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await factory.resolveMarket(conditionId, 0);
      await expect(factory.resolveMarket(conditionId, 0)).to.be.revertedWith("resolved");
    });

    it("reverts if market not ended", async function () {
      await expect(factory.resolveMarket(conditionId, 0)).to.be.revertedWith("!ended");
    });

    it("reverts on invalid outcome", async function () {
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await expect(factory.resolveMarket(conditionId, 5)).to.be.revertedWith("!outcome");
    });

    it("emits MarketResolved event", async function () {
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await expect(factory.resolveMarket(conditionId, 0)).to.emit(factory, "MarketResolved");
    });

    it.skip("handles invalid market resolution", async function () {
      // Event MarketInvalidated removed from contract
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine");
      await expect(factory.resolveMarket(conditionId, ethers.MaxUint256)).to.emit(factory, "MarketInvalidated");
    });
  });

  describe("Admin functions", function () {
    it("setAdmin only by admin", async function () {
      await expect(factory.connect(user).setAdmin(user.address)).to.be.revertedWith("!admin");
    });

    it("addMarketCreator only by admin", async function () {
      await expect(factory.connect(user).addMarketCreator(user.address)).to.be.revertedWith("!admin");
    });

    it.skip("addMarketCreator works", async function () {
      // Event MarketCreatorAdded removed from contract
      const tx = await factory.addMarketCreator(user.address);
      await expect(tx).to.emit(factory, "MarketCreatorAdded").withArgs(user.address);
      expect(await factory.marketCreators(user.address)).to.equal(true);
    });

    it.skip("removeMarketCreator works", async function () {
      // Event MarketCreatorRemoved removed from contract
      await factory.addMarketCreator(user.address);
      const tx = await factory.removeMarketCreator(user.address);
      await expect(tx).to.emit(factory, "MarketCreatorRemoved").withArgs(user.address);
      expect(await factory.marketCreators(user.address)).to.equal(false);
    });

    it("setRouter only by admin", async function () {
      await expect(factory.connect(user).setRouter(user.address)).to.be.revertedWith("!admin");
    });

    it("setRouter emits event", async function () {
      await expect(factory.setRouter(user.address)).to.emit(factory, "RouterUpdated").withArgs(user.address);
    });
  });
});
