const hre = require("hardhat");
const fs = require("fs");

async function main() {
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  console.log("================================================================");
  console.log("Requesting SEDA Oracle Resolution (Arbitrum Sepolia)");
  console.log("================================================================");
  console.log("Condition ID:", marketInfo.conditionId);
  console.log("Oracle Type:", marketInfo.oracleType);
  console.log("Game ID:", JSON.parse(marketInfo.oracleData).game_id);

  const oracleType = hre.ethers.id(marketInfo.oracleType);

  // Skip all view calls — they fail on Arbitrum Sepolia testnet
  // We assume market is ended and no request exists (user confirmed)

  // Try multiple fee levels
  const feeOptions = [
    hre.ethers.parseEther("0.001"),
    hre.ethers.parseEther("0.01"),
    hre.ethers.parseEther("0.05"),
    hre.ethers.parseEther("0.1")
  ];

  let tx;
  let successfulFee = null;

  for (const fee of feeOptions) {
    console.log(`\nTrying with fee: ${hre.ethers.formatEther(fee)} ETH`);

    try {
      tx = await sedaModule.requestResolution(
        marketInfo.conditionId,
        oracleType,
        marketInfo.oracleData,
        { value: fee }
      );

      successfulFee = fee;
      console.log("[OK] Request submitted successfully!");
      break;
    } catch (error) {
      console.log("[FAIL] Failed with this fee");
      if (error.data) {
        console.log("  Raw error data:", error.data);
      }
    }
  }

  if (!tx) {
    console.error("\n[ERROR] All fee attempts failed");
    console.error("Try increasing fee or lowering gas limits in contract");
    process.exit(1);
  }

  console.log(`\nSubmitted with fee: ${hre.ethers.formatEther(successfulFee)} ETH`);
  const receipt = await tx.wait();
  console.log("Transaction confirmed:", receipt.hash);
  console.log("View on Arbiscan: https://sepolia.arbiscan.io/tx/" + receipt.hash);

  // Parse event (robust)
  const event = receipt.logs.find(log => {
    try {
      const parsed = sedaModule.interface.parseLog(log);
      return parsed.name === "ResolutionRequested";
    } catch {
      return false;
    }
  });

  if (event) {
    const parsed = sedaModule.interface.parseLog(event);
    console.log("\n[SUCCESS] SEDA Resolution Requested!");
    console.log("Request ID:", parsed.args.requestId);

    marketInfo.sedaRequestId = parsed.args.requestId.toString();
    fs.writeFileSync("seda-market.json", JSON.stringify(marketInfo, null, 2));
    console.log("\nRequest ID saved");

    console.log("\nNext:");
    console.log("1. Wait 20–60 seconds");
    console.log("2. Run: npx hardhat run scripts/seda-fulfill-resolution.js --network arbitrumSepolia");
  } else {
    console.log("\nMarket created but event not parsed — check Arbiscan");
  }
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});