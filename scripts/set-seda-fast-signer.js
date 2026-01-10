/**
 * Set SEDA FAST Signer Address
 * 
 * This script sets the SEDA FAST public key address for signature verification.
 * Get the public key from SEDA FAST /info endpoint and convert it to an Ethereum address.
 * 
 * Usage:
 *   SEDA_FAST_SIGNER_ADDRESS=0x... \
 *   npx hardhat run scripts/set-seda-fast-signer.js --network skaleBaseSepolia
 */

const hre = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("SET SEDA FAST SIGNER ADDRESS");
  console.log("=".repeat(80));
  console.log();

  const signerAddress = process.env.SEDA_FAST_SIGNER_ADDRESS;

  if (!signerAddress) {
    console.error("ERROR: SEDA_FAST_SIGNER_ADDRESS environment variable required");
    console.error();
    console.error("To get the signer address:");
    console.error("  - Check your SEDA dashboard/email for 'Signer Public Key'");
    console.error("  - It should be an Ethereum address (0x...)");
    console.error("  - Or get it from SEDA FAST credentials");
    console.error();
    console.error("Example:");
    console.error("  SEDA_FAST_SIGNER_ADDRESS=0x1234... npx hardhat run scripts/set-seda-fast-signer.js --network skaleBaseSepolia");
    process.exit(1);
  }

  const addresses = require("../addresses.json");
  const [deployer] = await hre.ethers.getSigners();

  console.log("Network:", hre.network.name);
  console.log("Deployer:", deployer.address);
  console.log("New Signer Address:", signerAddress);
  console.log();

  const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
  const sedaModule = SEDAModule.attach(addresses.sedaModule);

  // Check current signer (may fail if contract not initialized, that's OK)
  let currentSigner = hre.ethers.ZeroAddress;
  try {
    currentSigner = await sedaModule.sedaFastSigner();
    console.log("Current Signer:", currentSigner === hre.ethers.ZeroAddress ? "(not set)" : currentSigner);
  } catch (error) {
    console.log("Current Signer: (could not read - may not be initialized yet)");
  }
  console.log();

  try {
    console.log("Setting new signer address...");
    
    // Verify function exists
    const iface = sedaModule.interface;
    const func = iface.getFunction("setSedaFastSigner");
    if (!func) {
      throw new Error("Function setSedaFastSigner not found in contract ABI");
    }
    console.log("Function signature:", func.format());
    
    // Encode the function call manually to verify encoding
    const encodedData = iface.encodeFunctionData("setSedaFastSigner", [signerAddress]);
    console.log("Encoded function data:", encodedData);
    
    // Try to estimate gas first
    try {
      const gasEstimate = await sedaModule.setSedaFastSigner.estimateGas(signerAddress);
      console.log("Estimated gas:", gasEstimate.toString());
    } catch (estimateError) {
      console.log("Gas estimation failed:", estimateError.message);
      if (estimateError.data) {
        console.log("Error data:", estimateError.data);
      }
      // Try to decode the error if possible
      try {
        const decoded = iface.parseError(estimateError.data);
        console.log("Decoded error:", decoded);
      } catch (e) {
        // Ignore decode errors
      }
    }
    
    const tx = await sedaModule.setSedaFastSigner(signerAddress, { gasLimit: 200000 });
    console.log("Transaction hash:", tx.hash);
    console.log("Transaction data length:", tx.data.length);
    
    const receipt = await tx.wait();
    console.log("Gas used:", receipt.gasUsed.toString());
    console.log("[OK] Signer address updated!");
    console.log();

    // Verify
    const newSigner = await sedaModule.sedaFastSigner();
    console.log("Verification:");
    console.log("  New Signer:", newSigner);
    console.log("  Match:", newSigner.toLowerCase() === signerAddress.toLowerCase() ? "YES" : "NO");
    console.log();

    console.log("=".repeat(80));
    console.log("SUCCESS!");
    console.log("=".repeat(80));
    console.log();
    console.log("You can now use resolveWithExternalResultSigned() with signature verification");

  } catch (error) {
    console.error("\nERROR: Failed to set signer address");
    console.error("Message:", error.message);
    if (error.reason) {
      console.error("Reason:", error.reason);
    }
    if (error.data) {
      console.error("Error data:", error.data);
    }
    if (error.transaction) {
      console.error("Transaction:", error.transaction);
    }
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

