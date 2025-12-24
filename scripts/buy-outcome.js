const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  // Approve large amount once (covers both buys)
  const totalBet = hre.ethers.parseUnits("1500", 6); // 1000 + 500
  console.log("\nApproving USDC for both bets...");
  await (await usdc.approve(addresses.router, totalBet * 2n)).wait();
  console.log("✓ Approved");

  // Function to buy an outcome
  async function buy(outcomeIndex, amountUSDC) {
    const betAmount = hre.ethers.parseUnits(amountUSDC.toString(), 6);
    const outcomeName = outcomeIndex === 0 ? "Leafs Win (YES)" : "Bruins Win (NO)";

    console.log(`\nBuying ${amountUSDC} USDC on ${outcomeName}...`);

    // Generous slippage: accept at least 0.5 tokens per USDC
    const minOutput = betAmount / 2n;

    const tx = await router.buyOutcome(
      marketInfo.conditionId,
      outcomeIndex,
      betAmount,
      minOutput
    );

    const receipt = await tx.wait();
    console.log("✓ Buy successful!");
    console.log("Tx:", `https://sepolia.arbiscan.io/tx/${receipt.hash}`);

    // Try to parse event
    const event = receipt.logs.find(log => {
      try {
        const parsed = router.interface.parseLog(log);
        return parsed.name === "OutcomePurchased";
      } catch {
        return false;
      }
    });

    if (event) {
      const parsed = router.interface.parseLog(event);
      console.log("  Tokens Received:", hre.ethers.formatUnits(parsed.args.outcomeTokensReceived || 0, 6));
      console.log("  Total Paid (incl fee):", hre.ethers.formatUnits(parsed.args.collateralSpentIncludingFee || 0, 6), "USDC");
    }
  }

  // Buy both sides
  await buy(0, 1000); // YES - Leafs Win (winning side)
  await buy(1, 500);  // NO - Bruins Win (losing side)

  console.log("\n[SUCCESS] Bought both outcomes!");
  console.log("When market resolves with Leafs Win:");
  console.log("→ YES position: Profit");
  console.log("→ NO position: Loss");
  console.log("→ Net: Profit in USDC balance");

  console.log("\nNext:");
  console.log("1. Wait 5 minutes");
  console.log("2. Request resolution");
  console.log("3. Fulfill");
  console.log("4. Claim winnings → see profit!");
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});