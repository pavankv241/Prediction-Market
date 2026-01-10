/**
 * Verify All Contracts on SKALE Base Sepolia
 * 
 * This script verifies all deployed contracts on the SKALE Base Sepolia explorer.
 * For proxy contracts, it verifies the implementation contracts.
 * 
 * Usage:
 *   npx hardhat run scripts/verify-contracts.js --network skaleBaseSepolia
 */

const hre = require("hardhat");
const fs = require("fs");

async function main() {
  console.log("=".repeat(80));
  console.log("VERIFYING CONTRACTS ON SKALE BASE SEPOLIA");
  console.log("=".repeat(80));
  console.log();

  const addresses = require("../addresses.json");
  const deploymentInfo = require("../deployment-info.json");

  // Verify network
  const network = await hre.ethers.provider.getNetwork();
  if (network.chainId.toString() !== "324705682") {
    console.error("ERROR: This script is for SKALE Base Sepolia only!");
    console.error("Current chain ID:", network.chainId.toString());
    process.exit(1);
  }

  console.log("Network:", network.name);
  console.log("Chain ID:", network.chainId.toString());
  console.log();

  const verificationResults = {
    successful: [],
    failed: [],
    skipped: []
  };

  // Helper function to verify contract
  async function verifyContract(name, address, constructorArgs = [], isProxy = false) {
    try {
      console.log(`[${isProxy ? 'PROXY' : 'CONTRACT'}] Verifying ${name}...`);
      console.log(`  Address: ${address}`);

      if (isProxy) {
        // For proxy contracts, verify the implementation
        // Note: Proxy verification requires special handling
        console.log(`  Note: This is a proxy contract. Verifying implementation...`);
      }

      await hre.run("verify:verify", {
        address: address,
        constructorArguments: constructorArgs,
      });

      console.log(`  [OK] ${name} verified successfully!`);
      verificationResults.successful.push({ name, address });
      console.log();
      return true;
    } catch (error) {
      if (error.message.includes("Already Verified") || error.message.includes("already verified")) {
        console.log(`  [WARN] ${name} already verified`);
        verificationResults.skipped.push({ name, address, reason: "Already verified" });
      } else {
        console.log(`  [ERROR] Failed to verify ${name}`);
        console.log(`  Error: ${error.message}`);
        verificationResults.failed.push({ name, address, error: error.message });
      }
      console.log();
      return false;
    }
  }

  // 1. Verify Mock USDC (not upgradeable)
  if (addresses.collateral) {
    await verifyContract(
      "MockERC20 (USDC)",
      addresses.collateral,
      ["USD Coin", "USDC", 6]
    );
  }

  // 2. Verify Mock ConditionalTokens (not upgradeable)
  if (addresses.conditionalTokens) {
    await verifyContract(
      "MockConditionalTokens",
      addresses.conditionalTokens,
      []
    );
  }

  // 3. Verify FPMM Implementation (not upgradeable)
  if (addresses.fpmmImplementation) {
    await verifyContract(
      "FixedProductMarketMaker (Implementation)",
      addresses.fpmmImplementation,
      []
    );
  }

  // 4. Verify MarketFactory Proxy
  // Note: For proxy contracts, we verify the implementation contract
  // The proxy itself uses ERC1967Proxy which is already verified
  if (addresses.factory) {
    try {
      // Get implementation address from proxy
      const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
      const implementationAddress = await hre.ethers.provider.getStorage(addresses.factory, implementationSlot);
      const implAddress = "0x" + implementationAddress.slice(-40);
      
      console.log(`[PROXY] MarketFactory Proxy: ${addresses.factory}`);
      console.log(`  Implementation Address: ${implAddress}`);
      
      // Verify implementation
      await verifyContract(
        "MarketFactory (Implementation)",
        implAddress,
        [],
        false
      );

      // Note: Proxy verification would require verifying ERC1967Proxy with constructor args
      // This is complex, so we'll verify the implementation instead
      console.log(`  [INFO] Proxy address: ${addresses.factory}`);
      console.log(`  [INFO] To verify proxy, use explorer's manual verification`);
      console.log();
    } catch (error) {
      console.log(`  [ERROR] Could not get implementation address: ${error.message}`);
      verificationResults.failed.push({ 
        name: "MarketFactory (Proxy)", 
        address: addresses.factory, 
        error: error.message 
      });
    }
  }

  // 5. Verify PredictionMarketRouter Proxy
  if (addresses.router) {
    try {
      const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
      const implementationAddress = await hre.ethers.provider.getStorage(addresses.router, implementationSlot);
      const implAddress = "0x" + implementationAddress.slice(-40);
      
      console.log(`[PROXY] PredictionMarketRouter Proxy: ${addresses.router}`);
      console.log(`  Implementation Address: ${implAddress}`);
      
      await verifyContract(
        "PredictionMarketRouter (Implementation)",
        implAddress,
        [],
        false
      );
    } catch (error) {
      console.log(`  [ERROR] Could not verify router: ${error.message}`);
      verificationResults.failed.push({ 
        name: "PredictionMarketRouter (Proxy)", 
        address: addresses.router, 
        error: error.message 
      });
    }
  }

  // 6. Verify SEDA Prover (if MockSedaCore)
  if (addresses.sedaCore) {
    // Check if it's a mock or real prover
    const code = await hre.ethers.provider.getCode(addresses.sedaCore);
    if (code !== "0x") {
      // Try to verify MockSedaCore if it's our deployment
      try {
        await verifyContract(
          "MockSedaCore",
          addresses.sedaCore,
          []
        );
      } catch (error) {
        console.log(`  [INFO] SEDA Prover may be pre-deployed (not our contract)`);
        verificationResults.skipped.push({ 
          name: "SEDA Prover", 
          address: addresses.sedaCore, 
          reason: "Pre-deployed contract" 
        });
      }
    }
  }

  // 7. Verify SEDAResolutionModule Proxy
  if (addresses.sedaModule) {
    try {
      const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
      const implementationAddress = await hre.ethers.provider.getStorage(addresses.sedaModule, implementationSlot);
      const implAddress = "0x" + implementationAddress.slice(-40);
      
      console.log(`[PROXY] SEDAResolutionModule Proxy: ${addresses.sedaModule}`);
      console.log(`  Implementation Address: ${implAddress}`);
      
      // Get constructor args from deployment info
      const sedaCoreAddress = addresses.sedaCore || deploymentInfo.contracts?.sedaCore;
      const factoryAddress = addresses.factory;
      
      await verifyContract(
        "SEDAResolutionModule (Implementation)",
        implAddress,
        [],
        false
      );
    } catch (error) {
      console.log(`  [ERROR] Could not verify SEDA module: ${error.message}`);
      verificationResults.failed.push({ 
        name: "SEDAResolutionModule (Proxy)", 
        address: addresses.sedaModule, 
        error: error.message 
      });
    }
  }

  // 8. Verify ChallengeModule Proxy
  if (addresses.challengeModule) {
    try {
      const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
      const implementationAddress = await hre.ethers.provider.getStorage(addresses.challengeModule, implementationSlot);
      const implAddress = "0x" + implementationAddress.slice(-40);
      
      console.log(`[PROXY] ChallengeModule Proxy: ${addresses.challengeModule}`);
      console.log(`  Implementation Address: ${implAddress}`);
      
      await verifyContract(
        "ChallengeModule (Implementation)",
        implAddress,
        [],
        false
      );
    } catch (error) {
      console.log(`  [ERROR] Could not verify challenge module: ${error.message}`);
      verificationResults.failed.push({ 
        name: "ChallengeModule (Proxy)", 
        address: addresses.challengeModule, 
        error: error.message 
      });
    }
  }

  // Summary
  console.log("=".repeat(80));
  console.log("VERIFICATION SUMMARY");
  console.log("=".repeat(80));
  console.log();
  console.log(`[OK] Successfully verified: ${verificationResults.successful.length}`);
  verificationResults.successful.forEach(({ name, address }) => {
    console.log(`   - ${name}: ${address}`);
  });
  console.log();
  console.log(`[WARN] Skipped (already verified or pre-deployed): ${verificationResults.skipped.length}`);
  verificationResults.skipped.forEach(({ name, address, reason }) => {
    console.log(`   - ${name}: ${address} (${reason})`);
  });
  console.log();
  console.log(`[ERROR] Failed: ${verificationResults.failed.length}`);
  verificationResults.failed.forEach(({ name, address, error }) => {
    console.log(`   - ${name}: ${address}`);
    console.log(`     Error: ${error}`);
  });
  console.log();
  console.log("Explorer:", "https://base-sepolia-testnet-explorer.skalenodes.com");
  console.log();
  console.log("Note: Proxy contracts may need manual verification on the explorer.");
  console.log("      Implementation contracts are verified above.");
  console.log();
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

