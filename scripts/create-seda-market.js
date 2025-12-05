const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  // Step 1: Register Oracle Program (hockey example)
  const oracleType = hre.ethers.id("hockey"); // keccak256("hockey")
  const fakeProgramId = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("hockey-oracle-program-v1"));

  console.log("\nRegistering Oracle Program...");
  console.log("Oracle Type:", oracleType);
  console.log("Program ID:", fakeProgramId);

  const registerTx = await sedaModule.registerDataProgram(oracleType, fakeProgramId);
  await registerTx.wait();
  console.log("✓ Oracle Program registered");

  // Step 2: Approve USDC
  const initialLiquidity = hre.ethers.parseUnits("10000", 6);
  console.log("\nApproving USDC for factory...");
  const approveTx = await usdc.approve(addresses.factory, initialLiquidity);
  await approveTx.wait();
  console.log("✓ USDC approved");

  // Step 3: Create SEDA-enabled market
  const question = "Toronto Maple Leafs vs Boston Bruins - Jan 15, 2025";
  const outcomes = ["Toronto Wins", "Boston Wins"];
  const endTime = Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60); // 1 week from now
  const initialOdds = [5500, 4500]; // 55% Toronto, 45% Boston

  // Oracle data: JSON string with API parameters
  const oracleDataJSON = JSON.stringify({
    api_url: "https://api-web.nhle.com/v1",
    game_id: "2024020123"
  });
  const oracleData = hre.ethers.toUtf8Bytes(oracleDataJSON);

  console.log("\nCreating SEDA-enabled market...");
  console.log("Question:", question);
  console.log("Outcomes:", outcomes);
  console.log("End Time:", new Date(endTime * 1000).toISOString());
  console.log("Oracle Type:", "hockey");
  console.log("Oracle Data:", oracleDataJSON);

  const tx = await factory.createMarket(
    question,
    outcomes,
    endTime,
    initialLiquidity,
    initialOdds,
    oracleType,
    oracleData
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
    console.log("\n✓ SEDA Market Created!");
    console.log("Condition ID:", parsed.args.conditionId);
    console.log("FPMM Address:", parsed.args.fpmm);

    // Save for later use
    const fs = require('fs');
    const marketInfo = {
      conditionId: parsed.args.conditionId,
      fpmm: parsed.args.fpmm,
      question: question,
      outcomes: outcomes,
      oracleType: "hockey",
      oracleData: oracleDataJSON
    };
    fs.writeFileSync('seda-market.json', JSON.stringify(marketInfo, null, 2));
    console.log("\nMarket info saved to seda-market.json");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
