const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  // For trading tests, prefer the 5-minute SEDA market if present
  // (created by create-seda-market.js), otherwise fall back to admin market.
  let marketInfo;
  try {
    marketInfo = require("../seda-market.json");
  } catch {
    marketInfo = require("../market.json");
  }
  
  console.log("Using market:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  // Function to buy an outcome
  async function buy(outcomeIndex, amountUSDC) {
    const betAmount = hre.ethers.parseUnits(amountUSDC.toString(), 6);
    const outcomeName = marketInfo.outcomes && marketInfo.outcomes[outcomeIndex] 
      ? marketInfo.outcomes[outcomeIndex] 
      : (outcomeIndex === 0 ? "YES" : "NO");

    console.log(`\nBuying ${amountUSDC} USDC on ${outcomeName}...`);

    // Check market state
    const Factory = await hre.ethers.getContractFactory("MarketFactory");
    const factoryContract = Factory.attach(addresses.factory);
    const market = await factoryContract.markets(marketInfo.conditionId);
    
    console.log("Market state:");
    console.log("  FPMM:", market.fpmm);
    console.log("  Resolved:", market.resolved);
    console.log("  End Time:", new Date(Number(market.endTime) * 1000).toISOString());
    console.log("  Current Time:", new Date().toISOString());
    console.log("  Outcome Count:", market.outcomeCount.toString());
    
    if (market.fpmm === hre.ethers.ZeroAddress) {
      throw new Error("Market does not exist!");
    }
    if (market.resolved) {
      throw new Error("Market is already resolved!");
    }
    if (BigInt(market.endTime) <= BigInt(Math.floor(Date.now() / 1000))) {
      throw new Error("Market has ended!");
    }

    // Check FPMM state
    const FPMM = await hre.ethers.getContractFactory("FixedProductMarketMaker");
    const fpmm = FPMM.attach(market.fpmm);
    const tradingActive = await fpmm.tradingActive();
    const paused = await fpmm.paused();
    
    console.log("FPMM state:");
    console.log("  Trading Active:", tradingActive);
    console.log("  Paused:", paused);
    
    if (!tradingActive) {
      throw new Error("FPMM trading is not active!");
    }
    if (paused) {
      throw new Error("FPMM is paused!");
    }

    // Generous slippage: accept at least 0.5 tokens per USDC
    const minOutput = betAmount / 2n;

    let tx, receipt;
    try {
      tx = await router.buyOutcome(
        marketInfo.conditionId,
        outcomeIndex,
        betAmount,
        minOutput
      );
      receipt = await tx.wait();
    } catch (error) {
      console.error("Transaction failed:", error.message);
      if (error.data) {
        console.error("Error data:", error.data);
      }
      if (error.reason) {
        console.error("Revert reason:", error.reason);
      }
      throw error;
    }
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

  // Get parameters from environment variables or use defaults
  const outcomeIndex = process.env.OUTCOME_INDEX ? parseInt(process.env.OUTCOME_INDEX) : 0;
  const amountUSDC = process.env.AMOUNT_USDC ? parseFloat(process.env.AMOUNT_USDC) : 100; // Default 100 USDC
  
  // Calculate total required (collateral + protocol fee of 0.3%)
  const betAmount = hre.ethers.parseUnits(amountUSDC.toString(), 6);
  const PROTOCOL_FEE_BPS = 30n; // 0.3%
  const protocolFee = (betAmount * PROTOCOL_FEE_BPS) / 10000n;
  const totalRequired = betAmount + protocolFee;
  
  console.log("\nApproving USDC for router...");
  console.log(`  Collateral: ${hre.ethers.formatUnits(betAmount, 6)} USDC`);
  console.log(`  Protocol Fee: ${hre.ethers.formatUnits(protocolFee, 6)} USDC`);
  console.log(`  Total Required: ${hre.ethers.formatUnits(totalRequired, 6)} USDC`);
  await (await usdc.approve(addresses.router, totalRequired)).wait();
  console.log("✓ Approved");

  await buy(outcomeIndex, amountUSDC);

  console.log("\n[SUCCESS] Bought outcome tokens!");
  console.log(`Purchased ${amountUSDC} USDC worth of ${marketInfo.outcomes[outcomeIndex]} tokens`);
  console.log("\nNext steps:");
  console.log("1. Check your balance: npx hardhat run scripts/check-token-balances.js --network arbitrumSepolia");
  console.log("2. Sell tokens: npx hardhat run scripts/sell-outcome.js --network arbitrumSepolia [outcomeIndex] [amount]");
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});