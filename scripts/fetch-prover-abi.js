const hre = require("hardhat");

async function main() {
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";
  
  console.log("Attempting to fetch Prover contract ABI from BaseScan API...");
  console.log("Address:", BASE_SEPOLIA_PROVER);
  
  // Try to get contract ABI from BaseScan API
  const baseScanAPI = "https://api-sepolia.basescan.org/api";
  const apiKey = process.env.BASE_SEPOLIA_ETHERSCAN_API_KEY || "YourApiKeyToken";
  
  try {
    const response = await fetch(
      `${baseScanAPI}?module=contract&action=getabi&address=${BASE_SEPOLIA_PROVER}&apikey=${apiKey}`
    );
    const data = await response.json();
    
    if (data.status === "1" && data.result) {
      const abi = JSON.parse(data.result);
      console.log("\n[SUCCESS] Retrieved ABI from BaseScan!");
      console.log("ABI length:", abi.length, "functions");
      
      // Find postRequest function
      const postRequest = abi.find(f => f.name === "postRequest");
      if (postRequest) {
        console.log("\npostRequest function found:");
        console.log("  Type:", postRequest.type);
        console.log("  Inputs:", JSON.stringify(postRequest.inputs, null, 2));
        console.log("  Outputs:", JSON.stringify(postRequest.outputs, null, 2));
        
        // Save ABI to file
        const fs = require('fs');
        fs.writeFileSync('seda-prover-abi.json', JSON.stringify(abi, null, 2));
        console.log("\n[OK] ABI saved to seda-prover-abi.json");
      } else {
        console.log("\n[WARN] postRequest function not found in ABI");
        console.log("Available functions:", abi.filter(f => f.type === "function").map(f => f.name).join(", "));
      }
    } else {
      console.log("\n[ERROR] Could not retrieve ABI from BaseScan");
      console.log("Response:", data);
      console.log("\nNote: Contract might not be verified on BaseScan");
      console.log("Try checking manually: https://sepolia.basescan.org/address/" + BASE_SEPOLIA_PROVER);
    }
  } catch (error) {
    console.log("\n[ERROR] Failed to fetch ABI:");
    console.log("  Message:", error.message);
    console.log("\nAlternative: Check BaseScan manually or use SEDA SDK");
  }
}

main().catch(console.error);

