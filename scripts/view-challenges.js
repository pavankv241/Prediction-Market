const hre = require("hardhat");

/**
 * View Challenges Script
 * 
 * Displays all challenges for a market.
 * 
 * Usage:
 *   npx hardhat run scripts/view-challenges.js --network <network>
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
  console.log("VIEW CHALLENGES");
  console.log("=".repeat(80));
  console.log("\nMarket:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log();

  // Get contracts
  const ChallengeModule = await hre.ethers.getContractFactory("ChallengeModule");
  const challengeModule = ChallengeModule.attach(addresses.challengeModule);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Check market status
  const market = await factory.getMarket(marketInfo.conditionId);
  if (!market.resolved) {
    console.log("Market is not resolved yet. No challenges possible.");
    process.exit(0);
  }

  const outcomeName = marketInfo.outcomes && marketInfo.outcomes[market.winningOutcome]
    ? marketInfo.outcomes[market.winningOutcome]
    : `Outcome ${market.winningOutcome}`;
  
  console.log("Current Winning Outcome:", outcomeName);
  console.log("Resolution Time:", new Date(Number(market.resolutionTime) * 1000).toISOString());
  console.log();

  // Check challenge window status
  const [canChallenge, timeRemaining] = await challengeModule.canChallenge(marketInfo.conditionId);
  if (canChallenge) {
    const minutesRemaining = Number(timeRemaining) / 60;
    console.log(`⏰ Challenge window is OPEN - ${minutesRemaining.toFixed(1)} minutes remaining`);
  } else {
    console.log("⏰ Challenge window is CLOSED");
  }
  console.log();

  // Get all challenges
  const challenges = await challengeModule.getChallenges(marketInfo.conditionId);
  const challengeCount = challenges.length;

  console.log("=".repeat(80));
  console.log(`CHALLENGES (${challengeCount} total)`);
  console.log("=".repeat(80));

  if (challengeCount === 0) {
    console.log("\nNo challenges submitted for this market.");
    console.log();
    return;
  }

  // Display each challenge
  for (let i = 0; i < challengeCount; i++) {
    const challenge = challenges[i];
    const statusNames = ["Pending", "Accepted", "Rejected", "Expired"];
    const status = statusNames[Number(challenge.status)];

    console.log(`\n${"-".repeat(80)}`);
    console.log(`Challenge #${i + 1}`);
    console.log("-".repeat(80));
    console.log("Challenge ID:     ", challenge.challengeId);
    console.log("Challenger:      ", challenge.challenger);
    console.log("Stake Amount:    ", hre.ethers.formatUnits(challenge.stakeAmount, 6), "USDC");
    
    const proposedOutcomeName = marketInfo.outcomes && marketInfo.outcomes[challenge.proposedOutcome]
      ? marketInfo.outcomes[challenge.proposedOutcome]
      : `Outcome ${challenge.proposedOutcome}`;
    console.log("Proposed Outcome:", proposedOutcomeName);
    console.log("Description:     ", challenge.description);
    console.log("Status:          ", status);
    console.log("Submitted At:    ", new Date(Number(challenge.challengeTime) * 1000).toISOString());
    
    if (challenge.resolver !== hre.ethers.ZeroAddress) {
      console.log("Resolver:        ", challenge.resolver);
      console.log("Resolved At:     ", new Date(Number(challenge.resolvedTime) * 1000).toISOString());
    }
  }

  // Summary
  console.log("\n" + "=".repeat(80));
  console.log("SUMMARY");
  console.log("=".repeat(80));
  
  const pending = challenges.filter(c => c.status === 0).length;
  const accepted = challenges.filter(c => c.status === 1).length;
  const rejected = challenges.filter(c => c.status === 2).length;

  console.log(`Total Challenges:  ${challengeCount}`);
  console.log(`Pending:           ${pending}`);
  console.log(`Accepted:          ${accepted}`);
  console.log(`Rejected:          ${rejected}`);
  console.log();

  // Check if claims are allowed
  const [canClaim, reason] = await challengeModule.canClaimWinnings(marketInfo.conditionId);
  console.log("Claim Status:");
  if (canClaim) {
    console.log("  [OK] Users can claim winnings");
  } else {
    console.log("  [BLOCKED] Users cannot claim winnings");
    console.log("  Reason:", reason);
  }
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

