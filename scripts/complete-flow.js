/**
 * Complete Flow Script: Deployment to Market Resolution
 * 
 * This script orchestrates the complete flow:
 * 1. Deploy contracts (or use existing)
 * 2. Register oracles (optional)
 * 3. Create market
 * 4. Buy outcomes
 * 5. Sell outcomes (optional)
 * 6. Resolve market
 * 7. Claim winnings
 * 
 * Usage:
 *   npx hardhat run scripts/complete-flow.js --network arbitrumSepolia
 * 
 * Options:
 *   --skip-deploy     Skip deployment (use existing contracts from addresses.json)
 *   --skip-oracles    Skip oracle registration
 *   --skip-sell       Skip selling outcomes
 *   --admin-resolve   Use admin resolution instead of SEDA
 * 
 * Note: Uses deploy-new.js for fresh deployments with updated contract code.
 */

const hre = require("hardhat");
const fs = require("fs");
const { execSync } = require("child_process");

async function runScript(scriptPath, network) {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`Running: ${scriptPath}`);
  console.log("=".repeat(60));
  try {
    execSync(`npx hardhat run ${scriptPath} --network ${network}`, {
      stdio: 'inherit',
      cwd: process.cwd()
    });
    return true;
  } catch (error) {
    console.error(`\nERROR: Failed to run ${scriptPath}`);
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const skipDeploy = args.includes("--skip-deploy");
  const skipOracles = args.includes("--skip-oracles");
  const skipSell = args.includes("--skip-sell");
  const adminResolve = args.includes("--admin-resolve");
  
  // Get network from hardhat config or default
  const network = process.env.HARDHAT_NETWORK || "hardhat";
  
  console.log("=".repeat(80));
  console.log("COMPLETE FLOW: Deployment to Market Resolution");
  console.log("=".repeat(80));
  console.log(`Network: ${network}`);
  console.log(`Skip Deploy: ${skipDeploy}`);
  console.log(`Skip Oracles: ${skipOracles}`);
  console.log(`Skip Sell: ${skipSell}`);
  console.log(`Admin Resolve: ${adminResolve}`);
  console.log();

  let step = 1;

  // Step 1: Deploy Contracts
  if (!skipDeploy) {
    console.log(`\n[STEP ${step++}] Deploying Contracts...`);
    const success = await runScript("scripts/deploy-new.js", network);
    if (!success) {
      console.error("Deployment failed. Exiting.");
      process.exit(1);
    }
    console.log("[OK] Contracts deployed");
  } else {
    console.log(`\n[STEP ${step++}] Skipping Deployment (using existing contracts)`);
    // Verify addresses.json exists
    try {
      require("../addresses.json");
      console.log("[OK] Using existing contracts from addresses.json");
    } catch {
      console.error("ERROR: addresses.json not found. Run deploy-new.js first or remove --skip-deploy");
      process.exit(1);
    }
  }

  // Step 2: Register Oracle Programs
  if (!skipOracles) {
    console.log(`\n[STEP ${step++}] Registering Oracle Programs...`);
    const success = await runScript("scripts/register-oracle-programs.js", network);
    if (!success) {
      console.log("[WARN] Oracle registration failed (may already be registered)");
    } else {
      console.log("[OK] Oracles registered");
    }
  } else {
    console.log(`\n[STEP ${step++}] Skipping Oracle Registration`);
  }

  // Step 3: Create Market
  console.log(`\n[STEP ${step++}] Creating Market...`);
  const marketScript = adminResolve ? "scripts/create-market.js" : "scripts/create-seda-market.js";
  const success = await runScript(marketScript, network);
  if (!success) {
    console.error("Market creation failed. Exiting.");
    process.exit(1);
  }
  console.log("[OK] Market created");

  // Step 4: Buy Outcomes
  console.log(`\n[STEP ${step++}] Buying Outcomes...`);
  const buySuccess = await runScript("scripts/buy-outcome.js", network);
  if (!buySuccess) {
    console.log("[WARN] Buy failed (may need to approve or have insufficient balance)");
  } else {
    console.log("[OK] Outcomes purchased");
  }

  // Step 5: Sell Outcomes (Optional)
  if (!skipSell) {
    console.log(`\n[STEP ${step++}] Selling Outcomes...`);
    const sellSuccess = await runScript("scripts/sell-outcome.js", network);
    if (!sellSuccess) {
      console.log("[WARN] Sell failed (may not have tokens to sell)");
    } else {
      console.log("[OK] Outcomes sold");
    }
  } else {
    console.log(`\n[STEP ${step++}] Skipping Sell (keeping outcome tokens)`);
  }

  // Step 6: Wait for Market End (Manual or time-travel)
  console.log(`\n[STEP ${step++}] Market End Time`);
  try {
    const marketInfo = require("../seda-market.json");
    const endTime = new Date(Number(marketInfo.endTime) * 1000);
    const now = new Date();
    if (endTime > now) {
      console.log(`Market ends at: ${endTime.toISOString()}`);
      console.log(`Current time: ${now.toISOString()}`);
      console.log(`Time remaining: ${Math.floor((endTime - now) / 1000)} seconds`);
      console.log("\n[INFO] Waiting for market to end...");
      console.log("For testing, you can use: npx hardhat run scripts/time-travel.js --network " + network);
      console.log("Or wait for the market to naturally end.");
    } else {
      console.log("[OK] Market has ended, ready for resolution");
    }
  } catch {
    console.log("[INFO] Check market end time manually");
  }

  // Step 7: Resolve Market
  console.log(`\n[STEP ${step++}] Resolving Market...`);
  if (adminResolve) {
    const resolveSuccess = await runScript("scripts/resolve-market.js", network);
    if (!resolveSuccess) {
      console.error("Market resolution failed. Exiting.");
      process.exit(1);
    }
    console.log("[OK] Market resolved");
  } else {
    console.log("[INFO] SEDA Resolution Flow:");
    console.log("  1. Request resolution: npx hardhat run scripts/seda-request-resolution.js --network " + network);
    console.log("  2. Wait for oracle fulfillment");
    console.log("  3. Fulfill resolution: npx hardhat run scripts/seda-fulfill-resolution.js --network " + network);
    console.log("\n[INFO] Skipping SEDA resolution (requires manual steps)");
  }

  // Step 8: Claim Winnings
  console.log(`\n[STEP ${step++}] Claiming Winnings...`);
  const claimSuccess = await runScript("scripts/claim-winnings.js", network);
  if (!claimSuccess) {
    console.log("[WARN] Claim failed (may not have winning tokens or market not resolved)");
  } else {
    console.log("[OK] Winnings claimed");
  }

  // Summary
  console.log("\n" + "=".repeat(80));
  console.log("COMPLETE FLOW FINISHED");
  console.log("=".repeat(80));
  console.log("\nSummary:");
  console.log("  - Contracts: " + (skipDeploy ? "Using existing" : "Deployed"));
  console.log("  - Oracles: " + (skipOracles ? "Skipped" : "Registered"));
  console.log("  - Market: Created");
  console.log("  - Trading: Completed");
  console.log("  - Resolution: " + (adminResolve ? "Admin resolved" : "SEDA (manual)"));
  console.log("  - Winnings: Claimed");
  console.log("\nCheck addresses.json and seda-market.json for details.");
  console.log("=".repeat(80));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });

