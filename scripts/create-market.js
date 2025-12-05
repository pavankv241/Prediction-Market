const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Step 1: Approve USDC for factory (10,000 USDC for initial liquidity)
  const initialLiquidity = hre.ethers.parseUnits("10000", 6);
  console.log("Approving USDC for factory...");
  const approveTx = await usdc.approve(addresses.factory, initialLiquidity);
  await approveTx.wait();
  console.log("✓ USDC approved");

  // Step 2: Create market
  const question = "Will Bitcoin reach $100k by end of 2025?";
  const outcomes = ["YES", "NO"];
  const endTime = Math.floor(Date.now() / 1000) + (365 * 24 * 60 * 60); // 1 year from now
  const initialOdds = [5000, 5000]; // 50-50 odds (in basis points)

  console.log("\nCreating market...");
  console.log("Question:", question);
  console.log("Outcomes:", outcomes);
  console.log("End Time:", new Date(endTime * 1000).toISOString());
  console.log("Initial Liquidity:", hre.ethers.formatUnits(initialLiquidity, 6), "USDC");
  console.log("Initial Odds:", initialOdds.map(o => o/100 + "%"));

  // Oracle parameters (empty for admin-only resolution, or specify for SEDA)
  const oracleType = hre.ethers.ZeroHash; // bytes32(0) = admin resolution
  const oracleData = "0x"; // empty = no oracle data

  const tx = await factory.createMarket(
    question,
    outcomes,
    endTime,
    initialLiquidity,
    initialOdds,
    oracleType,    // NEW: Oracle type
    oracleData     // NEW: Oracle data
  );

  const receipt = await tx.wait();

  // Parse the MarketCreated event
  const event = receipt.logs.find(log => {
    try {
      const parsed = factory.interface.parseLog(log);
      return parsed.name === 'MarketCreated';
    } catch {
      return false;
    }
  });

  if (event) {
    const parsed = factory.interface.parseLog(event);
    console.log("\n✓ Market Created!");
    console.log("Condition ID:", parsed.args.conditionId);
    console.log("FPMM Address:", parsed.args.fpmm);

    // Save for later use
    const fs = require('fs');
    const marketInfo = {
      conditionId: parsed.args.conditionId,
      fpmm: parsed.args.fpmm,
      question: question,
      outcomes: outcomes
    };
    fs.writeFileSync('market.json', JSON.stringify(marketInfo, null, 2));
    console.log("\nMarket info saved to market.json");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
