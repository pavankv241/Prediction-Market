const hre = require("hardhat");

async function main() {
  const addresses = require("../addresses.json");
  const [deployer] = await hre.ethers.getSigners();
  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);
  
  try {
    const owner = await sedaModule.owner();
    console.log("Owner:", owner);
    console.log("Deployer:", deployer.address);
    console.log("Is Owner:", owner.toLowerCase() === deployer.address.toLowerCase());
  } catch (e) {
    console.error("Error:", e.message);
  }
}

main().catch(console.error);
