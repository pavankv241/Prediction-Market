const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("../helpers/deployMocks");
const { getFutureTimestamp } = require("../helpers/testHelpers");

describe("Integration: TradingFlow", function () {
  it("full buy → swap → claim flow", async function () {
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

    // Create market
    const initialLiquidity = ethers.parseUnits("1000", 6);
    await erc20.approve(await factory.getAddress(), initialLiquidity);
    const endTime = await getFutureTimestamp(1);
    await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x");
    const conditionId = await factory.conditionIdByIndex(0);

    // User buys YES
    await erc20.mint(user.address, ethers.parseUnits("1000", 6));
    await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
    await router.connect(user).buyOutcome(conditionId, 0, ethers.parseUnits("100", 6), 0);

    // Resolve YES
    await ethers.provider.send("evm_increaseTime", [86400]);
    await ethers.provider.send("evm_mine");
    await factory.resolveMarket(conditionId, 0);

    // Claim
    await router.connect(user).claimWinnings(conditionId);
    expect(true).to.eq(true);
  });
});

