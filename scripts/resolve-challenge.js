const hre = require("hardhat");

/**
 * Resolve Challenge Script (Admin Only)
 * 
 * Allows admin to resolve challenges - accept (correct) or reject (incorrect).
 * 
 * Usage:
 *   npx hardhat run scripts/resolve-challenge.js --network <network>
 * 
 * Environment Variables:
 *   CHALLENGE_INDEX - Index of challenge to resolve (0, 1, 2, etc.) - used to select which challenge
 *   ACCEPTED - "true" if challenge is correct, "false" if incorrect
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
  console.log("RESOLVE CHALLENGE (Admin Only)");
  console.log("=".repeat(80));
  console.log("\nMarket:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log();

  const [signer] = await hre.ethers.getSigners();
  console.log("Resolver:", signer.address);
  console.log();

  // Get contracts
  const ChallengeModule = await hre.ethers.getContractFactory("ChallengeModule");
  const challengeModule = ChallengeModule.attach(addresses.challengeModule);

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  // Check if signer is owner
  const owner = await challengeModule.owner();
  
  if (signer.address.toLowerCase() !== owner.toLowerCase()) {
    console.error("ERROR: Only owner can resolve challenges!");
    console.error("Owner:", owner);
    console.error("Your address:", signer.address);
    process.exit(1);
  }

  // Get all challenges
  const challenges = await challengeModule.getChallenges(marketInfo.conditionId);
  const challengeCount = challenges.length;

  if (challengeCount === 0) {
    console.log("No challenges found for this market.");
    process.exit(0);
  }

  console.log(`Found ${challengeCount} challenge(s):\n`);

  // Display challenges
  for (let i = 0; i < challengeCount; i++) {
    const challenge = challenges[i];
    const statusNames = ["Pending", "Accepted", "Rejected", "Expired"];
    const status = statusNames[Number(challenge.status)];

    const proposedOutcomeName = marketInfo.outcomes && marketInfo.outcomes[challenge.proposedOutcome]
      ? marketInfo.outcomes[challenge.proposedOutcome]
      : `Outcome ${challenge.proposedOutcome}`;

    console.log(`[${i}] Challenge #${i + 1} - ${status}`);
    console.log(`    Challenge ID: ${challenge.challengeId}`);
    console.log(`    Challenger: ${challenge.challenger}`);
    console.log(`    Proposed: ${proposedOutcomeName}`);
    console.log(`    Description: ${challenge.description}`);
    console.log();
  }

  // Get challenge index
  const challengeIndex = process.env.CHALLENGE_INDEX 
    ? parseInt(process.env.CHALLENGE_INDEX)
    : null;

  if (challengeIndex === null || challengeIndex < 0 || challengeIndex >= challengeCount) {
    console.error("ERROR: CHALLENGE_INDEX environment variable required");
    console.error(`Must be between 0 and ${challengeCount - 1}`);
    console.error("\nExample:");
    console.error("  CHALLENGE_INDEX=0 ACCEPTED=true npx hardhat run scripts/resolve-challenge.js --network <network>");
    process.exit(1);
  }

  const challenge = challenges[challengeIndex];
  
  if (challenge.status !== 0) { // 0 = Pending
    console.error(`ERROR: Challenge #${challengeIndex} is not pending!`);
    console.error(`Current status: ${["Pending", "Accepted", "Rejected", "Expired"][Number(challenge.status)]}`);
    process.exit(1);
  }

  // Get decision
  const acceptedStr = process.env.ACCEPTED || "";
  if (acceptedStr !== "true" && acceptedStr !== "false") {
    console.error("ERROR: ACCEPTED environment variable required");
    console.error("Must be 'true' or 'false'");
    console.error("\nExample:");
    console.error("  CHALLENGE_INDEX=0 ACCEPTED=true npx hardhat run scripts/resolve-challenge.js --network <network>");
    process.exit(1);
  }

  const accepted = acceptedStr === "true";

  // Display challenge details
  console.log("=".repeat(80));
  console.log("CHALLENGE DETAILS");
  console.log("=".repeat(80));
  console.log("Challenge ID:     ", challenge.challengeId);
  console.log("Challenger:       ", challenge.challenger);
  console.log("Stake Amount:     ", hre.ethers.formatUnits(challenge.stakeAmount, 6), "USDC");
  
  const proposedOutcomeName = marketInfo.outcomes && marketInfo.outcomes[challenge.proposedOutcome]
    ? marketInfo.outcomes[challenge.proposedOutcome]
    : `Outcome ${challenge.proposedOutcome}`;
  console.log("Proposed Outcome: ", proposedOutcomeName);
  console.log("Description:      ", challenge.description);
  console.log("Decision:         ", accepted ? "ACCEPT (Challenge is correct)" : "REJECT (Challenge is incorrect)");
  console.log();

  // Confirm
  console.log("WARNING: This action cannot be undone!");
  console.log();
  console.log("If ACCEPTED:");
  console.log("  - Challenger gets stake back");
  console.log("  - Market resolution may need to be updated");
  console.log();
  console.log("If REJECTED:");
  console.log("  - Stake is slashed (goes to contract)");
  console.log("  - Original resolution stands");
  console.log();

  // Resolve challenge (using challengeId from the selected challenge)
  console.log("Resolving challenge...");
  try {
    const tx = await challengeModule.resolveChallenge(
      marketInfo.conditionId,
      challenge.challengeId,
      accepted,
      { gasLimit: 500000 }
    );
    
    console.log("Transaction submitted:", tx.hash);
    const receipt = await tx.wait();
    console.log("[OK] Challenge resolved successfully!");
    console.log("Gas used:", receipt.gasUsed.toString());
    console.log();

    if (accepted) {
      console.log("[SUCCESS] Challenge ACCEPTED");
      console.log("   - Stake returned to challenger");
      console.log("   - You may need to update market resolution:");
      console.log(`     npx hardhat run scripts/resolve-market.js --network ${hre.network.name}`);
    } else {
      console.log("[REJECTED] Challenge REJECTED");
      console.log("   - Stake slashed");
      console.log("   - Original resolution stands");
    }

    console.log("\n" + "=".repeat(80));
    console.log("CHALLENGE RESOLVED");
    console.log("=".repeat(80));

  } catch (error) {
    console.error("\nERROR: Challenge resolution failed");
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

