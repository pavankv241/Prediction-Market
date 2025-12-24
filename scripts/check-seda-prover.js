const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);
  
  const proverAddress = await sedaModule.sedaCore();
  console.log("SEDA Prover Address in Module:", proverAddress);
  console.log("Expected Base Sepolia Prover:", "0xffDB1d9bBE4D56780143428450c4C2058061E6F3");
  
  if (proverAddress.toLowerCase() === "0xffDB1d9bBE4D56780143428450c4C2058061E6F3".toLowerCase()) {
    console.log("\n[OK] Prover address is correct!");
  } else {
    console.log("\n[ERROR] Prover address mismatch!");
    console.log("The module was deployed with the wrong Prover address.");
    console.log("You need to redeploy SEDAResolutionModule with the correct Base Sepolia Prover.");
  }
}

main().catch(console.error);

