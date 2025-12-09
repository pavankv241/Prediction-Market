const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployMocks } = require("../helpers/deployMocks");
const { getFutureTimestampHours } = require("../helpers/testHelpers");

describe("Integration: LPWithdrawalLock", function () {
  it("blocks removeLiquidity during resolution window", async function () {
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

    // Create market with short endTime
    const initialLiquidity = ethers.parseUnits("1000", 6);
    await erc20.approve(await factory.getAddress(), initialLiquidity);
    const endTime = await getFutureTimestampHours(2);
    await factory.createMarket("Q?", ["YES", "NO"], endTime, initialLiquidity, [5000,5000], ethers.ZeroHash, "0x");
    const conditionId = await factory.conditionIdByIndex(0);
    const market = await factory.getMarket(conditionId);
    const fpmm = await ethers.getContractAt("FixedProductMarketMaker", market.fpmm);

    // After endTime but before resolved, removal should revert
    await ethers.provider.send("evm_increaseTime", [8000]);
    await ethers.provider.send("evm_mine");
    const lpBal = await (await ethers.getContractAt("ERC20", market.fpmm)).balanceOf(admin.address);
    await expect(fpmm.connect(admin).removeLiquidity(lpBal > 0n ? 1n : 0n, [0,0])).to.be.revertedWith("locked");
  });
});

