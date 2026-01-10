const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("CHECKING SEDAResolutionModule IMPLEMENTATION");
  console.log("=".repeat(80));
  console.log();

  const addresses = require("../addresses.json");
  const [deployer] = await hre.ethers.getSigners();

  console.log("Proxy Address:", addresses.sedaModule);
  console.log("Deployer:", deployer.address);
  console.log();

  // Get implementation address
  try {
    const implementationAddress = await upgrades.erc1967.getImplementationAddress(addresses.sedaModule);
    console.log("Implementation Address:", implementationAddress);
    console.log();

    // Check if implementation has code
    const code = await hre.ethers.provider.getCode(implementationAddress);
    if (code === "0x") {
      console.log("[ERROR] Implementation has no code!");
      process.exit(1);
    }
    console.log("[OK] Implementation has code (length:", code.length, "bytes)");
    console.log();

    // Try to create a contract instance pointing to the implementation
    const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
    const implementation = SEDAModule.attach(implementationAddress);

    // Test if setSedaFastSigner exists by trying to get the function
    const iface = implementation.interface;
    const setSedaFastSignerFunc = iface.getFunction("setSedaFastSigner");
    
    if (setSedaFastSignerFunc) {
      console.log("[OK] Function 'setSedaFastSigner' exists in ABI");
      console.log("   Signature:", setSedaFastSignerFunc.format());
    } else {
      console.log("[ERROR] Function 'setSedaFastSigner' NOT found in ABI");
      console.log("   This means the implementation needs to be upgraded!");
      console.log();
      
      // Try to call it directly on implementation to see if it exists
      try {
        await implementation.setSedaFastSigner.staticCall("0x0000000000000000000000000000000000000001");
        console.log("   (But static call succeeded - function might exist on-chain)");
      } catch (error) {
        console.log("   (Static call failed - function definitely doesn't exist)");
      }
    }
    console.log();

    // Also check via proxy
    console.log("Checking via Proxy:");
    const proxy = SEDAModule.attach(addresses.sedaModule);
    const proxyIface = proxy.interface;
    const proxyFunc = proxyIface.getFunction("setSedaFastSigner");
    
    if (proxyFunc) {
      console.log("[OK] Function 'setSedaFastSigner' exists in proxy ABI");
      
      // Try to read current value (this should work if function exists)
      try {
        const currentSigner = await proxy.sedaFastSigner();
        console.log("   Current signer:", currentSigner === ethers.ZeroAddress ? "(not set)" : currentSigner);
      } catch (error) {
        console.log("   [ERROR] Cannot read sedaFastSigner - function may not exist on-chain");
        console.log("   Error:", error.message);
      }
    } else {
      console.log("[ERROR] Function 'setSedaFastSigner' NOT found in proxy ABI");
    }
    console.log();

    // Compare with current source code
    console.log("Checking current source code...");
    const currentSource = SEDAModule.bytecode;
    console.log("Current bytecode length:", currentSource.length);
    
    // Try to find the function selector in bytecode
    const selector = ethers.id("setSedaFastSigner(address)").slice(0, 10);
    console.log("Function selector:", selector);
    
    if (currentSource.includes(selector.slice(2))) {
      console.log("[OK] Function selector found in current source code");
    } else {
      console.log("[ERROR] Function selector NOT found in current source code");
    }

  } catch (error) {
    console.error("ERROR:", error.message);
    process.exit(1);
  }
}

main().catch(console.error);
