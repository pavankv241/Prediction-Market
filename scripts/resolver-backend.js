/**
 * SEDA FAST Backend Resolver Script
 * 
 * Simple Node.js script to resolve markets using SEDA FAST API
 * Can be run manually, via cron, or triggered by events
 * 
 * Usage:
 *   SEDA_FAST_API_KEY=your_key \
 *   SEDA_FAST_PROGRAM_ID=your-program-id \
 *   CONDITION_ID=0x... \
 *   npx hardhat run scripts/resolver-backend.js --network skaleBaseSepolia
 */

const hre = require("hardhat");
const { ethers } = require("hardhat");

async function main() {
  // Config from environment variables
  const sedaFastApiKey = process.env.SEDA_FAST_API_KEY || process.env.SEDA_FAST_API;
  const conditionId = process.env.CONDITION_ID;
  
  // Determine API URL based on API key format or explicit setting
  let sedaFastApiUrl = process.env.SEDA_FAST_API_URL;
  
  if (!sedaFastApiUrl) {
    // Auto-detect based on API key format
    if (sedaFastApiKey && sedaFastApiKey.startsWith("fast_test_")) {
      sedaFastApiUrl = "https://fast-api.testnet.seda.xyz";
    } else if (sedaFastApiKey && sedaFastApiKey.startsWith("fast_")) {
      sedaFastApiUrl = "https://fast-api.mainnet.seda.xyz";
    } else {
      // Default to testnet if unknown
      sedaFastApiUrl = "https://fast-api.testnet.seda.xyz";
    }
  } else {
    // Normalize URL if old format is used
    if (sedaFastApiUrl.includes("/fast/v1")) {
      if (sedaFastApiUrl.includes("testnet")) {
        sedaFastApiUrl = "https://fast-api.testnet.seda.xyz";
      } else if (sedaFastApiUrl.includes("mainnet")) {
        sedaFastApiUrl = "https://fast-api.mainnet.seda.xyz";
      } else {
        // Default based on API key
        if (sedaFastApiKey && sedaFastApiKey.startsWith("fast_test_")) {
          sedaFastApiUrl = "https://fast-api.testnet.seda.xyz";
        } else {
          sedaFastApiUrl = "https://fast-api.mainnet.seda.xyz";
        }
      }
      console.log("WARNING: Converted API URL format to:", sedaFastApiUrl);
    }
    // Ensure it's one of the correct formats
    if (!sedaFastApiUrl.includes("fast-api.testnet.seda.xyz") &&
        !sedaFastApiUrl.includes("fast-api.mainnet.seda.xyz")) {
      console.log("WARNING: Invalid API URL format, using testnet default");
      sedaFastApiUrl = "https://fast-api.testnet.seda.xyz";
    }
  }

  // Validation
  if (!sedaFastApiKey) {
    console.error("ERROR: SEDA_FAST_API_KEY or SEDA_FAST_API required");
    process.exit(1);
  }
  if (!conditionId) {
    console.error("ERROR: CONDITION_ID required");
    process.exit(1);
  }

  const addresses = require("../addresses.json");
  const [wallet] = await hre.ethers.getSigners();

  console.log("Resolving market:", conditionId);
  console.log("Relayer:", wallet.address);
  console.log();

  // Get market info to extract inputs and determine oracle type
  const Factory = await hre.ethers.getContractFactory("MarketFactory");
  const factory = Factory.attach(addresses.factory);
  const market = await factory.markets(conditionId);

  if (market.fpmm === ethers.ZeroAddress) {
    console.error("ERROR: Market not found");
    process.exit(1);
  }

  // Get oracle type to determine which Program ID to use
  const oracleType = market.oracleType;
  
  // Select Program ID based on oracle type (compare with hashed oracle type names)
  let sedaFastProgramId;
  const hockeyOracleType = ethers.id("hockey");
  const footballOracleType = ethers.id("football");
  
  // Compare bytes32 hashes directly
  if (oracleType.toLowerCase() === hockeyOracleType.toLowerCase()) {
    sedaFastProgramId = process.env.SEDA_FAST_PROGRAM_ID_HOCKEY || process.env.SEDA_FAST_PROGRAM_ID;
    console.log("Oracle Type: Hockey");
    console.log("Using Program ID: SEDA_FAST_PROGRAM_ID_HOCKEY");
  } else if (oracleType.toLowerCase() === footballOracleType.toLowerCase()) {
    sedaFastProgramId = process.env.SEDA_FAST_PROGRAM_ID_FOOTBALL || process.env.SEDA_FAST_PROGRAM_ID;
    console.log("Oracle Type: Football");
    console.log("Using Program ID: SEDA_FAST_PROGRAM_ID_FOOTBALL");
  } else {
    sedaFastProgramId = process.env.SEDA_FAST_PROGRAM_ID;
    console.log("Oracle Type:", oracleType.substring(0, 20) + "... (Unknown)");
    console.log("Using default Program ID: SEDA_FAST_PROGRAM_ID");
  }

  if (!sedaFastProgramId) {
    console.error("ERROR: SEDA_FAST_PROGRAM_ID or sport-specific Program ID required");
    console.error("  For hockey: Set SEDA_FAST_PROGRAM_ID_HOCKEY");
    console.error("  For football: Set SEDA_FAST_PROGRAM_ID_FOOTBALL");
    console.error("  Or set SEDA_FAST_PROGRAM_ID as fallback");
    process.exit(1);
  }

  console.log("Using Program ID:", sedaFastProgramId.substring(0, 20) + "...");
  console.log();

  // Get oracle data for inputs - this should be the exact format the oracle expects
  const oracleData = await factory.oracleData(conditionId);
  let matchInputs = {};
  
  try {
    const oracleDataString = ethers.toUtf8String(oracleData);
    if (oracleDataString) {
      matchInputs = JSON.parse(oracleDataString);
      // Remove conditionId if present - oracle programs don't need it
      delete matchInputs.conditionId;
    }
  } catch (e) {
    // If not JSON, use raw data
    matchInputs = { data: oracleData };
  }
  
  // Verify required fields based on oracle type
  if (oracleType.toLowerCase() === hockeyOracleType.toLowerCase()) {
    // Hockey oracle expects: api_url, game_id
    if (!matchInputs.api_url || !matchInputs.game_id) {
      console.error("ERROR: Hockey oracle requires 'api_url' and 'game_id' in oracle data");
      process.exit(1);
    }
  } else if (oracleType.toLowerCase() === footballOracleType.toLowerCase()) {
    // Football oracle expects: api_url, game_id
    if (!matchInputs.api_url || !matchInputs.game_id) {
      console.error("ERROR: Football oracle requires 'api_url' and 'game_id' in oracle data");
      process.exit(1);
    }
  }

  try {
    // 1. Call SEDA Fast API
    console.log("Calling SEDA FAST API...");
    
    // Prepare inputs for execInputs parameter
    // According to SEDA FAST API docs:
    // - GET: execInputs can be UTF-8 string (auto-converted) or hex with 0x prefix
    // - We'll use UTF-8 JSON string directly (URL-encoded) with inputEncoding=utf8
    let execInputsParam = "";
    
    if (Object.keys(matchInputs).length > 0) {
      const inputsJson = JSON.stringify(matchInputs);
      console.log("  Input JSON:", inputsJson);
      
      // Send as UTF-8 string (URL-encoded) - API will auto-convert to hex
      // Use inputEncoding=utf8 to ensure it's treated as UTF-8, not hex
      execInputsParam = `&execInputs=${encodeURIComponent(inputsJson)}&inputEncoding=utf8`;
    }

    // Construct API endpoint
    const baseUrl = sedaFastApiUrl.replace(/\/$/, '');
    const apiEndpoint = `${baseUrl}/execute?execProgramId=${sedaFastProgramId}${execInputsParam}&includeDebugInfo=true`;
    console.log("  API URL:", sedaFastApiUrl);
    console.log("  Endpoint:", apiEndpoint.substring(0, 150) + "...");
    console.log("  Inputs:", JSON.stringify(matchInputs, null, 2));
    console.log();

    let fetch;
    if (typeof globalThis.fetch === 'function') {
      fetch = globalThis.fetch;
    } else {
      fetch = require('node-fetch');
    }

    const response = await fetch(apiEndpoint, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${sedaFastApiKey}`,
        'Accept': 'application/json'
      }
    });

    const responseText = await response.text();
    let apiResponse;
    try {
      apiResponse = JSON.parse(responseText);
    } catch (e) {
      throw new Error(`API returned invalid JSON: ${response.status} ${response.statusText} - ${responseText.substring(0, 200)}`);
    }

    // Handle 599 responses - these can still have valid execute results even if tally failed
    if (!response.ok && response.status !== 599) {
      throw new Error(`API failed: ${response.status} ${response.statusText} - ${responseText.substring(0, 500)}`);
    }

    // For 599 (FailedExecutionResponse), check if execute phase succeeded
    if (response.status === 599 && apiResponse._tag === 'FailedExecutionResponse') {
      console.log("WARNING: API returned 599 (FailedExecutionResponse), but checking execute phase...");
      if (!apiResponse.data || !apiResponse.data.execute || apiResponse.data.execute.exitCode !== 0) {
        // Execute also failed - throw error
        const errorDetails = apiResponse.data?.execute?.stderr || apiResponse.data?.dataResult?.exitCode || 'Unknown error';
        throw new Error(`Oracle Program execution failed: ${errorDetails}`);
      }
      console.log("[OK] Execute phase succeeded despite 599 status (tally phase may have failed)");
      
      // Log tally phase error details for debugging
      if (apiResponse.data?.tally) {
        const tally = apiResponse.data.tally;
        if (tally.exitCode !== 0) {
          console.log("  Tally phase error details:");
          console.log(`    Exit Code: ${tally.exitCode}`);
          if (tally.stderr) {
            console.log(`    Stderr: ${tally.stderr}`);
          }
          if (tally.stdout) {
            console.log(`    Stdout: ${tally.stdout}`);
          }
          console.log();
        }
      }
    }

    // Parse response structure - handle both _tag wrapped responses and direct responses
    let dataResult, executeResult, tallyResult, signature, responseData;
    
    if (apiResponse._tag === 'ExecuteResponse' || apiResponse._tag === 'FailedExecutionResponse') {
      // Response is wrapped in a tagged structure
      responseData = apiResponse.data || apiResponse;
      dataResult = responseData.dataResult;
      executeResult = responseData.execute;
      tallyResult = responseData.tally;
      signature = responseData.signature || apiResponse.signature;
    } else {
      // Direct response structure (like in the image - top level fields)
      responseData = apiResponse;
      // Look for execute/tally in nested keys (like "01") or direct
      const nestedKey = Object.keys(apiResponse).find(k => k !== 'consensus' && k !== 'exitCode' && k !== 'version' && k !== 'result' && k !== 'signature' && k !== 'paybackAddress' && k !== 'sedaPayload' && k !== 'drId' && k !== 'gasUsed' && k !== 'blockHeight' && k !== 'blockTimestamp');
      if (nestedKey && apiResponse[nestedKey]) {
        executeResult = apiResponse[nestedKey].execute;
        tallyResult = apiResponse[nestedKey].tally;
      } else {
        executeResult = apiResponse.execute;
        tallyResult = apiResponse.tally;
      }
      // For direct responses, construct dataResult from top-level fields
      dataResult = {
        drId: apiResponse.drId,
        version: apiResponse.version || "0.0.1",
        consensus: apiResponse.consensus !== undefined ? apiResponse.consensus : true,
        exitCode: apiResponse.exitCode,
        result: apiResponse.result || "",
        blockHeight: apiResponse.blockHeight || "0",
        blockTimestamp: apiResponse.blockTimestamp,
        gasUsed: apiResponse.gasUsed || "0",
        paybackAddress: apiResponse.paybackAddress || "",
        sedaPayload: apiResponse.sedaPayload || ""
      };
      signature = apiResponse.signature;
    }
    
    if (!responseData) {
      throw new Error("Invalid response structure from SEDA FAST");
    }

    // For SEDA FAST, we can use execute result even if tally fails
    // Check execute phase first (this is what actually runs the oracle)
    let resultHex;
    let outcome;

    if (executeResult && executeResult.exitCode === 0 && executeResult.result) {
      // Execute phase succeeded - parse the result
      resultHex = executeResult.result;
      console.log("Execute phase succeeded!");
      console.log("Execute result (hex):", resultHex.substring(0, 100) + "...");
      
      try {
        // Try to parse as JSON first (our oracle returns JSON)
        const resultBytes = Buffer.from(resultHex.replace('0x', ''), 'hex');
        const resultJson = resultBytes.toString('utf8');
        console.log("Execute result (JSON):", resultJson);
        
        const resultObj = JSON.parse(resultJson);
        if (typeof resultObj.outcome === 'number') {
          outcome = resultObj.outcome;
          console.log("Parsed outcome from JSON:", outcome);
          console.log("  Home score:", resultObj.home_score);
          console.log("  Away score:", resultObj.away_score);
        } else {
          throw new Error("No 'outcome' field in JSON result");
        }
      } catch (jsonError) {
        // If not JSON, try parsing as u128 (16-byte little-endian)
        console.log("Result is not JSON, parsing as u128...");
        const resultBytes = Buffer.from(resultHex.replace('0x', ''), 'hex');
        if (resultBytes.length >= 16) {
          const outcomeBytes = resultBytes.slice(-16);
          outcome = Number(BigInt('0x' + outcomeBytes.toString('hex')));
        } else {
          outcome = Number(BigInt('0x' + resultHex.replace('0x', '')));
        }
        console.log("Parsed outcome from u128:", outcome);
      }
    } else if (dataResult && dataResult.exitCode === 0 && dataResult.result) {
      // Fallback to dataResult if execute result not available
      resultHex = dataResult.result || apiResponse.data.result;
      console.log("Using dataResult (execute result not available)");
      
      try {
        const resultBytes = Buffer.from(resultHex.replace('0x', ''), 'hex');
        const resultJson = resultBytes.toString('utf8');
        const resultObj = JSON.parse(resultJson);
        outcome = resultObj.outcome;
      } catch (e) {
        // Parse as u128
        const resultBytes = Buffer.from(resultHex.replace('0x', ''), 'hex');
        if (resultBytes.length >= 16) {
          const outcomeBytes = resultBytes.slice(-16);
          outcome = Number(BigInt('0x' + outcomeBytes.toString('hex')));
        } else {
          outcome = Number(BigInt('0x' + resultHex.replace('0x', '')));
        }
      }
    } else {
      // Both failed - show error details
      const errorMsg = [];
      if (executeResult && executeResult.exitCode !== 0) {
        errorMsg.push(`Execute phase failed (exitCode: ${executeResult.exitCode})`);
        if (executeResult.stderr) {
          errorMsg.push(`Stderr: ${executeResult.stderr}`);
        }
      }
      if (tallyResult && tallyResult.exitCode !== 0) {
        errorMsg.push(`Tally phase failed (exitCode: ${tallyResult.exitCode})`);
        if (tallyResult.stderr) {
          errorMsg.push(`Tally stderr: ${tallyResult.stderr}`);
        }
      }
      throw new Error(`Oracle Program execution failed:\n${errorMsg.join('\n')}`);
    }

    if (typeof outcome !== 'number') {
      throw new Error(`Could not parse outcome from result: ${resultHex}`);
    }

    // Ensure signature is in correct format (0x-prefixed hex string or bytes)
    if (!signature) {
      throw new Error("Signature not found in API response");
    }
    const signatureBytes = signature.startsWith('0x') ? signature : '0x' + signature;
    
    // Get timestamp from execute result or dataResult
    const timestampMs = dataResult?.blockTimestamp || (executeResult ? Date.now() : Date.now());
    const timestamp = Math.floor(Number(timestampMs) / 1000); // Convert ms to seconds

    // Calculate Data Result ID according to SEDA FAST specification
    // For 599 responses where execute succeeds but tally fails, we need to use execute phase data
    // The signature might be over the failed dataResult, OR over a successful one
    // Let's try using the actual dataResult first (as returned), and if that fails, we can try constructing from execute
    
    // Use dataResult as returned - this is what the signature is computed over
    const dataResultForId = dataResult || {};
    
    // Get drId - it might be in dataResult, or we need to calculate it
    // For now, use the drId from dataResult if available
    let drId = dataResultForId.drId;
    
    // If drId is not available, we might need to calculate it from the request parameters
    // But for now, let's use what's in the response or a fallback
    if (!drId) {
      // Try to get from nested response structure or use zero hash as fallback
      drId = responseData?.id || responseData?.drId || ethers.ZeroHash;
    }
    
    // Helper function to convert value to buffer with specific byte length
    function bigIntToBuffer(value, bytes) {
      const bigIntVal = BigInt(value.toString());
      const hex = bigIntVal.toString(16);
      return Buffer.from(hex.padStart(bytes * 2, '0'), 'hex');
    }
    
    // Reconstruct Data Result ID - IMPORTANT: Use the actual dataResult fields as they appear in the response
    // The signature is computed over these exact values, even if they represent a failed tally
    const version = dataResultForId.version || "0.0.1";
    const consensus = dataResultForId.consensus !== undefined ? dataResultForId.consensus : true;
    const exitCode = dataResultForId.exitCode !== undefined ? dataResultForId.exitCode : (executeResult?.exitCode || 0);
    
    // CRITICAL: For signature verification, use dataResult.result (even if empty for failed tally)
    // But note: if execute succeeded, we might need to use execute.result for a valid signature
    // However, the signature from SEDA FAST is over the dataResult structure as returned
    // So we MUST use dataResult.result for signature verification, not execute.result
    const resultHexForId = dataResultForId.result || "0x"; // Use dataResult.result for signature verification
    const blockHeight = dataResultForId.blockHeight || "0"; // Always 0 for SEDA FAST
    const blockTimestamp = dataResultForId.blockTimestamp || timestampMs.toString();
    const gasUsed = dataResultForId.gasUsed || executeResult?.gasUsed || "0";
    const paybackAddress = dataResultForId.paybackAddress || "0x0000000000000000000000000000000000000000";
    const sedaPayload = dataResultForId.sedaPayload || "0x";
    
    // Build the concatenated fields - all must be buffers/bytes
    const versionHash = Buffer.from(ethers.getBytes(ethers.keccak256(ethers.toUtf8Bytes(version)))); // 32 bytes
    const drIdBytes = Buffer.from(ethers.getBytes(drId.startsWith('0x') ? drId : '0x' + drId)); // 32 bytes
    const consensusByte = Buffer.from([consensus ? 1 : 0]); // 1 byte
    const exitCodeByte = Buffer.from([exitCode & 0xFF]); // 1 byte (ensure single byte)
    const resultHash = Buffer.from(ethers.getBytes(ethers.keccak256(resultHexForId.startsWith('0x') ? resultHexForId : '0x' + resultHexForId))); // 32 bytes
    const blockHeightBytes = bigIntToBuffer(blockHeight, 8); // 8 bytes
    const blockTimestampBytes = bigIntToBuffer(blockTimestamp, 8); // 8 bytes
    const gasUsedBytes = bigIntToBuffer(gasUsed, 16); // 16 bytes
    const paybackHash = Buffer.from(ethers.getBytes(ethers.keccak256(paybackAddress))); // 32 bytes
    const sedaPayloadHash = Buffer.from(ethers.getBytes(ethers.keccak256(sedaPayload || "0x"))); // 32 bytes
    
    // Concatenate all fields
    const concatenated = Buffer.concat([
      versionHash,
      drIdBytes,
      consensusByte,
      exitCodeByte,
      resultHash,
      blockHeightBytes,
      blockTimestampBytes,
      gasUsedBytes,
      paybackHash,
      sedaPayloadHash
    ]);
    
    // Hash the concatenated result
    const dataResultId = ethers.keccak256(concatenated);
    
    console.log("  Data Result ID calculated:", dataResultId);
    
    // Debug: Log the fields used for Data Result ID calculation
    console.log("  Data Result ID calculation fields:");
    console.log("    version:", version);
    console.log("    drId:", drId.substring(0, 20) + "...");
    console.log("    consensus:", consensus);
    console.log("    exitCode:", exitCode);
    console.log("    result (first 50 chars):", resultHexForId.substring(0, 50) + "...");
    console.log("    blockHeight:", blockHeight);
    console.log("    blockTimestamp:", blockTimestamp);
    console.log("    gasUsed:", gasUsed);
    console.log("    paybackAddress:", paybackAddress);
    console.log("    sedaPayload:", sedaPayload);
    console.log("  Full API response structure:");
    console.log("    _tag:", apiResponse._tag);
    console.log("    data.execute exists:", !!executeResult);
    console.log("    data.tally exists:", !!tallyResult);
    console.log("    data.dataResult exists:", !!dataResult);
    console.log("    signature exists:", !!signature);
    
    // For 599 responses with successful execute but failed tally:
    // The signature might be invalid because it's over the failed dataResult
    // We have two options:
    // 1. Use unsigned resolution (bypass signature check)
    // 2. Try to construct a successful dataResult from execute phase and verify against that
    // But the signature is over the actual dataResult as returned, so option 1 might be necessary
    
    // For 599 responses where execute succeeds but tally fails:
    // The signature is over the failed dataResult, so it won't verify correctly
    // We should use unsigned resolution in this case
    let useUnsignedResolution = false;
    if (response.status === 599 && executeResult && executeResult.exitCode === 0 && dataResult && dataResult.exitCode !== 0) {
      console.log("  WARNING: 599 response with successful execute but failed tally.");
      console.log("  WARNING: Signature is over failed dataResult (empty result, exitCode 1).");
      console.log("  WARNING: Will use unsigned resolution instead of signature verification.");
      useUnsignedResolution = true;
    }

    console.log("SEDA FAST Response:");
    console.log("  Outcome:", outcome, "(0 = Home/Leafs Win, 1 = Away/Senators Win)");
    console.log("  Signature:", signatureBytes.substring(0, 20) + "..." + signatureBytes.substring(signatureBytes.length - 20));
    console.log("  Timestamp:", new Date(timestamp * 1000).toISOString());
    console.log();

    // 2. Submit signed result on-chain
    console.log("Submitting to contract...");
    const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
    const sedaModule = SEDAModule.attach(addresses.sedaModule);

    console.log("  Condition ID:", conditionId);
    console.log("  Outcome:", outcome);
    console.log("  Signature length:", signatureBytes.length, "chars");
    console.log("  Timestamp:", timestamp);
    
    // Get current block timestamp for comparison
    const currentBlock = await hre.ethers.provider.getBlock('latest');
    const currentBlockTimestamp = currentBlock.timestamp;
    console.log("  Current block timestamp:", currentBlockTimestamp);
    console.log("  Timestamp delta:", timestamp - currentBlockTimestamp, "seconds");
    console.log();

    // Use unsigned resolution for 599 responses with failed tally (signature won't verify)
    if (useUnsignedResolution) {
      console.log("Using unsigned resolution (relayer authentication)...");
      
      // Check if we're the owner or relayer
      const owner = await sedaModule.owner();
      const relayer = await sedaModule.relayer();
      const isAuthorized = wallet.address.toLowerCase() === owner.toLowerCase() || 
                          (relayer !== ethers.ZeroAddress && wallet.address.toLowerCase() === relayer.toLowerCase());
      
      if (!isAuthorized) {
        throw new Error("Not authorized to use unsigned resolution. Must be owner or relayer.");
      }
      
      const tx = await sedaModule.resolveWithExternalResult(
        conditionId,
        outcome,
        { gasLimit: 500000 }
      );
      
      console.log("Transaction sent:", tx.hash);
      const receipt = await tx.wait();
      console.log("Gas used:", receipt.gasUsed.toString());
      console.log("Block:", receipt.blockNumber);
      console.log();
      
      // Verify resolution
      const updatedMarket = await factory.markets(conditionId);
      console.log("Market resolved:", updatedMarket.resolved);
      console.log("Winning outcome:", updatedMarket.winningOutcome.toString());
      console.log();
      console.log("SUCCESS: Market resolved using unsigned resolution!");
      return;
    }
    
    // Try static call first to see if signature verification would succeed
    try {
      await sedaModule.resolveWithExternalResultSigned.staticCall(
        conditionId,
        outcome,
        dataResultId, // SEDA FAST Data Result ID
        signatureBytes, // secp256k1 ECDSA signature
        timestamp,
        { gasLimit: 500000 }
      );
      console.log("[OK] Static call succeeded - transaction should work");
    } catch (staticError) {
      console.error("[ERROR] Static call failed - transaction will revert");
      console.error("  Error:", staticError.message);
      if (staticError.reason) {
        console.error("  Reason:", staticError.reason);
      }
      // Try to decode the error
      try {
        const iface = sedaModule.interface;
        if (staticError.data) {
          const decoded = iface.parseError(staticError.data);
          console.error("  Decoded error:", decoded?.name || "Unknown");
          if (decoded && decoded.args) {
            console.error("  Error args:", decoded.args);
          }
        }
      } catch (e) {
        // Ignore decode errors
      }
      throw staticError;
    }

    const tx = await sedaModule.resolveWithExternalResultSigned(
      conditionId,
      outcome,
      dataResultId, // SEDA FAST Data Result ID
      signatureBytes, // secp256k1 ECDSA signature (no Ethereum message prefix)
      timestamp,
      { gasLimit: 500000 }
    );

    console.log("Transaction sent:", tx.hash);
    const receipt = await tx.wait();
    console.log("Gas used:", receipt.gasUsed.toString());
    console.log("Block:", receipt.blockNumber);
    console.log();

    // Verify resolution
    const updatedMarket = await factory.markets(conditionId);
    console.log("Market resolved:", updatedMarket.resolved);
    console.log("Winning outcome:", updatedMarket.winningOutcome.toString());
    console.log();
    console.log("SUCCESS: Market resolved!");

  } catch (error) {
    console.error("Resolution failed:", error.message);
    if (error.reason) {
      console.error("Reason:", error.reason);
    }
    if (error.data) {
      console.error("Error data:", error.data);
      // Try to decode revert reason if available
      try {
        const SEDAModule = await hre.ethers.getContractFactory("SEDAResolutionModule");
        const iface = SEDAModule.interface;
        const decoded = iface.parseError(error.data);
        console.error("Decoded error:", decoded);
      } catch (e) {
        // Ignore decode errors
      }
    }
    if (error.transaction) {
      console.error("Transaction:", error.transaction);
    }
    if (error.receipt) {
      console.error("Receipt status:", error.receipt.status);
      console.error("Gas used:", error.receipt.gasUsed.toString());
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
