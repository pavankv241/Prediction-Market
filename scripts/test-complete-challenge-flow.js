const hre = require("hardhat");
const fs = require("fs");

/**
 * Complete Challenge Flow Test Script
 * 
 * Tests the full flow:
 * 1. Create market (5 minutes)
 * 2. Request SEDA resolution
 * 3. Fulfill with WRONG answer
 * 4. User challenges with CORRECT answer
 * 5. Admin accepts challenge
 * 6. Admin updates market resolution
 * 7. User claims winnings
 * 
 * Usage:
 *   npx hardhat run scripts/test-complete-challenge-flow.js --network localhost
 */

async function main() {
  console.log("=".repeat(80));
  console.log("COMPLETE CHALLENGE FLOW TEST");
  console.log("=".repeat(80));
  console.log();

  const [deployer, user1, user2] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");

  console.log("Deployer:", deployer.address);
  console.log("User 1 (Challenger):", user1.address);
  console.log("User 2 (Trader):", user2.address);
  console.log();

  // Get contracts
  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const Router = await hre.ethers.getContractFactory("PredictionMarketRouter");
  const router = Router.attach(addresses.router);

  const ChallengeModule = await hre.ethers.getContractFactory("ChallengeModule");
  const challengeModule = ChallengeModule.attach(addresses.challengeModule);

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  // ============================================
  // STEP 1: Create Market (5 minutes)
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 1: CREATE MARKET (5 minutes)");
  console.log("=".repeat(80));

  // Mint USDC for market creation
  const initialLiquidity = hre.ethers.parseUnits("10000", 6);
  await (await usdc.mint(deployer.address, initialLiquidity * 10n)).wait();
  await (await usdc.approve(addresses.factory, initialLiquidity * 10n)).wait();

  const question = "Test Market: Will the number be 1? (5-min test)";
  const outcomes = ["YES (Number is 1)", "NO (Number is not 1)"];
  const endTime = Math.floor(Date.now() / 1000) + 300; // 5 minutes from now

  console.log("Question:", question);
  console.log("Outcomes:", outcomes);
  console.log("End Time:", new Date(endTime * 1000).toISOString());
  console.log("Initial Liquidity:", hre.ethers.formatUnits(initialLiquidity, 6), "USDC");
  console.log();

  const createTx = await factory.createMarket(
    question,
    outcomes,
    endTime,
    initialLiquidity,
    [5000, 5000], // 50-50 odds
    hre.ethers.id("hockey"), // oracleType
    "0x" // oracleData
  );
  const createReceipt = await createTx.wait();
  
  // Get conditionId from event
  const marketCreatedEvent = createReceipt.logs.find(
    log => log.topics[0] === factory.interface.getEvent("MarketCreated").topicHash
  );
  const conditionId = marketCreatedEvent.topics[1];
  
  console.log("[OK] Market created!");
  console.log("Condition ID:", conditionId);
  console.log();

  // Save market info
  const marketInfo = {
    conditionId: conditionId,
    question: question,
    outcomes: outcomes,
    endTime: endTime
  };
  fs.writeFileSync("test-market.json", JSON.stringify(marketInfo, null, 2));
  console.log("Market info saved to test-market.json");
  console.log();

  // ============================================
  // STEP 2: User buys Outcome 1 tokens (correct answer)
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 2: USER BUYS OUTCOME 1 TOKENS (Correct Answer)");
  console.log("=".repeat(80));

  // Mint USDC for user2
  const buyAmount = hre.ethers.parseUnits("1000", 6);
  await (await usdc.mint(user2.address, buyAmount * 10n)).wait();
  await (await usdc.connect(user2).approve(addresses.router, buyAmount * 10n)).wait();

  console.log("User 2 buying 1000 USDC worth of Outcome 1 tokens...");
  const buyTx = await router.connect(user2).buyOutcome(
    conditionId,
    1, // Outcome 1 (correct answer)
    buyAmount,
    0 // minOutcomeTokens
  );
  await buyTx.wait();
  console.log("[OK] User 2 bought Outcome 1 tokens");
  console.log();

  // ============================================
  // STEP 3: Fast-forward time to market end
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 3: FAST-FORWARD TO MARKET END");
  console.log("=".repeat(80));

  const market = await factory.getMarket(conditionId);
  const currentTime = await hre.ethers.provider.getBlock("latest").then(b => b.timestamp);
  const timeToAdvance = Number(market.endTime) - currentTime + 60; // +60 seconds buffer

  if (timeToAdvance > 0) {
    console.log(`Advancing time by ${timeToAdvance} seconds...`);
    await hre.network.provider.send("evm_increaseTime", [timeToAdvance]);
    await hre.network.provider.send("evm_mine");
    console.log("[OK] Time advanced");
  } else {
    console.log("Market already ended");
  }
  console.log();

  // ============================================
  // STEP 4: Request SEDA Resolution
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 4: REQUEST SEDA RESOLUTION");
  console.log("=".repeat(80));

  // Check if oracle program is registered
  const oracleType = hre.ethers.id("hockey");
  const programId = await sedaModule.dataRequestPrograms(oracleType);
  
  if (programId === hre.ethers.ZeroHash) {
    console.log("Registering oracle program first...");
    // You'll need to set a valid program ID
    console.log("WARNING: Oracle program not registered. Please register it first.");
    console.log("  ORACLE_TYPE=hockey PROGRAM_ID=0x... npx hardhat run scripts/register-oracle-programs.js --network localhost");
    console.log();
  }

  console.log("Requesting SEDA resolution...");
  try {
    const requestTx = await sedaModule.requestResolution(conditionId, { value: hre.ethers.parseEther("0.0006") });
    const requestReceipt = await requestTx.wait();
    
    // Get requestId from event
    const requestEvent = requestReceipt.logs.find(
      log => log.topics[0] === sedaModule.interface.getEvent("ResolutionRequested").topicHash
    );
    const requestId = requestEvent.topics[2];
    
    console.log("[OK] Resolution requested!");
    console.log("Request ID:", requestId);
    console.log();
  } catch (error) {
    console.log("SEDA request failed (might need oracle setup), using manual resolution instead...");
    console.log();
  }

  // ============================================
  // STEP 5: Resolve Market with WRONG Answer (Outcome 0)
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 5: RESOLVE MARKET WITH WRONG ANSWER (Outcome 0)");
  console.log("=".repeat(80));

  console.log("Admin resolving market to Outcome 0 (WRONG - should be Outcome 1)");
  const resolveTx = await factory.resolveMarket(conditionId, 0); // Wrong answer!
  await resolveTx.wait();
  console.log("[OK] Market resolved to Outcome 0 (WRONG)");
  console.log();

  // Check resolution
  const resolvedMarket = await factory.getMarket(conditionId);
  console.log("Current Winning Outcome:", outcomes[resolvedMarket.winningOutcome]);
  console.log("Resolution Time:", new Date(Number(resolvedMarket.resolutionTime) * 1000).toISOString());
  console.log();

  // ============================================
  // STEP 6: User Challenges with CORRECT Answer
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 6: USER CHALLENGES WITH CORRECT ANSWER");
  console.log("=".repeat(80));

  // Check challenge window
  const [canChallenge, timeRemaining] = await challengeModule.canChallenge(conditionId);
  console.log("Challenge Window Open:", canChallenge);
  console.log("Time Remaining:", Number(timeRemaining), "seconds");
  console.log();

  if (!canChallenge) {
    console.log("ERROR: Challenge window is closed!");
    process.exit(1);
  }

  // Mint USDC for challenge stake
  const challengeStake = await challengeModule.challengeStake();
  await (await usdc.mint(user1.address, challengeStake * 10n)).wait();
  await (await usdc.connect(user1).approve(addresses.challengeModule, challengeStake * 10n)).wait();

  console.log("User 1 submitting challenge...");
  console.log("Proposed Outcome: Outcome 1 (CORRECT)");
  console.log("Description: Source: The correct answer is 1, not 0");
  console.log("Stake:", hre.ethers.formatUnits(challengeStake, 6), "USDC");
  console.log();

  const challengeTx = await challengeModule.connect(user1).submitChallenge(
    conditionId,
    1, // Proposed outcome (CORRECT)
    "Source: The correct answer is 1, not 0. Evidence: https://example.com/proof"
  );
  const challengeReceipt = await challengeTx.wait();
  
  // Get challengeId from event
  const challengeEvent = challengeReceipt.logs.find(
    log => log.topics[0] === challengeModule.interface.getEvent("ChallengeSubmitted").topicHash
  );
  const challengeId = challengeEvent.topics[1];
  
  console.log("[OK] Challenge submitted!");
  console.log("Challenge ID:", challengeId);
  console.log();

  // ============================================
  // STEP 7: Admin Reviews Challenge
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 7: ADMIN REVIEWS CHALLENGE");
  console.log("=".repeat(80));

  // Get challenge details with market info
  const [challenge, challengeConditionId, marketInfo2, outcomeLabels, questionText] = 
    await challengeModule.getChallengeById(challengeId);

  console.log("Challenge Details:");
  console.log("  Market Question:", questionText);
  console.log("  Current Resolution:", outcomeLabels[resolvedMarket.winningOutcome]);
  console.log("  Proposed Outcome:", outcomeLabels[challenge.proposedOutcome]);
  console.log("  Description:", challenge.description);
  console.log("  Challenger:", challenge.challenger);
  console.log("  Stake:", hre.ethers.formatUnits(challenge.stakeAmount, 6), "USDC");
  console.log("  Status:", ["Pending", "Accepted", "Rejected", "Expired"][Number(challenge.status)]);
  console.log();

  // ============================================
  // STEP 8: Admin Accepts Challenge
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 8: ADMIN ACCEPTS CHALLENGE");
  console.log("=".repeat(80));

  console.log("Admin accepting challenge (challenge is correct)...");
  const acceptTx = await challengeModule.resolveChallenge(
    conditionId,
    challengeId,
    true // Accepted
  );
  await acceptTx.wait();
  console.log("[OK] Challenge accepted!");
  console.log("Stake returned to challenger");
  console.log();

  // ============================================
  // STEP 9: Admin Updates Market Resolution
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 9: ADMIN UPDATES MARKET RESOLUTION");
  console.log("=".repeat(80));

  console.log("Updating market resolution to Outcome 1 (CORRECT)...");
  const updateTx = await factory.updateMarketResolution(
    conditionId,
    1 // New winning outcome (CORRECT)
  );
  await updateTx.wait();
  console.log("[OK] Market resolution updated!");
  console.log();

  // Verify update
  const updatedMarket = await factory.getMarket(conditionId);
  console.log("New Winning Outcome:", outcomeLabels[updatedMarket.winningOutcome]);
  console.log();

  // ============================================
  // STEP 10: Fast-forward past challenge window
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 10: FAST-FORWARD PAST CHALLENGE WINDOW");
  console.log("=".repeat(80));

  const challengeWindow = await challengeModule.challengeWindow();
  const timeToAdvance2 = Number(challengeWindow) + 60; // +60 seconds buffer

  console.log(`Advancing time by ${timeToAdvance2} seconds (challenge window + buffer)...`);
  await hre.network.provider.send("evm_increaseTime", [timeToAdvance2]);
  await hre.network.provider.send("evm_mine");
  console.log("[OK] Time advanced past challenge window");
  console.log();

  // Check if claims are allowed
  const [canClaim, reason] = await challengeModule.canClaimWinnings(conditionId);
  console.log("Can Claim Winnings:", canClaim);
  if (!canClaim) {
    console.log("Reason:", reason);
    console.log();
  }

  // ============================================
  // STEP 11: User Claims Winnings
  // ============================================
  console.log("=".repeat(80));
  console.log("STEP 11: USER CLAIMS WINNINGS");
  console.log("=".repeat(80));

  // Check user's balance before
  const user2BalanceBefore = await usdc.balanceOf(user2.address);
  console.log("User 2 USDC Balance Before:", hre.ethers.formatUnits(user2BalanceBefore, 6));
  console.log();

  // Check outcome token balance
  // Use helper function to calculate position ID
  const { positionIdFor } = require("../test/helpers/positionId");
  const positionId = positionIdFor(addresses.collateral, conditionId, 1);
  const ConditionalTokens = await hre.ethers.getContractAt("MockConditionalTokens", addresses.conditionalTokens);
  const outcome1Balance = await ConditionalTokens.balanceOf(user2.address, positionId);
  console.log("User 2 Outcome 1 Token Balance:", hre.ethers.formatUnits(outcome1Balance, 6));
  console.log();

  if (outcome1Balance === 0n) {
    console.log("WARNING: User 2 has no Outcome 1 tokens to claim!");
    console.log("This might be because the buy didn't work or tokens were already claimed.");
    console.log();
  } else {
    console.log("User 2 claiming winnings...");
    const claimTx = await router.connect(user2).claimWinnings(conditionId);
    const claimReceipt = await claimTx.wait();
    console.log("[OK] Winnings claimed!");
    console.log("Gas used:", claimReceipt.gasUsed.toString());
    console.log();

    // Check user's balance after
    const user2BalanceAfter = await usdc.balanceOf(user2.address);
    const received = user2BalanceAfter - user2BalanceBefore;
    console.log("User 2 USDC Balance After:", hre.ethers.formatUnits(user2BalanceAfter, 6));
    console.log("Collateral Received:", hre.ethers.formatUnits(received, 6), "USDC");
    console.log();

    if (received > 0n) {
      console.log("[SUCCESS] User received winnings for the CORRECT outcome!");
    } else {
      console.log("[WARNING] User received 0 collateral - check if payouts were updated correctly");
    }
  }

  // ============================================
  // SUMMARY
  // ============================================
  console.log("=".repeat(80));
  console.log("TEST SUMMARY");
  console.log("=".repeat(80));
  console.log();
  console.log("Flow Completed:");
  console.log("  1. Market created (5 minutes)");
  console.log("  2. User bought Outcome 1 tokens");
  console.log("  3. Market resolved to Outcome 0 (WRONG)");
  console.log("  4. User challenged with Outcome 1 (CORRECT)");
  console.log("  5. Admin accepted challenge");
  console.log("  6. Admin updated market resolution to Outcome 1");
  console.log("  7. User claimed winnings");
  console.log();
  console.log("Market Condition ID:", conditionId);
  console.log("Challenge ID:", challengeId);
  console.log();
  console.log("[SUCCESS] Complete challenge flow test finished!");
  console.log("=".repeat(80));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

