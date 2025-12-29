const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  
  // Try seda-market.json first, fallback to market.json
  let marketInfo;
  try {
    marketInfo = require("../seda-market.json");
  } catch {
    marketInfo = require("../market.json");
  }

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  const ConditionalTokens = await hre.ethers.getContractFactory("MockConditionalTokens");
  const ct = ConditionalTokens.attach(addresses.conditionalTokens);

  // Helper to get position ID (matches CTHelpers.positionIdFor)
  const getPositionId = async (conditionId, outcomeIndex) => {
    const collateralAddr = addresses.collateral;
    const indexSet = 1n << BigInt(outcomeIndex);
    const collectionId = hre.ethers.keccak256(
      hre.ethers.AbiCoder.defaultAbiCoder().encode(
        ["bytes32", "bytes32", "uint256"],
        [hre.ethers.ZeroHash, conditionId, indexSet]
      )
    );
    const positionId = hre.ethers.keccak256(
      hre.ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "bytes32"],
        [collateralAddr, collectionId]
      )
    );
    return BigInt(positionId);
  };

  // Check user's outcome token balance
  const positionId = await getPositionId(marketInfo.conditionId, 0);
  const userBalance = await ct.balanceOf(process.env.ACCOUNT || (await hre.ethers.getSigners())[0].address, positionId);
  
  console.log("\nChecking outcome token balance...");
  console.log("Position ID:", positionId.toString());
  console.log("User balance:", hre.ethers.formatUnits(userBalance, 6), "tokens");

  if (userBalance === 0n) {
    console.error("ERROR: User has no outcome tokens to sell!");
    console.error("Please buy outcome tokens first using buy-outcome.js");
    process.exit(1);
  }

  // Get parameters from environment variables or use defaults
  const outcomeIndex = process.env.OUTCOME_INDEX ? parseInt(process.env.OUTCOME_INDEX) : 0;
  const amountToSell = process.env.AMOUNT_TO_SELL 
    ? hre.ethers.parseUnits(process.env.AMOUNT_TO_SELL, 6) 
    : userBalance;
  
  if (amountToSell > userBalance) {
    console.error(`ERROR: Cannot sell ${hre.ethers.formatUnits(amountToSell, 6)} tokens, only have ${hre.ethers.formatUnits(userBalance, 6)}`);
    process.exit(1);
  }

  const outcomeName = marketInfo.outcomes && marketInfo.outcomes[outcomeIndex] 
    ? marketInfo.outcomes[outcomeIndex] 
    : (outcomeIndex === 0 ? "YES" : "NO");
  console.log(`\nSelling ${hre.ethers.formatUnits(amountToSell, 6)} ${outcomeName} outcome tokens...`);

  // Get expected collateral output
  try {
    const [expectedCollateral, sellFee] = await router.getExpectedInput(
      marketInfo.conditionId,
      outcomeIndex,
      amountToSell
    );
    console.log("Expected collateral:", hre.ethers.formatUnits(expectedCollateral, 6), "USDC");
    console.log("Protocol fee:", hre.ethers.formatUnits(sellFee, 6), "USDC");
    console.log("Net collateral:", hre.ethers.formatUnits(expectedCollateral - sellFee, 6), "USDC");
  } catch (e) {
    console.log("(Could not calculate expected input)");
  }

  // Execute sell with generous slippage (accept 50% of expected)
  const minCollateralOut = amountToSell / 2n; // Very generous slippage for testing

  console.log("\nExecuting sell...");
  const tx = await router.sellOutcome(
    marketInfo.conditionId,
    outcomeIndex,
    amountToSell,
    minCollateralOut
  );

  const receipt = await tx.wait();
  console.log("[OK] Sell successful!");
  console.log("Tx:", receipt.hash);

  // Try to parse event
  const event = receipt.logs.find(log => {
    try {
      const parsed = router.interface.parseLog(log);
      return parsed.name === "OutcomeSold";
    } catch {
      return false;
    }
  });

  if (event) {
    const parsed = router.interface.parseLog(event);
    console.log("Collateral received (before fee):", hre.ethers.formatUnits(parsed.args.collateralReceived || 0n, 6), "USDC");
    console.log("Tokens sold:", hre.ethers.formatUnits(parsed.args.tokensSold || amountToSell, 6));
  }

  // Check final balance
  const finalBalance = await ct.balanceOf(process.env.ACCOUNT || (await hre.ethers.getSigners())[0].address, positionId);
  const finalCollateral = await usdc.balanceOf(process.env.ACCOUNT || (await hre.ethers.getSigners())[0].address);
  
  console.log("\nFinal balances:");
  console.log("Outcome tokens remaining:", hre.ethers.formatUnits(finalBalance, 6));
  console.log("Collateral balance:", hre.ethers.formatUnits(finalCollateral, 6), "USDC");
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});

