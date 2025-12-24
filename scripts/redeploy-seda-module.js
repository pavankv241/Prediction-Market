const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");
  const deploymentInfo = require("../deployment-info.json");

  // Correct Base Sepolia SEDA Prover address
  const BASE_SEPOLIA_PROVER = "0xffDB1d9bBE4D56780143428450c4C2058061E6F3";

  console.log("Redeploying SEDAResolutionModule with correct Base Sepolia Prover...");
  console.log("Factory:", addresses.factory);
  console.log("New Prover Address:", BASE_SEPOLIA_PROVER);

  // Deploy new SEDAResolutionModule
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = await SEDAModule.deploy(
    BASE_SEPOLIA_PROVER,
    addresses.factory,
    deployer.address,
    { gasLimit: 2000000 }
  );
  await sedaModule.waitForDeployment();
  const newModuleAddress = await sedaModule.getAddress();

  console.log("\n[SUCCESS] New SEDAResolutionModule deployed!");
  console.log("New Module Address:", newModuleAddress);

  // Register with Factory
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  
  console.log("\nRegistering new module with Factory...");
  const registerTx = await factory.setResolutionModule(newModuleAddress, true, { gasLimit: 100000 });
  await registerTx.wait();
  console.log("[OK] New module registered with Factory");

  // Update addresses.json
  const fs = require('fs');
  addresses.sedaModule = newModuleAddress;
  fs.writeFileSync('addresses.json', JSON.stringify(addresses, null, 2));
  console.log("\n[OK] Updated addresses.json");

  // Update deployment-info.json
  deploymentInfo.contracts.sedaModule = newModuleAddress;
  fs.writeFileSync('deployment-info.json', JSON.stringify(deploymentInfo, null, 2));
  console.log("[OK] Updated deployment-info.json");

  console.log("\nNext steps:");
  console.log("1. Re-register oracle programs: npx hardhat run scripts/register-oracle-programs.js --network baseSepolia");
  console.log("2. Then try request resolution again");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

