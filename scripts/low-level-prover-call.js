const hre = require("hardhat");

async function main() {
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";
  const addresses = require("../addresses.json");
  const marketInfo = require("../seda-market.json");
  const [signer] = await hre.ethers.getSigners();

  // Get oracle program ID
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);
  const oracleType = hre.ethers.id(marketInfo.oracleType);
  const programId = await sedaModule.dataRequestPrograms(oracleType);

  // Get parameters
  const GAS_PRICE = await sedaModule.GAS_PRICE();
  const EXEC_GAS_LIMIT = await sedaModule.EXEC_GAS_LIMIT();
  const TALLY_GAS_LIMIT = await sedaModule.TALLY_GAS_LIMIT();
  const REPLICATION_FACTOR = await sedaModule.REPLICATION_FACTOR();

  console.log("Building SEDA request...");
  
  // Build the RequestInputs struct
  const execInputs = hre.ethers.toUtf8Bytes(marketInfo.oracleData);
  const tallyInputs = "0x00";
  const consensusFilter = "0x00";
  const memo = hre.ethers.solidityPacked(["bytes32"], [marketInfo.conditionId]);

  // Encode the struct manually
  const abiCoder = hre.ethers.AbiCoder.defaultAbiCoder();
  const encodedInputs = abiCoder.encode(
    [
      "tuple(bytes32,bytes32,uint256,uint64,uint64,uint16,bytes,bytes,bytes,bytes)"
    ],
    [[
      programId,              // execProgramId
      programId,              // tallyProgramId
      GAS_PRICE,             // gasPrice
      EXEC_GAS_LIMIT,        // execGasLimit
      TALLY_GAS_LIMIT,       // tallyGasLimit
      REPLICATION_FACTOR,     // replicationFactor
      execInputs,            // execInputs
      tallyInputs,           // tallyInputs
      consensusFilter,       // consensusFilter
      memo                   // memo
    ]]
  );

  // Try to get the function selector for postRequest
  // Common pattern: keccak256("postRequest((bytes32,bytes32,uint256,uint64,uint64,uint16,bytes,bytes,bytes,bytes))")[0:4]
  const functionSig = "postRequest((bytes32,bytes32,uint256,uint64,uint64,uint16,bytes,bytes,bytes,bytes))";
  const selector = hre.ethers.id(functionSig).slice(0, 10);
  
  console.log("Function selector:", selector);
  console.log("Encoded inputs length:", encodedInputs.length);
  
  // Try low-level call
  const fee = hre.ethers.parseEther("0.01");
  const data = selector + encodedInputs.slice(2);
  
  console.log("\nAttempting low-level call...");
  try {
    const tx = await signer.sendTransaction({
      to: BASE_SEPOLIA_PROVER,
      value: fee,
      data: data,
      gasLimit: 500000
    });
    
    console.log("[OK] Transaction sent!");
    console.log("TX Hash:", tx.hash);
    const receipt = await tx.wait();
    console.log("[SUCCESS] Transaction confirmed!");
    console.log("Gas used:", receipt.gasUsed.toString());
    
    // Try to decode the return value (requestId)
    if (receipt.logs.length > 0) {
      console.log("\nEvents emitted:", receipt.logs.length);
    }
  } catch (error) {
    console.log("\n[ERROR] Low-level call failed:");
    console.log("Message:", error.message);
    
    // Try to decode revert reason
    if (error.data) {
      console.log("Error data:", error.data);
      // Try to decode as string
      try {
        const reason = hre.ethers.toUtf8String("0x" + error.data.slice(138));
        console.log("Revert reason:", reason);
      } catch (e) {
        console.log("Could not decode revert reason");
      }
    }
    
    // Try static call to get revert reason
    try {
      await signer.call({
        to: BASE_SEPOLIA_PROVER,
        value: fee,
        data: data
      });
    } catch (staticError) {
      console.log("\nStatic call error:", staticError.message);
      if (staticError.data && staticError.data.length > 138) {
        try {
          const reason = hre.ethers.toUtf8String("0x" + staticError.data.slice(138));
          console.log("Decoded revert reason:", reason);
        } catch (e) {
          console.log("Could not decode");
        }
      }
    }
  }
}

main().catch(console.error);

