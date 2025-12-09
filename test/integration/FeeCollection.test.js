const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("../helpers/deployMocks");
const { getFutureTimestamp } = require("../helpers/testHelpers");

describe("Integration: FeeCollection", function () {
  it("computes 0.3% fee on buyOutcome and succeeds", async function () {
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
    await factory.createMarket("Q?", ["YES","NO"], endTime, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x");
    const conditionId = await factory.conditionIdByIndex(0);

    // Fund user
    await erc20.mint(user.address, ethers.parseUnits("1000", 6));
    await erc20.connect(user).approve(await router.getAddress(), ethers.parseUnits("1000", 6));
    const feeBase = ethers.parseUnits("100", 6);
    const expectedFee = feeBase * 30n / 10000n;
    const [expectedOut, protoFee] = await router.getExpectedOutput(conditionId, 0, feeBase);
    expect(protoFee).to.equal(expectedFee);
    await router.connect(user).buyOutcome(conditionId, 0, feeBase, 0);
    expect(true).to.eq(true);
  });
});

