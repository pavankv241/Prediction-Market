const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const marketInfo = require("../market.json");

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  // Buy YES tokens (outcome index 0) with 1000 USDC
  const betAmount = hre.ethers.parseUnits("1000", 6);
  const outcomeIndex = 0; // 0 = YES, 1 = NO

  console.log("Placing bet...");
  console.log("Outcome:", outcomeIndex === 0 ? "YES" : "NO");
  console.log("Bet Amount:", hre.ethers.formatUnits(betAmount, 6), "USDC");

  // Step 1: Get expected output and fee
  const [expectedOutput, protocolFee] = await router.getExpectedOutput(
    marketInfo.conditionId,
    outcomeIndex,
    betAmount
  );

  console.log("\nPrice Quote:");
  console.log("Expected YES tokens:", hre.ethers.formatUnits(expectedOutput, 6));
  console.log("Protocol Fee (0.3%):", hre.ethers.formatUnits(protocolFee, 6), "USDC");

  const totalCost = betAmount + protocolFee;
  console.log("Total Cost:", hre.ethers.formatUnits(totalCost, 6), "USDC");

  // Step 2: Approve router for total cost
  console.log("\nApproving USDC...");
  const approveTx = await usdc.approve(addresses.router, totalCost);
  await approveTx.wait();
  console.log("✓ Approved");

  // Step 3: Buy outcome with 1% slippage tolerance
  const minOutput = expectedOutput * 99n / 100n; // 1% slippage

  console.log("\nExecuting trade...");
  const tx = await router.buyOutcome(
    marketInfo.conditionId,
    outcomeIndex,
    betAmount,
    minOutput
  );

  const receipt = await tx.wait();

  // Parse event
  const event = receipt.logs.find(log => {
    try {
      const parsed = router.interface.parseLog(log);
      return parsed.name === 'OutcomePurchased';
    } catch {
      return false;
    }
  });

  if (event) {
    const parsed = router.interface.parseLog(event);
    console.log("\n✓ Trade Successful!");
    if (parsed.args.outcomeTokensReceived) {
      console.log("Tokens Received:", hre.ethers.formatUnits(parsed.args.outcomeTokensReceived, 6));
    }
    if (parsed.args.collateralSpentIncludingFee) {
      console.log("Total Paid:", hre.ethers.formatUnits(parsed.args.collateralSpentIncludingFee, 6), "USDC");
    }
    if (parsed.args.protocolFee) {
      console.log("Protocol Fee:", hre.ethers.formatUnits(parsed.args.protocolFee, 6), "USDC");
    }
    console.log("Transaction Hash:", receipt.hash);
  } else {
    console.log("\n✓ Trade Successful!");
    console.log("Transaction Hash:", receipt.hash);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
