const hre = require("hardhat");

/**
 * Update Market Resolution Script (Admin Only)
 *
 * Updates market resolution after a challenge has been accepted.
 * This should be called after resolveChallenge() with accepted=true.
 *
 * Usage:
 *   npx hardhat run scripts/update-market-resolution.js --network <network>
 *
 * Environment Variables:
 *   NEW_OUTCOME_INDEX - The corrected outcome index (0, 1, 2, etc.)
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
  console.log("UPDATE MARKET RESOLUTION (After Challenge Accepted)");
  console.log("=".repeat(80));
  console.log("\nMarket:", marketInfo.question);
  console.log("Condition ID:", marketInfo.conditionId);
  console.log();

  const [signer] = await hre.ethers.getSigners();
  console.log("Updater:", signer.address);
  console.log();

  // Get contracts
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const ChallengeModule = await hre.ethers.getContractFactory("ChallengeModule");
  const challengeModule = ChallengeModule.attach(addresses.challengeModule);

  // Check if signer is admin/owner
  const admin = await factory.admin();
  const owner = await factory.owner();
  
  if (signer.address.toLowerCase() !== admin.toLowerCase() && 
      signer.address.toLowerCase() !== owner.toLowerCase()) {
    console.error("ERROR: Only admin or owner can update market resolution!");
    console.error("Admin:", admin);
    console.error("Owner:", owner);
    process.exit(1);
  }

  // Get current market state
  const market = await factory.getMarket(marketInfo.conditionId);
  if (!market.resolved) {
    console.error("ERROR: Market is not yet resolved!");
    process.exit(1);
  }

  console.log("Current Resolution:");
  console.log("  Winning Outcome:", market.winningOutcome);
  const currentOutcomeName = marketInfo.outcomes && marketInfo.outcomes[market.winningOutcome]
    ? marketInfo.outcomes[market.winningOutcome]
    : `Outcome ${market.winningOutcome}`;
  console.log("  Outcome Name:", currentOutcomeName);
  console.log();

  // Get new outcome index
  const newOutcomeIndex = process.env.NEW_OUTCOME_INDEX 
    ? parseInt(process.env.NEW_OUTCOME_INDEX)
    : null;

  if (newOutcomeIndex === null || newOutcomeIndex < 0 || newOutcomeIndex >= market.outcomeCount) {
    console.error("ERROR: NEW_OUTCOME_INDEX environment variable required");
    console.error(`Must be between 0 and ${market.outcomeCount - 1}`);
    console.error("\nExample:");
    console.error("  NEW_OUTCOME_INDEX=1 npx hardhat run scripts/update-market-resolution.js --network <network>");
    process.exit(1);
  }

  if (newOutcomeIndex === market.winningOutcome) {
    console.error("ERROR: New outcome is the same as current outcome!");
    console.error("No update needed.");
    process.exit(1);
  }

  const newOutcomeName = marketInfo.outcomes && marketInfo.outcomes[newOutcomeIndex]
    ? marketInfo.outcomes[newOutcomeIndex]
    : `Outcome ${newOutcomeIndex}`;

  // Check if there's an accepted challenge for this outcome
  const challenges = await challengeModule.getChallenges(marketInfo.conditionId);
  const acceptedChallenge = challenges.find(
    c => c.status === 1 && c.proposedOutcome === newOutcomeIndex // 1 = Accepted
  );

  if (!acceptedChallenge) {
    console.warn("WARNING: No accepted challenge found for this outcome!");
    console.warn("   Make sure you've called resolveChallenge() with accepted=true first.");
    console.warn("   Continuing anyway...\n");
  } else {
    console.log("Found Accepted Challenge:");
    console.log("  Challenger:", acceptedChallenge.challenger);
    console.log("  Proposed Outcome:", newOutcomeName);
    console.log("  Description:", acceptedChallenge.description);
    console.log();
  }

  // Display update details
  console.log("=".repeat(80));
  console.log("RESOLUTION UPDATE DETAILS");
  console.log("=".repeat(80));
  console.log("Current Outcome:  ", currentOutcomeName, `(Index: ${market.winningOutcome})`);
  console.log("New Outcome:       ", newOutcomeName, `(Index: ${newOutcomeIndex})`);
  console.log();

  // Confirm
  console.log("WARNING: This will update the market resolution!");
  console.log("   Users who bet on the new outcome can now claim winnings.");
  console.log("   Users who bet on the old outcome will lose.");
  console.log();

  // Update resolution
  console.log("Updating market resolution...");
  try {
    const tx = await factory.updateMarketResolution(
      marketInfo.conditionId,
      newOutcomeIndex,
      { gasLimit: 500000 }
    );
    
    console.log("Transaction submitted:", tx.hash);
    const receipt = await tx.wait();
    console.log("[OK] Market resolution updated successfully!");
    console.log("Gas used:", receipt.gasUsed.toString());
    console.log();

    console.log("[SUCCESS] Resolution Updated");
    console.log(`   Market now resolves to: ${newOutcomeName}`);
    console.log("   Users can now claim winnings for the corrected outcome.");
    console.log();

    console.log("\n" + "=".repeat(80));
    console.log("RESOLUTION UPDATED");
    console.log("=".repeat(80));

  } catch (error) {
    console.error("\nERROR: Resolution update failed");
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

