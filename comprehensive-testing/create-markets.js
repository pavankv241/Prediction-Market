const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("=".repeat(70));
  console.log("🏪 CREATING MARKETS");
  console.log("=".repeat(70));
  console.log();

  const [deployer] = await hre.ethers.getSigners();
  const addresses = JSON.parse(fs.readFileSync("comprehensive-testing/addresses.json"));

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.usdc);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const markets = [];

  // Market 1: 2-outcome market (Binary)
  console.log("📊 Market 1: Binary Market (YES/NO)");
  const market1Question = "Will ETH reach $5000 by end of year?";
  const market1Outcomes = ["YES", "NO"];
  const market1EndTime = Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60); // 30 days
  const market1Liquidity = hre.ethers.parseUnits("40000", 6);
  const market1Odds = [6000, 4000]; // 60-40

  console.log("  Question:", market1Question);
  console.log("  Outcomes:", market1Outcomes);
  console.log("  Initial Liquidity:", hre.ethers.formatUnits(market1Liquidity, 6));
  console.log("  Initial Odds: 60% / 40%");

  let approveTx = await usdc.approve(addresses.factory, market1Liquidity);
  await approveTx.wait();

  let createTx = await factory.createMarket(
    market1Question,
    market1Outcomes,
    market1EndTime,
    market1Liquidity,
    market1Odds
  );
  let receipt = await createTx.wait();

  let event = receipt.logs.find(log => {
    try {
      return factory.interface.parseLog(log).name === 'MarketCreated';
    } catch { return false; }
  });

  const market1 = {
    question: market1Question,
    outcomes: market1Outcomes,
    conditionId: factory.interface.parseLog(event).args.conditionId,
    fpmm: factory.interface.parseLog(event).args.fpmm,
    endTime: market1EndTime,
    outcomeCount: 2
  };
  markets.push(market1);

  console.log("  ✅ Created - Condition ID:", market1.conditionId);
  console.log("  ✅ FPMM:", market1.fpmm);
  console.log();

  // Market 2: 3-outcome market
  console.log("📊 Market 2: Three-way Market");
  const market2Question = "Who will win the championship?";
  const market2Outcomes = ["TEAM_A", "TEAM_B", "TEAM_C"];
  const market2EndTime = Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60); // 30 days
  const market2Liquidity = hre.ethers.parseUnits("40000", 6);
  const market2Odds = [5000, 3000, 2000]; // 50-30-20

  console.log("  Question:", market2Question);
  console.log("  Outcomes:", market2Outcomes);
  console.log("  Initial Liquidity:", hre.ethers.formatUnits(market2Liquidity, 6));
  console.log("  Initial Odds: 50% / 30% / 20%");

  approveTx = await usdc.approve(addresses.factory, market2Liquidity);
  await approveTx.wait();

  createTx = await factory.createMarket(
    market2Question,
    market2Outcomes,
    market2EndTime,
    market2Liquidity,
    market2Odds
  );
  receipt = await createTx.wait();

  event = receipt.logs.find(log => {
    try {
      return factory.interface.parseLog(log).name === 'MarketCreated';
    } catch { return false; }
  });

  const market2 = {
    question: market2Question,
    outcomes: market2Outcomes,
    conditionId: factory.interface.parseLog(event).args.conditionId,
    fpmm: factory.interface.parseLog(event).args.fpmm,
    endTime: market2EndTime,
    outcomeCount: 3
  };
  markets.push(market2);

  console.log("  ✅ Created - Condition ID:", market2.conditionId);
  console.log("  ✅ FPMM:", market2.fpmm);
  console.log();

  // Save markets
  fs.writeFileSync(
    "comprehensive-testing/markets.json",
    JSON.stringify(markets, null, 2)
  );

  console.log("=".repeat(70));
  console.log("✅ MARKETS CREATED");
  console.log("=".repeat(70));
  console.log(`\n💾 Markets saved to comprehensive-testing/markets.json`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
