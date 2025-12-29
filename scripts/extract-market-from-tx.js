/**
 * Extract market info from a transaction hash
 * Usage: TX_HASH=0x... npx hardhat run scripts/extract-market-from-tx.js --network arbitrumSepolia
 */

const hre = require("hardhat");
const fs = require("fs");

async function main() {
  const txHash = process.env.TX_HASH || "0xbd6e9688c3ac5ed3fd8b2813bff2da276eac62d26b2a28c021c79a34c5ecd7ce";
  const addresses = require("../addresses.json");

  console.log("Fetching transaction:", txHash);
  const receipt = await hre.ethers.provider.getTransactionReceipt(txHash);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Parse MarketCreated event
  const event = receipt.logs.find(log => {
    try {
      const parsed = factory.interface.parseLog(log);
      return parsed && parsed.name === 'MarketCreated';
    } catch {
      return false;
    }
  });

  if (!event) {
    console.error("MarketCreated event not found in transaction");
    console.log("Total logs:", receipt.logs.length);
    process.exit(1);
  }

  const parsed = factory.interface.parseLog(event);
  const conditionId = parsed.args.conditionId;
  const fpmm = parsed.args.fpmm;

  // Get market details
  const market = await factory.getMarket(conditionId);
  const question = await factory.marketQuestions(conditionId);
  const oracleData = await factory.getOracleData(conditionId);

  // Get outcome labels
  const outcomes = [];
  for (let i = 0; i < market.outcomeCount; i++) {
    outcomes.push(await factory.outcomeLabels(conditionId, i));
  }

  const marketInfo = {
    conditionId: conditionId.toString(),
    fpmm: fpmm.toString(),
    question: question,
    outcomes: outcomes,
    endTime: Number(market.endTime),
    oracleType: market.oracleType === hre.ethers.ZeroHash ? "admin" : "hockey",
    oracleData: oracleData.length > 0 ? hre.ethers.toUtf8String(oracleData) : "",
    txHash: txHash
  };

  fs.writeFileSync("seda-market.json", JSON.stringify(marketInfo, null, 2));

  console.log("\n[SUCCESS] Market info extracted!");
  console.log("Condition ID:", marketInfo.conditionId);
  console.log("FPMM:", marketInfo.fpmm);
  console.log("Question:", marketInfo.question);
  console.log("Outcomes:", marketInfo.outcomes);
  console.log("\nSaved to seda-market.json");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

