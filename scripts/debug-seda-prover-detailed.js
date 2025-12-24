const hre = require("hardhat");

async function main() {
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");

  console.log("=== Detailed SEDA Prover Debugging ===\n");

  // Get oracle program ID
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);
  const oracleType = hre.ethers.id(marketInfo.oracleType);
  const programId = await sedaModule.dataRequestPrograms(oracleType);

  console.log("Configuration:");
  console.log("  Prover Address:", BASE_SEPOLIA_PROVER);
  console.log("  Program ID:", programId);
  console.log("  Oracle Type:", oracleType);
  console.log("  Oracle Data:", marketInfo.oracleData);

  // Get current parameters from contract
  const GAS_PRICE = await sedaModule.GAS_PRICE();
  const EXEC_GAS_LIMIT = await sedaModule.EXEC_GAS_LIMIT();
  const TALLY_GAS_LIMIT = await sedaModule.TALLY_GAS_LIMIT();
  const REPLICATION_FACTOR = await sedaModule.REPLICATION_FACTOR();

  console.log("\nSEDA Parameters:");
  console.log("  GAS_PRICE:", GAS_PRICE.toString());
  console.log("  EXEC_GAS_LIMIT:", EXEC_GAS_LIMIT.toString());
  console.log("  TALLY_GAS_LIMIT:", TALLY_GAS_LIMIT.toString());
  console.log("  REPLICATION_FACTOR:", REPLICATION_FACTOR.toString());

  // Try to create a minimal ABI for the Prover
  // The Prover might have a different interface
  const proverABI = [
    "function postRequest((bytes32,bytes32,uint256,uint64,uint64,uint16,bytes,bytes,bytes,bytes) memory) external payable returns (bytes32)"
  ];

  try {
    const prover = new hre.ethers.Contract(BASE_SEPOLIA_PROVER, proverABI, await hre.ethers.getSigner());
    
    // Build request inputs
    const execInputs = hre.ethers.toUtf8Bytes(marketInfo.oracleData);
    const tallyInputs = "0x00";
    const consensusFilter = "0x00";
    const memo = hre.ethers.solidityPacked(["bytes32"], [marketInfo.conditionId]);

    const inputs = [
      programId,              // execProgramId
      programId,              // tallyProgramId
      GAS_PRICE,             // gasPrice
      EXEC_GAS_LIMIT,        // execGasLimit
      TALLY_GAS_LIMIT,       // tallyGasLimit
      REPLICATION_FACTOR,    // replicationFactor
      execInputs,            // execInputs
      tallyInputs,          // tallyInputs
      consensusFilter,      // consensusFilter
      memo                   // memo
    ];

    console.log("\nAttempting direct Prover call...");
    const fee = hre.ethers.parseEther("0.01");
    
    try {
      // Try static call first
      const result = await prover.postRequest.staticCall(inputs, { value: fee });
      console.log("[OK] Static call succeeded! Request ID would be:", result);
    } catch (staticError) {
      console.log("\n[ERROR] Static call failed:");
      console.log("  Message:", staticError.message);
      if (staticError.reason) {
        console.log("  Reason:", staticError.reason);
      }
      if (staticError.data) {
        console.log("  Data:", staticError.data);
        // Try to decode
        try {
          const decoded = hre.ethers.AbiCoder.defaultAbiCoder().decode(["string"], "0x" + staticError.data.slice(138));
          console.log("  Decoded:", decoded);
        } catch (e) {
          console.log("  Could not decode error data");
        }
      }
    }
  } catch (error) {
    console.log("\n[ERROR] Could not create Prover contract interface:");
    console.log("  Message:", error.message);
    console.log("\nPossible issues:");
    console.log("  1. Prover contract has different interface");
    console.log("  2. Need to check SEDA EVM contracts repo for correct ABI");
    console.log("  3. Parameters might be invalid");
  }

  console.log("\n=== Next Steps ===");
  console.log("1. Check SEDA EVM contracts: https://github.com/sedaprotocol/seda-evm-contracts");
  console.log("2. Verify Prover ABI matches our interface");
  console.log("3. Check BaseScan for successful transactions to see parameters used");
  console.log("4. Contact SEDA team for Base Sepolia-specific requirements");
}

main().catch(console.error);

