const hre = require("hardhat");
const fs = require("fs");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deployer:", deployer.address);

  const addresses = require("../addresses.json");

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Approve liquidity
  const initialLiquidity = hre.ethers.parseUnits("10000", 6);
  console.log("\nApproving USDC...");
  await (await usdc.approve(addresses.factory, initialLiquidity * 10n)).wait();
  console.log("[OK] Approved");

  // New hockey match
  const question = "Toronto Maple Leafs vs Ottawa Senators - Who wins? (5-min test)";
  const outcomes = ["Leafs Win", "Senators Win"];

  // Allow immediate testing: use MIN_DURATION or set to past/present
  // For immediate testing, set endTime to current time or 1 minute ago
  // For normal flow, use: Math.floor(Date.now() / 1000) + 600 (10 minutes)
  const immediateTest = process.env.IMMEDIATE_TEST === "true";
  const endTime = immediateTest 
    ? Math.floor(Date.now() / 1000) - 60 // 1 minute ago (already ended)
    : Math.floor(Date.now() / 1000) + 600; // 10 minutes from now
  console.log("Market ends at:", new Date(endTime * 1000).toLocaleString());
  if (immediateTest) {
    console.log("WARNING: IMMEDIATE TEST MODE: Market already ended (ready for resolution)");
  }

  const initialOdds = [6000, 4000]; // 60% Leafs, 40% Senators

  const oracleType = hre.ethers.id("hockey");

  // Completed game: Leafs won 4-3 vs Senators on Oct 15, 2022
  const oracleDataJSON = JSON.stringify({
    api_url: "https://api-web.nhle.com/v1",
    game_id: "2022020085"
  });
  const oracleData = hre.ethers.toUtf8Bytes(oracleDataJSON);

  console.log("\nCreating new 5-minute hockey market...");
  console.log("Question:", question);
  console.log("Game ID: 2022020085 (Leafs won 4-3)");

  const tx = await factory.createMarket(
    question,
    outcomes,
    endTime,
    initialLiquidity,
    initialOdds,
    oracleType,
    oracleData
  );

  console.log("Transaction submitted:", tx.hash);
  const receipt = await tx.wait();

  // Parse the MarketCreated event (robust method)
  const event = receipt.logs.find(log => {
    try {
      const parsed = factory.interface.parseLog(log);
      return parsed && parsed.name === 'MarketCreated';
    } catch {
      return false;
    }
  });

  if (!event) {
    console.log("\nMarket created but event not parsed");
    console.log("View tx: https://sepolia.arbiscan.io/tx/" + tx.hash);
    console.log("Total logs:", receipt.logs.length);
    return;
  }

  const parsed = factory.interface.parseLog(event);

  console.log("\n[SUCCESS] New 5-minute market created!");
  console.log("Condition ID:", parsed.args.conditionId);
  console.log("View tx: https://sepolia.arbiscan.io/tx/" + tx.hash);

  const marketInfo = {
    conditionId: parsed.args.conditionId.toString(),
    question,
    outcomes,
    endTime,
    oracleType: "hockey",
    oracleData: oracleDataJSON,
    txHash: tx.hash
  };

  fs.writeFileSync("seda-market.json", JSON.stringify(marketInfo, null, 2));
  console.log("\nSaved to seda-market.json");

  console.log("\nFlow:");
  console.log("1. Buy tokens now");
  console.log("2. Wait 5 minutes");
  console.log("3. Request resolution (0.001 ETH)");
  console.log("4. Fulfill → Leafs Win (real result)");
  console.log("5. Claim profit");
}

main().catch(console.error);