const hre = require("hardhat");

async function main() {
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";
  
  console.log("Inspecting SEDA Prover contract on Base Sepolia...");
  console.log("Address:", BASE_SEPOLIA_PROVER);
  
  // Get contract code
  const code = await hre.ethers.provider.getCode(BASE_SEPOLIA_PROVER);
  console.log("\nContract Code Length:", code.length, "bytes");
  
  // Try to read some common view functions
  // Note: We don't have the exact ABI, so we'll try common patterns
  
  // Check if it's a proxy
  const implementationSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
  try {
    const impl = await hre.ethers.provider.getStorage(BASE_SEPOLIA_PROVER, implementationSlot);
    if (impl !== hre.ethers.ZeroHash) {
      console.log("\n[INFO] This appears to be a proxy contract");
      console.log("Implementation:", impl);
    }
  } catch (e) {
    // Not a proxy or can't read
  }
  
  // Try to call a simple view function if we can guess the interface
  // Most SEDA Provers have a function to get the chain ID or network
  console.log("\nTrying to interact with contract...");
  
  // Check recent transactions to understand usage
  console.log("\nTo debug further:");
  console.log("1. Check the contract on BaseScan: https://sepolia.basescan.org/address/" + BASE_SEPOLIA_PROVER);
  console.log("2. Look for recent transactions to see how others are calling postRequest");
  console.log("3. Check SEDA documentation for Base Sepolia-specific requirements");
}

main().catch(console.error);

