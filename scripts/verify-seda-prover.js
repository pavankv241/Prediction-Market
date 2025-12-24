const hre = require("hardhat");

async function main() {
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";
  
  console.log("Checking SEDA Prover contract on Base Sepolia...");
  console.log("Address:", BASE_SEPOLIA_PROVER);
  
  // Check if contract exists (has code)
  const code = await hre.ethers.provider.getCode(BASE_SEPOLIA_PROVER);
  if (code === "0x") {
    console.log("\n[ERROR] No contract code at this address!");
    console.log("The SEDA Prover might not be deployed on Base Sepolia at this address.");
  } else {
    console.log("\n[OK] Contract exists at address");
    console.log("Code length:", code.length, "bytes");
    
    // Try to call a view function if we have the interface
    try {
      // Basic check - see if we can read from it
      const balance = await hre.ethers.provider.getBalance(BASE_SEPOLIA_PROVER);
      console.log("Contract ETH balance:", hre.ethers.formatEther(balance), "ETH");
    } catch (error) {
      console.log("Could not read contract state:", error.message);
    }
  }
}

main().catch(console.error);

