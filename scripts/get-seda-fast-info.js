/**
 * Get SEDA FAST Public Key and Info
 * 
 * This script calls SEDA FAST /info endpoint to get their public key
 * which is needed for signature verification in your contract.
 * 
 * Usage:
 *   SEDA_FAST_API=your_api_key \
 *   npx hardhat run scripts/get-seda-fast-info.js
 */

const hre = require("hardhat");

async function main() {
  console.log("=".repeat(80));
  console.log("GETTING SEDA FAST PUBLIC KEY");
  console.log("=".repeat(80));
  console.log();

  const sedaFastApiKey = process.env.SEDA_FAST_API_KEY || process.env.SEDA_FAST_API;
  const sedaFastApiUrl = process.env.SEDA_FAST_API_URL || "https://fast-api.seda.xyz";

  if (!sedaFastApiKey) {
    console.error("ERROR: SEDA FAST API key not found!");
    console.error("Set either SEDA_FAST_API_KEY or SEDA_FAST_API in your .env file");
    process.exit(1);
  }

  console.log("Attempting to get SEDA FAST public key...");
  console.log("  API URL:", sedaFastApiUrl);
  console.log("  API Key:", sedaFastApiKey.substring(0, 10) + "...");
  console.log();
  console.log("Note: If this fails, get the Signer Public Key from:");
  console.log("  1. SEDA Dashboard (your project settings)");
  console.log("  2. Email from SEDA when you signed up");
  console.log("  3. SEDA support/Discord");
  console.log();

  try {
    // Use native fetch (Node.js 18+) or require node-fetch
    let fetch;
    if (typeof globalThis.fetch === 'function') {
      fetch = globalThis.fetch;
    } else {
      try {
        fetch = require('node-fetch');
      } catch (e) {
        console.error("ERROR: fetch is not available. Please use Node.js 18+ or install node-fetch:");
        console.error("  npm install node-fetch@2");
        process.exit(1);
      }
    }

    // Try /info endpoint (no auth required, returns public key)
    const possibleEndpoints = [
      `${sedaFastApiUrl}/info`,  // Main endpoint - no auth required
      `https://fast-api.testnet.seda.xyz/info`,  // Testnet
      `https://fast-api.mainnet.seda.xyz/info`   // Mainnet
    ];

    let response;
    let lastError;
    let workingEndpoint;

    for (const endpoint of possibleEndpoints) {
      try {
        console.log(`  Trying: ${endpoint}`);
        // /info endpoint doesn't require authentication
        response = await fetch(endpoint, {
          method: 'GET',
          headers: {
            'Accept': 'application/json'
          }
        });

        if (response.ok) {
          workingEndpoint = endpoint;
          break;
        }
      } catch (error) {
        lastError = error;
        continue;
      }
    }

    if (!response) {
      console.error("ERROR: Could not connect to any SEDA FAST endpoint");
      console.error("  Last error:", lastError?.message || "Unknown error");
      if (lastError?.code) {
        console.error("  Error code:", lastError.code);
      }
      if (lastError?.cause) {
        console.error("  Cause:", lastError.cause);
      }
      console.error();
      console.error("Tried endpoints:");
      possibleEndpoints.forEach(ep => console.error(`    - ${ep}`));
      console.error();
      console.error("Possible issues:");
      console.error("  1. Check your internet connection");
      console.error("  2. Verify SEDA_FAST_API_URL in .env is correct");
      console.error("  3. Check SEDA FAST documentation for correct API endpoint");
      console.error("  4. API might be down or endpoint changed");
      console.error("  5. Firewall or proxy blocking the connection");
      console.error();
      console.error("Note: You may need to contact SEDA support to get:");
      console.error("  - The correct API endpoint URL");
      console.error("  - How to get the public key (might be in dashboard, not via API)");
      console.error();
      console.error("Check SEDA FAST docs: https://docs.seda.xyz/home/for-developers/seda-fast");
      process.exit(1);
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error("ERROR: SEDA FAST API request failed");
      console.error("  Endpoint:", workingEndpoint);
      console.error("  Status:", response.status, response.statusText);
      console.error("  Response:", errorText);
      
      if (response.status === 401 || response.status === 403) {
        console.error();
        console.error("Authentication error - check your API key:");
        console.error("  1. Verify SEDA_FAST_API or SEDA_FAST_API_KEY in .env is correct");
        console.error("  2. Make sure you have an active SEDA FAST subscription");
        console.error("  3. Check if your API key has the correct permissions");
      }
      process.exit(1);
    }

    const info = await response.json();

    console.log("=".repeat(80));
    console.log("SEDA FAST INFO");
    console.log("=".repeat(80));
    console.log();
    console.log("Full Response:", JSON.stringify(info, null, 2));
    console.log();

    // Look for public key - should be in publicKey field
    const publicKey = info.publicKey || info.public_key;

    if (publicKey) {
      console.log("=".repeat(80));
      console.log("PUBLIC KEY FOUND");
      console.log("=".repeat(80));
      console.log();
      console.log("Public Key:", publicKey);
      console.log();

      // Convert public key to Ethereum address
      const { ethers } = require("hardhat");
      let address;

      if (publicKey.startsWith('0x') && publicKey.length === 130) {
        // Uncompressed public key (0x + 128 hex chars = 65 bytes)
        const publicKeyBytes = ethers.getBytes(publicKey);
        if (publicKeyBytes.length === 65) {
          // Remove 0x04 prefix (uncompressed public key format)
          const pubKeyWithoutPrefix = publicKeyBytes.slice(1);
          const hash = ethers.keccak256(pubKeyWithoutPrefix);
          address = '0x' + hash.slice(-40); // Last 20 bytes
        }
      } else if (publicKey.startsWith('0x') && publicKey.length === 42) {
        // It's already an Ethereum address
        address = publicKey;
      } else if (publicKey.length === 66 && (publicKey.startsWith('02') || publicKey.startsWith('03'))) {
        // Compressed public key (33 bytes, starts with 02 or 03)
        try {
          const { Point } = require('@noble/secp256k1');
          // Decompress the public key - fromHex expects hex string
          const point = Point.fromHex(publicKey);
          // Get x and y coordinates (each 32 bytes)
          const xBytes = point.x;
          const yBytes = point.y;
          // Construct uncompressed public key: x (32 bytes) + y (32 bytes) = 64 bytes
          // Convert BigInt to hex string, pad to 32 bytes each
          const xHex = xBytes.toString(16).padStart(64, '0');
          const yHex = yBytes.toString(16).padStart(64, '0');
          const uncompressedHex = xHex + yHex; // 128 hex chars = 64 bytes
          // Hash with keccak256 and take last 20 bytes
          const hash = ethers.keccak256('0x' + uncompressedHex);
          address = '0x' + hash.slice(-40);
        } catch (error) {
          console.error("Failed to decompress public key:", error.message);
          address = null;
        }
      } else {
        // Unknown format
        address = null;
      }

      if (address) {
        console.log("Derived Ethereum Address:", address);
        console.log();
        console.log("Next step: Set this address in your contract:");
        console.log(`  SEDA_FAST_SIGNER_ADDRESS=${address} \\`);
        console.log(`  npx hardhat run scripts/set-seda-fast-signer.js --network skaleBaseSepolia`);
      } else {
        console.log("Public key format:", typeof publicKey === 'string' ? publicKey.substring(0, 50) + '...' : publicKey);
        console.log("Note: Could not convert this public key format to Ethereum address");
        console.log("Check SEDA FAST documentation for conversion method");
      }
    } else {
      console.log("=".repeat(80));
      console.log("PUBLIC KEY NOT FOUND IN RESPONSE");
      console.log("=".repeat(80));
      console.log();
      console.log("The /info endpoint response doesn't contain a recognized public key field.");
      console.log("Please check SEDA FAST documentation for the correct field name.");
      console.log("Common field names to check:");
      console.log("  - publicKey");
      console.log("  - public_key");
      console.log("  - signingKey");
      console.log("  - signing_key");
      console.log("  - signer");
      console.log();
      console.log("You may need to contact SEDA support or check their docs for:");
      console.log("  - How to get the public key");
      console.log("  - How to convert it to an Ethereum address");
    }

  } catch (error) {
    console.error("ERROR: Failed to call SEDA FAST API");
    console.error("  Message:", error.message);
    if (error.stack) {
      console.error("  Stack:", error.stack);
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
