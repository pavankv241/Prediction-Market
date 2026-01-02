const hre = require("hardhat");

/**
 * Submit Challenge Script
 * 
 * Allows users to challenge a market resolution within the 30-minute window.
 * Requires: $100 USDC stake + description/source
 * 
 * Usage:
 *   npx hardhat run scripts/submit-challenge.js --network <network>
 * 
 * Environment Variables:
 *   OUTCOME_INDEX - The outcome you think is correct (0, 1, etc.)
 *   DESCRIPTION - Your source/evidence (URL or text, max 500 chars)
 */

async function main() {
  const addresses = require("../addresses.json");
  
  // Load market info
  let marketInfo;
  try {
    marketInfo = require("../seda-market.json");
  } catch {
    marketInfo = require("../market.json");
  }

  console.log("=".repeat(80));
  console.log("SUBMIT CHALLENGE");
  console.log("=".repeat(80));
  console.log("\nMarket:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);

  const [signer] = await hre.ethers.getSigners();
  console.log("Challenger:", signer.address);
  console.log();

  // Get contracts
  const ChallengeModule = await hre.ethers.getContractFactory("ChallengeModule");
  const challengeModule = ChallengeModule.attach(addresses.challengeModule);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const USDC = await hre.ethers.getContractFactory("MockERC20");
  const usdc = USDC.attach(addresses.collateral);

  // Check market status
  const market = await factory.getMarket(marketInfo.conditionId);
  if (!market.resolved) {
    console.error("ERROR: Market is not resolved yet!");
    process.exit(1);
  }

  const outcomeName = marketInfo.outcomes && marketInfo.outcomes[market.winningOutcome]
    ? marketInfo.outcomes[market.winningOutcome]
    : `Outcome ${market.winningOutcome}`;
  
  console.log("Current Winning Outcome:", outcomeName);
  console.log("Resolution Time:", new Date(Number(market.resolutionTime) * 1000).toISOString());
  console.log();

  // Check if challenge window is open
  const [canChallenge, timeRemaining] = await challengeModule.canChallenge(marketInfo.conditionId);
  if (!canChallenge) {
    console.error("ERROR: Challenge window is closed!");
    if (timeRemaining === 0n) {
      console.error("The 30-minute challenge window has expired.");
    } else {
      console.error("Market is not resolved or challenge window not yet open.");
    }
    process.exit(1);
  }

  const minutesRemaining = Number(timeRemaining) / 60;
  console.log(`Challenge window is open! ${minutesRemaining.toFixed(1)} minutes remaining`);
  console.log();

  // Get proposed outcome
  const proposedOutcomeIndex = process.env.OUTCOME_INDEX 
    ? parseInt(process.env.OUTCOME_INDEX)
    : null;

  if (proposedOutcomeIndex === null) {
    console.error("ERROR: OUTCOME_INDEX environment variable required");
    console.error("Example: OUTCOME_INDEX=1 DESCRIPTION='https://example.com/source' npx hardhat run scripts/submit-challenge.js");
    process.exit(1);
  }

  if (proposedOutcomeIndex === market.winningOutcome) {
    console.error("ERROR: Proposed outcome cannot be the same as current winning outcome!");
    process.exit(1);
  }

  const proposedOutcomeName = marketInfo.outcomes && marketInfo.outcomes[proposedOutcomeIndex]
    ? marketInfo.outcomes[proposedOutcomeIndex]
    : `Outcome ${proposedOutcomeIndex}`;

  console.log("Proposed Outcome:", proposedOutcomeName);
  console.log();

  // Get description
  const description = process.env.DESCRIPTION || "";
  if (!description) {
    console.error("ERROR: DESCRIPTION environment variable required");
    console.error("Example: OUTCOME_INDEX=1 DESCRIPTION='https://example.com/source' npx hardhat run scripts/submit-challenge.js");
    process.exit(1);
  }

  if (description.length > 500) {
    console.error("ERROR: Description too long (max 500 characters)");
    process.exit(1);
  }

  console.log("Description:", description);
  console.log();

  // Check if user already challenged
  const challenges = await challengeModule.getChallenges(marketInfo.conditionId);
  const hasChallenged = challenges.some(c => c.challenger.toLowerCase() === signer.address.toLowerCase());
  
  if (hasChallenged) {
    console.error("ERROR: You have already submitted a challenge for this market!");
    process.exit(1);
  }

  // Check USDC balance and approve
  const stakeAmount = hre.ethers.parseUnits("100", 6); // $100 USDC
  const balance = await usdc.balanceOf(signer.address);
  
  console.log("Stake Required: $100 USDC");
  console.log("Your Balance:", hre.ethers.formatUnits(balance, 6), "USDC");
  console.log();

  if (balance < stakeAmount) {
    console.error("ERROR: Insufficient USDC balance!");
    console.error(`Required: ${hre.ethers.formatUnits(stakeAmount, 6)} USDC`);
    console.error(`You have: ${hre.ethers.formatUnits(balance, 6)} USDC`);
    process.exit(1);
  }

  // Approve challenge module
  console.log("Approving USDC for challenge module...");
  const approveTx = await usdc.approve(addresses.challengeModule, stakeAmount);
  await approveTx.wait();
  console.log("[OK] USDC approved");
  console.log();

  // Submit challenge
  console.log("Submitting challenge...");
  try {
    const tx = await challengeModule.submitChallenge(
      marketInfo.conditionId,
      proposedOutcomeIndex,
      description,
      { gasLimit: 500000 }
    );
    
    console.log("Transaction submitted:", tx.hash);
    const receipt = await tx.wait();
    console.log("[OK] Challenge submitted successfully!");
    console.log("Gas used:", receipt.gasUsed.toString());
    console.log();

    // Get challenge details from event
    const challengeEvent = receipt.logs.find(log => {
      try {
        const parsed = challengeModule.interface.parseLog(log);
        return parsed.name === "ChallengeSubmitted";
      } catch {
        return false;
      }
    });

    if (challengeEvent) {
      const parsed = challengeModule.interface.parseLog(challengeEvent);
      console.log("Challenge ID:", parsed.args.challengeId);
      console.log("Challenger:", parsed.args.challenger);
      console.log("Proposed Outcome:", parsed.args.proposedOutcome.toString());
    }

    console.log("\n" + "=".repeat(80));
    console.log("CHALLENGE SUBMITTED SUCCESSFULLY");
    console.log("=".repeat(80));
    console.log("\nYour challenge is now visible to everyone.");
    console.log("Admin will review and resolve it.");
    console.log("\nView all challenges:");
    console.log("  npx hardhat run scripts/view-challenges.js --network", hre.network.name);

  } catch (error) {
    console.error("\nERROR: Challenge submission failed");
    console.error(error.message);
    if (error.receipt) {
      console.error("Gas used:", error.receipt.gasUsed.toString());
    }
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

