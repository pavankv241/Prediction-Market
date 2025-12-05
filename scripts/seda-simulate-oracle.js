const hre = require("hardhat");

async function main() {
  const [admin] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const MockSedaCore = await hre.ethers.getContractFactory("MockSedaCore");
  const sedaCore = MockSedaCore.attach(addresses.sedaCore);

  console.log("Simulating SEDA Oracle Result...");
  console.log("Request ID:", marketInfo.sedaRequestId);

  // For testing, admin manually sets the result
  // In production, SEDA network would provide this
  const winningOutcome = 0; // 0 = Toronto Wins, 1 = Boston Wins

  console.log("\nSetting oracle result...");
  console.log("Winning Outcome:", winningOutcome, "(" + marketInfo.outcomes[winningOutcome] + ")");

  const tx = await sedaCore.fulfillRequest(marketInfo.sedaRequestId, winningOutcome);
  await tx.wait();

  console.log("\n✓ Oracle result set!");
  console.log("Transaction Hash:", tx.hash);
  console.log("\nNext step: Run seda-fulfill-resolution.js to complete resolution");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
