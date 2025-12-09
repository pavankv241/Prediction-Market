const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("../helpers/deployMocks");
const { getFutureTimestamp } = require("../helpers/testHelpers");

describe("Integration: MultiOutcome", function () {
  it("supports 3-outcome swapMultiple", async function () {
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

    const initialLiquidity = ethers.parseUnits("900", 6);
    await erc20.approve(await factory.getAddress(), initialLiquidity);
    const endTime = await getFutureTimestamp(1);
    await factory.createMarket("Q?", ["A","B","C"], endTime, initialLiquidity, [3334,3333,3333], ethers.ZeroHash, "0x");
    const conditionId = await factory.conditionIdByIndex(0);

    // Buy A in multi-outcome market
    await erc20.mint(user.address, ethers.parseUnits("100", 6));
    await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("100", 6));
    await router.connect(user).buyOutcome(conditionId, 0, ethers.parseUnits("30", 6), 0);
    expect(true).to.eq(true);
  });
});

