const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function runScript(scriptName) {
  console.log(`\n${"#".repeat(70)}`);
  console.log(`Running: ${scriptName}`);
  console.log("#".repeat(70));
  const scriptPath = path.join(__dirname, scriptName);
  delete require.cache[require.resolve(scriptPath)];
  await require(scriptPath);
}

async function main() {
  console.log("╔" + "=".repeat(68) + "╗");
  console.log("║" + " ".repeat(15) + "COMPREHENSIVE E2E TESTING FLOW" + " ".repeat(23) + "║");
  console.log("╚" + "=".repeat(68) + "╝");
  console.log();

  const startTime = Date.now();

  try {
    // Step 1: Setup
    await runScript("./setup.js");

    // Step 2: Create markets
    await runScript("./create-markets.js");

    // Step 3: Multi-account trading
    await runScript("./multi-account-trading.js");

    // Step 4: Time travel
    await runScript("./time-travel.js");

    // Step 5: Resolve and claim
    await runScript("./resolve-and-claim.js");

    // Step 6: Remove liquidity
    await runScript("./remove-liquidity.js");

    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(2);

    console.log("\n╔" + "=".repeat(68) + "╗");
    console.log("║" + " ".repeat(20) + "🎉 ALL TESTS PASSED! 🎉" + " ".repeat(25) + "║");
    console.log("╚" + "=".repeat(68) + "╝");
    console.log(`\n⏱️  Total execution time: ${duration}s`);
    console.log("\n📊 Generated files:");
    console.log("  - comprehensive-testing/addresses.json");
    console.log("  - comprehensive-testing/markets.json");
    console.log("  - comprehensive-testing/trading-results.json");
    console.log("  - comprehensive-testing/resolution-results.json");

  } catch (error) {
    console.error("\n❌ ERROR:", error.message);
    console.error(error);
    process.exitCode = 1;
  }
}

main();
