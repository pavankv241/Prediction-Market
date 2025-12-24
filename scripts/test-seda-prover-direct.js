const hre = require("hardhat");

async function main() {
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");
  
  // Get the oracle program ID
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);
  const oracleType = hre.ethers.id(marketInfo.oracleType);
  const programId = await sedaModule.dataRequestPrograms(oracleType);
  
  console.log("Testing direct SEDA Prover call...");
  console.log("Prover Address:", BASE_SEPOLIA_PROVER);
  console.log("Program ID:", programId);
  
  // Try to create a minimal interface to call the Prover
  // We'll use the SedaDataTypes from our contract
  const SedaDataTypes = await hre.ethers.getContractFactory("SEDAResolutionModule");
  
  // Build the request inputs manually
  const GAS_PRICE = 2000;
  const EXEC_GAS_LIMIT = 10000000000000;
  const TALLY_GAS_LIMIT = 10000000000000;
  const REPLICATION_FACTOR = 3;
  
  // Try with a simple ABI encoding
  const execInputs = hre.ethers.toUtf8Bytes(marketInfo.oracleData);
  const tallyInputs = "0x00";
  const consensusFilter = "0x00";
  const memo = hre.ethers.solidityPacked(["bytes32"], [marketInfo.conditionId]);
  
  console.log("\nRequest Parameters:");
  console.log("  execProgramId:", programId);
  console.log("  tallyProgramId:", programId);
  console.log("  gasPrice:", GAS_PRICE);
  console.log("  execGasLimit:", EXEC_GAS_LIMIT.toString());
  console.log("  tallyGasLimit:", TALLY_GAS_LIMIT.toString());
  console.log("  replicationFactor:", REPLICATION_FACTOR);
  console.log("  execInputs length:", execInputs.length);
  
  // Try different fee amounts
  const testFees = [
    hre.ethers.parseEther("0.0003"),  // Current
    hre.ethers.parseEther("0.001"),  // Higher
    hre.ethers.parseEther("0.01"),   // Much higher
  ];
  
  // We can't easily call the Prover directly without the exact ABI
  // But we can check if the issue is fee-related by trying different amounts
  console.log("\nNote: To test the Prover directly, we need the exact ABI.");
  console.log("Check BaseScan for successful transactions:");
  console.log("https://sepolia.basescan.org/address/" + BASE_SEPOLIA_PROVER);
  console.log("\nOr check SEDA documentation for the correct interface.");
}

main().catch(console.error);

