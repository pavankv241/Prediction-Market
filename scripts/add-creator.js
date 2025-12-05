const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const addresses = require("../addresses.json");

  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);

  const tx = await factory.addMarketCreator(deployer.address);
  await tx.wait();

  console.log(`✅ Added ${deployer.address} as market creator`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
