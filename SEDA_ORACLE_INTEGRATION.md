# SEDA Oracle Integration for Sports Prediction Markets

## Table of Contents

1. [System Requirements](#1-system-requirements)
2. [Overview](#2-overview)
3. [Current Implementation](#3-current-implementation)
4. [SEDA Integration Changes](#4-seda-integration-changes)
5. [Components to Deploy on Hyperliquid](#5-components-to-deploy-on-hyperliquid)
6. [Off-Chain Components](#6-off-chain-components)
7. [WASM Programs for Sports APIs](#7-wasm-programs-for-sports-apis)
8. [End-to-End Flow](#8-end-to-end-flow)
9. [Resolution Flow](#9-resolution-flow)

---

## 1. System Requirements

### Infrastructure Components

**On Hyperliquid (EVM Chain):**
- SEDA Prover Contract (bridge between our contracts and SEDA network)
- SEDAResolutionModule Contract (our custom resolution logic)
- MarketFactory Contract (updated with resolution module support)

**Off-Chain Services:**
- SEDA Solver Node running 24/7 on VPS (2GB RAM, 2 CPU minimum)
- Monitoring service for Solver health
- Funded wallet for callback gas transactions

**SEDA Network:**
- WASM programs deployed (one per sport type or API)
- SEDA validator network support for Hyperliquid

**External Dependencies:**
- Sports data APIs (ESPN, The Odds API, etc.)
- Reliable RPC endpoint for Hyperliquid

### Verification Steps

Before starting integration, verify SEDA supports Hyperliquid:

```bash
curl https://api.testnet.seda.xyz/chains
# Look for: { "chain_id": "hyperliquid-testnet", ... }
```

If not listed, contact SEDA team on Discord to request integration.

---

## 2. Overview

### What is SEDA?

SEDA is a decentralized oracle network that allows smart contracts to request off-chain data through a validator network. Unlike traditional oracles that push data on-chain periodically, SEDA uses a request-response model where you explicitly request data when needed.

### SEDA Architecture for Our Use Case

SEDA Core Network consists of three interdependent subsystems:

```
Our Contracts → SEDA Prover Contract → SEDA's Solver Network → SEDA Chain → Overlay Network → External API
                                                                      ↓
Our Contracts ← (Pull Result) ← SEDA Prover Contract ← SEDA's Solver Network ← Cryptographic Proof ← SEDA Chain
```

**Key Components:**

1. **SEDA Prover Contract** - Smart contract on Hyperliquid that receives requests and stores verified results
2. **SEDA Chain** - Canonical ledger where data request settlement occurs
3. **Overlay Network** - Distributed system responsible for HTTP fetches from data sources (executes WASM programs)
4. **SEDA's Solver Network** - Routing layer that forwards requests from our chain to SEDA and relays results back (operated by SEDA, not by us)
5. **Oracle Programs** - Custom data-fetching logic compiled to WebAssembly (written in Rust)

### Why SEDA for Sports Markets?

**Decentralization:** Multiple overlay nodes independently verify game results through the overlay network, eliminating single point of failure.

**Flexibility:** Each sport can have its own Oracle Program with custom API logic (hockey uses NHL API, football uses NFL API, etc.).

**Cryptographic Security:** Results are batched on SEDA Chain with tamper-proof resistance and signed by validators before being relayed back.

**Consensus Mechanism:** Built-in consensus checking ensures ≥66% agreement among nodes before accepting results.

**Pull-Based Model:** Unlike push oracles, SEDA uses a request-response model where you explicitly request data when needed and pull results when ready.

---

## 3. Current Implementation

### Current Market Data Structure

```solidity
struct Market {
    address fpmm;           // FPMM contract address
    uint32 createdAt;       // Market creation timestamp
    uint32 endTime;         // When betting closes
    uint8 outcomeCount;     // 2 for binary, 3 for win/draw/lose
    bool resolved;          // Resolution status
    address creator;        // Market creator
    uint256 winningOutcome; // Final outcome (set during resolution)
}

mapping(bytes32 => Market) public markets;
```

### Current Resolution Flow

**Admin-based resolution:**
1. Market ends at `endTime`
2. Admin calls `resolveMarket(conditionId, winningOutcome)` within 7-day window
3. If admin doesn't resolve, anyone can call `invalidateExpiredMarket()` after 7 days

**Limitations:**
- Single admin controls all resolutions
- Manual process prone to delays
- Requires trust in admin's accuracy

---

## 4. SEDA Integration Changes

### Updated Market Data Structure

We need to track which oracle is responsible for each market:

```solidity
struct Market {
    address fpmm;
    uint32 createdAt;
    uint32 endTime;
    uint8 outcomeCount;
    bool resolved;
    address creator;
    uint256 winningOutcome;
    bytes32 oracleType;     // NEW: keccak256("hockey"), keccak256("football"), etc.
    bytes oracleData;       // NEW: Encoded API parameters (gameId, apiUrl, etc.)
}
```

**OracleType Examples:**
- `keccak256("hockey")` → Uses NHL API WASM program
- `keccak256("football")` → Uses NFL API WASM program
- `keccak256("basketball")` → Uses NBA API WASM program

**OracleData Format:**
Stores JSON string encoded as bytes. Example for hockey:
```json
{"apiUrl": "https://api-web.nhle.com/v1", "gameId": "2023020001"}
```

### MarketFactory Updates

**Add resolution module support:**

```solidity
// New storage
mapping(address => bool) public resolutionModules;

// New modifier
modifier onlyResolutionModule() {
    require(resolutionModules[msg.sender] || msg.sender == admin, "!auth");
    _;
}

// Admin function to register SEDA module
function setResolutionModule(address module, bool enabled) external onlyAdmin {
    resolutionModules[module] = enabled;
}

// Internal function callable by SEDA module
function resolveMarketInternal(
    bytes32 conditionId,
    uint256 winningOutcome
) public onlyResolutionModule nonReentrant {
    // ... existing resolution logic
}

// Keep existing admin function
function resolveMarket(bytes32 conditionId, uint256 winningOutcome)
    external onlyAdmin nonReentrant
{
    resolveMarketInternal(conditionId, winningOutcome);
}
```

### Creating Markets with Oracle Data

**Updated createMarket function:**

```solidity
function createMarket(
    string memory question,
    string[] memory outcomeNames,
    uint32 endTime,
    uint256 initialLiquidity,
    bytes32 oracleType,        // NEW
    bytes memory oracleData    // NEW
) external payable nonReentrant returns (bytes32 conditionId) {
    // ... existing validation and creation logic

    markets[conditionId] = Market({
        fpmm: address(fpmm),
        createdAt: uint32(block.timestamp),
        endTime: endTime,
        outcomeCount: uint8(outcomeNames.length),
        resolved: false,
        creator: msg.sender,
        winningOutcome: type(uint256).max,
        oracleType: oracleType,      // Store oracle type
        oracleData: oracleData       // Store oracle params
    });

    // ... rest of creation logic
}
```

---

## 5. Components to Deploy on Hyperliquid

### 1. SEDA Prover Contract

**IMPORTANT:** Before deploying your own Prover, check if one already exists for Hyperliquid:

1. Visit the [Prover Contract Deployments](https://docs.seda.xyz/home/for-developers/seda-core/prover-contract-deployments) page
2. Look for Hyperliquid testnet/mainnet in the list
3. If found, use the existing `coreAddress` - **you don't need to deploy your own**
4. If not listed, contact the SEDA team on Discord to request deployment

**If you need to deploy your own** (or for testing), use the SEDA Starter Kit:

```bash
git clone git@github.com:sedaprotocol/seda-starter-kit.git
cd seda-starter-kit/integrations/evm-hardhat
bun install

# Configure deployment
cp .env.example .env
# Edit: HYPERLIQUID_RPC_URL, DEPLOYER_PRIVATE_KEY

# Deploy
bun run deploy
# Save the deployed address: SEDA_PROVER_ADDRESS=0x...
```

**What it does:** Acts as bridge between our contracts and SEDA network, stores verified results that we can pull using `getResult()`.

### 2. SEDAResolutionModule Contract

Our custom contract that handles resolution requests using SEDA's **pull-based model**:

**Key functions:**
- `requestResolution()` - Anyone can call after market ends to post a data request to SEDA
- `fulfillResolution()` - Anyone can call to pull the result from SEDA and resolve the market
- `fallbackResolution()` - Admin backup if SEDA times out (1 hour)
- `getResolutionFee()` - Query estimated SEDA fee before submitting request

**Critical implementation details:**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./ISedaCore.sol";
import "./SedaDataTypes.sol";
import "./IMarketFactory.sol";

contract SEDAResolutionModule {
    ISedaCore public sedaCore;
    IMarketFactory public marketFactory;
    address public admin;

    // Oracle Program IDs for each sport
    mapping(bytes32 => bytes32) public dataRequestPrograms; // oracleType => programId

    // Resolution requests
    struct ResolutionRequest {
        bytes32 requestId;       // SEDA request ID
        uint256 requestedAt;     // When request was made
        bool fulfilled;          // Whether resolved
        uint256 result;          // Final outcome
    }

    mapping(bytes32 => ResolutionRequest) public resolutionRequests; // conditionId => request

    // SEDA request parameters (adjust based on your needs)
    uint256 public constant GAS_PRICE = 2000;              // aSEDA per gas unit
    uint64 public constant EXEC_GAS_LIMIT = 10000000000000;
    uint64 public constant TALLY_GAS_LIMIT = 10000000000000;
    uint16 public constant REPLICATION_FACTOR = 3;         // 3 overlay nodes

    uint256 public constant SEDA_TIMEOUT = 1 hours;

    event ResolutionRequested(bytes32 indexed conditionId, bytes32 indexed requestId);
    event ResolutionFulfilled(bytes32 indexed conditionId, uint256 outcome);
    event FallbackResolution(bytes32 indexed conditionId, uint256 outcome);

    constructor(
        address _sedaCoreAddress,  // SEDA Prover address from step 1
        address _marketFactory,    // Our existing factory
        address _admin
    ) {
        sedaCore = ISedaCore(_sedaCoreAddress);
        marketFactory = IMarketFactory(_marketFactory);
        admin = _admin;
    }

    // Register Oracle Program for a sport (admin only)
    function registerDataProgram(bytes32 oracleType, bytes32 programId) external {
        require(msg.sender == admin, "!admin");
        dataRequestPrograms[oracleType] = programId;
    }

    // Step 1: Request resolution from SEDA (anyone can call after market ends)
    function requestResolution(
        bytes32 conditionId,
        bytes32 oracleType,
        string calldata oracleDataJSON
    ) external payable {
        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(block.timestamp >= market.endTime, "Market not ended");
        require(!market.resolved, "Already resolved");
        require(resolutionRequests[conditionId].requestId == bytes32(0), "Request exists");

        bytes32 programId = dataRequestPrograms[oracleType];
        require(programId != bytes32(0), "Unknown oracle type");

        // Build SEDA request using proper SedaDataTypes struct
        SedaDataTypes.RequestInputs memory inputs = SedaDataTypes.RequestInputs(
            programId,                          // execProgramId (Oracle Program ID)
            programId,                          // tallyProgramId (same for most cases)
            GAS_PRICE,                          // gasPrice (aSEDA tokens per gas unit)
            EXEC_GAS_LIMIT,                     // execGasLimit
            TALLY_GAS_LIMIT,                    // tallyGasLimit
            REPLICATION_FACTOR,                 // replicationFactor (number of nodes)
            bytes(oracleDataJSON),              // execInputs (JSON string as bytes)
            hex"00",                            // tallyInputs (empty for most cases)
            hex"00",                            // consensusFilter (None)
            abi.encodePacked(conditionId)       // memo (store conditionId for reference)
        );

        // Post request to SEDA Prover (payment included)
        bytes32 requestId = sedaCore.postRequest{value: msg.value}(inputs);

        // Store request for later fulfillment
        resolutionRequests[conditionId] = ResolutionRequest({
            requestId: requestId,
            requestedAt: block.timestamp,
            fulfilled: false,
            result: type(uint256).max
        });

        emit ResolutionRequested(conditionId, requestId);
    }

    // Step 2: Pull result from SEDA and resolve market (anyone can call once ready)
    function fulfillResolution(bytes32 conditionId) external {
        ResolutionRequest storage request = resolutionRequests[conditionId];
        require(request.requestId != bytes32(0), "No request");
        require(!request.fulfilled, "Already fulfilled");

        // PULL result from SEDA Prover (not a callback!)
        SedaDataTypes.Result memory result = sedaCore.getResult(request.requestId);

        // CRITICAL: Check consensus (≥66% agreement per SEDA docs)
        require(result.consensus, "No consensus reached");

        // Decode result: SEDA returns uint128 in first 16 bytes
        uint256 outcome = uint256(uint128(bytes16(result.result)));

        // Validate outcome
        IMarketFactory.Market memory market = marketFactory.markets(conditionId);
        require(
            outcome < market.outcomeCount || outcome == type(uint256).max,
            "Invalid outcome"
        );

        // Mark fulfilled
        request.fulfilled = true;
        request.result = outcome;

        // Resolve market
        marketFactory.resolveMarketInternal(conditionId, outcome);

        emit ResolutionFulfilled(conditionId, outcome);
    }

    // Fallback: Admin can resolve if SEDA times out
    function fallbackResolution(bytes32 conditionId, uint256 outcome) external {
        require(msg.sender == admin, "!admin");

        ResolutionRequest storage request = resolutionRequests[conditionId];
        require(request.requestId != bytes32(0), "No request");
        require(!request.fulfilled, "Already fulfilled");
        require(block.timestamp >= request.requestedAt + SEDA_TIMEOUT, "Too early");

        request.fulfilled = true;
        request.result = outcome;

        marketFactory.resolveMarketInternal(conditionId, outcome);

        emit FallbackResolution(conditionId, outcome);
    }

    // Helper: Estimated fee (based on official docs: ~0.0003 ETH)
    function getResolutionFee() public pure returns (uint256) {
        // Actual fee may vary: request fee + result fee + batch fee
        return 0.0003 ether;
    }
}
```

**Key differences from push oracles:**
- ✅ **Two-step process**: `requestResolution()` posts the request, `fulfillResolution()` pulls the result
- ✅ **No callbacks**: SEDA doesn't call back into your contract - you must pull results using `getResult()`
- ✅ **Consensus checking**: Always check `result.consensus` before using the data
- ✅ **Proper result decoding**: SEDA returns `uint128` in first 16 bytes of the result

### 3. Update MarketFactory

Deploy new version with resolution module support, or upgrade existing:

```solidity
// Register SEDA module
factory.setResolutionModule(sedaModuleAddress, true);
```

---

## 6. SEDA's Infrastructure (No Setup Required)

### Important: You DO NOT Need to Run Infrastructure

**SEDA's Solver Network is already running** - it's part of SEDA's core infrastructure, similar to how Chainlink has keeper networks.

**What SEDA's Solvers do automatically:**
1. ✅ Monitor SEDA Prover contracts on all supported chains (including Hyperliquid)
2. ✅ Forward data requests from Prover contracts to SEDA Chain
3. ✅ Relay verified results back to Prover contracts
4. ✅ Pay gas costs for relaying results (this is part of SEDA's service)

**What you need to do:**
1. Deploy contracts (Prover + SEDAResolutionModule) - see Section 5
2. Call `postRequest()` to submit data requests
3. Call `getResult()` to pull results
4. That's it! SEDA's infrastructure handles everything in between

**Official documentation confirms:**
> "A data request starts a life-cycle via either a Push Solver triggering the request on predefined intervals, or a Pull Solver watching for published data requests."
>
> "The data result is relayed back to the Prover Contract on the target chain via Solvers."

**No 24/7 monitoring required. No wallet funding required. No Solver deployment required.**

---

## 7. WASM Programs for Sports APIs

### Multi-Sport Architecture

Each sport requires its own WASM program because:
- Different APIs have different response formats
- Each sport has unique rules (hockey has shootouts, football has overtime, etc.)
- Different consensus logic (some sports allow draws, others don't)

### Hockey Oracle (NHL API)

**IMPORTANT:** SEDA Oracle Programs must be written in **Rust** using the `seda-sdk-rs` crate. The AssemblyScript SDK (`as-sdk`) is deprecated.

**WASM Program ID:** `0xhockey123...` (assigned after deployment)

**src/lib.rs** - Main Oracle Program logic:

```rust
use seda_sdk_rs::*;
use serde::{Deserialize, Serialize};
use serde_json;

#[derive(Deserialize)]
struct OracleInput {
    api_url: String,
    game_id: String,
}

#[derive(Deserialize)]
struct GameData {
    #[serde(rename = "gameState")]
    game_state: String,
    #[serde(rename = "homeTeam")]
    home_team: TeamData,
    #[serde(rename = "awayTeam")]
    away_team: TeamData,
}

#[derive(Deserialize)]
struct TeamData {
    score: u32,
}

#[derive(Serialize)]
struct ExecutionResult {
    outcome: u32,
    home_score: u32,
    away_score: u32,
}

// Execution phase: Fetch game data and determine outcome
#[no_mangle]
pub extern "C" fn execute() {
    // Get inputs from the data request
    let inputs = Process::get_inputs();
    let input_str = String::from_utf8(inputs).expect("Invalid UTF-8 input");
    let params: OracleInput = serde_json::from_str(&input_str)
        .expect("Failed to parse input JSON");

    // Fetch game data from NHL API
    let url = format!("{}/gamecenter/{}/landing", params.api_url, params.game_id);
    let response = http_fetch(&url).expect("HTTP fetch failed");

    let game_data: GameData = serde_json::from_slice(&response)
        .expect("Failed to parse game data");

    // Check if game is final
    if game_data.game_state != "OFF" && game_data.game_state != "FINAL" {
        Process::error("Game not finished".to_string());
        return;
    }

    // Determine winner (0 = home wins, 1 = away wins)
    let outcome = if game_data.home_team.score > game_data.away_team.score {
        0
    } else {
        1
    };

    // Return result for tally phase
    let result = ExecutionResult {
        outcome,
        home_score: game_data.home_team.score,
        away_score: game_data.away_team.score,
    };

    let result_json = serde_json::to_string(&result).expect("Serialization failed");
    Process::success(result_json.into_bytes());
}

// Tally phase: Aggregate results from multiple nodes
#[no_mangle]
pub extern "C" fn tally() {
    // Get reveals from all execution nodes
    let reveals = get_reveals();

    let mut vote_counts: std::collections::HashMap<u32, u32> = std::collections::HashMap::new();

    // Count votes for each outcome
    for reveal in reveals {
        let reveal_str = String::from_utf8(reveal).expect("Invalid UTF-8 in reveal");
        let exec_result: ExecutionResult = serde_json::from_str(&reveal_str)
            .expect("Failed to parse reveal");

        *vote_counts.entry(exec_result.outcome).or_insert(0) += 1;
    }

    // Find majority outcome (need >50% consensus)
    let total_votes = vote_counts.values().sum::<u32>();
    let consensus_threshold = (total_votes / 2) + 1;

    let mut majority_outcome = 0u32;
    let mut max_votes = 0u32;

    for (outcome, count) in vote_counts.iter() {
        if *count > max_votes {
            max_votes = *count;
            majority_outcome = *outcome;
        }
    }

    if max_votes < consensus_threshold {
        Process::error("No consensus reached".to_string());
        return;
    }

    // Return result as uint128 (16 bytes) per SEDA convention
    // Solidity will read this as uint128(bytes16(result.result))
    let mut result_bytes = vec![0u8; 16];
    result_bytes[15] = majority_outcome as u8; // Little-endian u128

    Process::success(result_bytes);
}
```

### Football Oracle (NFL API)

**WASM Program ID:** `0xfootball456...`

The Football Oracle follows the same Rust structure as the Hockey Oracle, but with NFL API-specific logic. Adjust the API endpoint and JSON parsing to match the NFL/ESPN API format.

**Key differences:**
- Different API URL structure (`/events/{gameId}` vs `/gamecenter/{gameId}/landing`)
- Different JSON response format
- Check `status.type.state === "post"` for game completion

The `execute()` and `tally()` functions follow the same pattern as shown in the Hockey example above.

### Deploying WASM Programs

**Prerequisites:**
- Rust toolchain installed
- `wasm32-wasip1` target: `rustup target add wasm32-wasip1`
- Bun or npm for dev tools
- SEDA Starter Kit

**Step 1: Set up Oracle Program project**

```bash
# Clone SEDA Starter Kit
git clone git@github.com:sedaprotocol/seda-starter-kit.git
cd seda-starter-kit

# Install dependencies
bun install

# Create new Oracle Program (or use examples)
cd oracle-programs
mkdir hockey-oracle
cd hockey-oracle

# Initialize Cargo project
cargo init --lib
```

**Step 2: Configure Cargo.toml**

```toml
[package]
name = "hockey-oracle"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
seda-sdk-rs = "0.1"
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"

[profile.release]
opt-level = "z"
lto = true
```

**Step 3: Implement src/lib.rs** (see Hockey Oracle example above)

**Step 4: Build and test**

```bash
# Build WASM binary
cargo build --release --target wasm32-wasip1

# Test locally (use SEDA dev tools)
cargo xtask test hockey-oracle --input '{"apiUrl":"https://api-web.nhle.com/v1","gameId":"2023020001"}'
```

**Step 5: Deploy to SEDA Network**

```bash
# From starter kit root
cargo xtask deploy hockey-oracle --network testnet

# Output: Oracle Program deployed with ID: 0xhockey123...

# Repeat for other sports
cargo xtask deploy football-oracle --network testnet
# Output: Oracle Program deployed with ID: 0xfootball456...
```

**Note:** Deployment requires SEDA mnemonic set in `.env` file. See SEDA Starter Kit README for details.

### Registering Programs with Resolution Module

```solidity
// After deploying SEDAResolutionModule
sedaModule.registerDataProgram(
    keccak256("hockey"),
    "0xhockey123..."  // Program ID from SEDA deployment
);

sedaModule.registerDataProgram(
    keccak256("football"),
    "0xfootball456..."
);
```

---

## 8. End-to-End Flow

### Scenario: Adding Two Markets (Hockey and Football)

#### Step 1: Deploy and Register Oracle Programs

**For Hockey:**
```bash
# Using SEDA Starter Kit with Rust
cd seda-starter-kit

# Build Oracle Program
cargo build --release --target wasm32-wasip1 -p hockey-oracle

# Test locally
cargo xtask test hockey-oracle --input '{"apiUrl":"https://api-web.nhle.com/v1","gameId":"2023020001"}'

# Deploy to SEDA Network
cargo xtask deploy hockey-oracle --network testnet
# Returns: Oracle Program deployed with ID: 0xhockey123...
```

**For Football:**
```bash
# Build and test
cargo build --release --target wasm32-wasip1 -p football-oracle
cargo xtask test football-oracle --input '{"apiUrl":"https://sports.api.espn.com","gameId":"401547417"}'

# Deploy
cargo xtask deploy football-oracle --network testnet
# Returns: Oracle Program deployed with ID: 0xfootball456...
```

**Register both programs:**
```javascript
// Using ethers.js
await sedaModule.registerDataProgram(
    ethers.utils.id("hockey"),
    "0xhockey123..."
);

await sedaModule.registerDataProgram(
    ethers.utils.id("football"),
    "0xfootball456..."
);
```

#### Step 2: Create Hockey Market

**Frontend call:**
```javascript
const hockeyMarket = await factory.createMarket(
    "Toronto Maple Leafs vs Boston Bruins - Jan 15, 2024",
    ["Toronto Wins", "Boston Wins"],
    1705363200,  // endTime (game start time)
    ethers.utils.parseEther("100"),  // initial liquidity
    ethers.utils.id("hockey"),  // oracleType
    ethers.utils.toUtf8Bytes(JSON.stringify({
        apiUrl: "https://api-web.nhle.com/v1",
        gameId: "2023020690"
    })),  // oracleData
    { value: ethers.utils.parseEther("100") }
);
```

**What gets stored:**
```solidity
markets[conditionId] = {
    fpmm: 0xabc...,
    createdAt: 1705276800,
    endTime: 1705363200,
    outcomeCount: 2,
    resolved: false,
    creator: 0x...,
    winningOutcome: MAX_UINT256,
    oracleType: keccak256("hockey"),
    oracleData: bytes('{"apiUrl":"https://api-web.nhle.com/v1","gameId":"2023020690"}')
}
```

#### Step 3: Create Football Market

**Frontend call:**
```javascript
const footballMarket = await factory.createMarket(
    "Kansas City Chiefs vs Buffalo Bills - Jan 21, 2024",
    ["Chiefs Win", "Bills Win"],
    1705881600,  // endTime
    ethers.utils.parseEther("200"),
    ethers.utils.id("football"),  // Different oracle type
    ethers.utils.toUtf8Bytes(JSON.stringify({
        apiUrl: "https://sports.api.espn.com",
        gameId: "401547520"
    })),
    { value: ethers.utils.parseEther("200") }
);
```

**What gets stored:**
```solidity
markets[conditionId2] = {
    // ... similar structure
    oracleType: keccak256("football"),  // Different oracle
    oracleData: bytes('{"apiUrl":"https://sports.api.espn.com","gameId":"401547520"}')
}
```

#### Step 4: Request Resolution (After Hockey Game Ends)

**Part A: Submit data request to SEDA (anyone can call after endTime):**

```javascript
// Get market data
const market = await factory.markets(hockeyConditionId);

// Decode oracle data
const oracleDataJSON = ethers.utils.toUtf8String(market.oracleData);

// Get required fee (approximately 0.0003 ETH)
const fee = await sedaModule.getResolutionFee();

// Submit request to SEDA
const tx = await sedaModule.requestResolution(
    hockeyConditionId,
    market.oracleType,      // keccak256("hockey")
    oracleDataJSON,         // '{"apiUrl":"...","gameId":"..."}'
    { value: fee }
);

const receipt = await tx.wait();
console.log("Request submitted to SEDA");
```

**What happens on-chain:**
1. SEDAResolutionModule validates market has ended
2. Looks up Oracle Program ID for "hockey" → `0xhockey123...`
3. Calls `sedaCore.postRequest()` with proper `SedaDataTypes.RequestInputs`
4. SEDA Prover stores the request and emits event
5. **SEDA's Solver Network automatically picks up the request** (not our Solver!)
6. Returns a `requestId` that's stored in `resolutionRequests` mapping

**Part B: Pull result and resolve market (after SEDA processes request):**

Wait ~15-60 seconds for SEDA to process the request, then:

```javascript
// Anyone can call this to pull the result and resolve the market
await sedaModule.fulfillResolution(hockeyConditionId);
```

**What happens:**
1. Calls `sedaCore.getResult(requestId)` to pull the result
2. Checks `result.consensus` to ensure ≥66% agreement
3. Decodes outcome from `uint128(bytes16(result.result))`
4. Validates outcome and resolves market via `marketFactory.resolveMarketInternal()`

#### Step 5: Same Process for Football Market

**Part A: Request**
```javascript
const market2 = await factory.markets(footballConditionId);
const oracleDataJSON2 = ethers.utils.toUtf8String(market2.oracleData);
const fee2 = await sedaModule.getResolutionFee();

await sedaModule.requestResolution(
    footballConditionId,
    market2.oracleType,     // keccak256("football")
    oracleDataJSON2,
    { value: fee2 }
);
```

**Part B: Fulfill (after ~15-60 seconds)**
```javascript
await sedaModule.fulfillResolution(footballConditionId);
```

**Key difference:** Uses football Oracle Program (`0xfootball456...`) which knows NFL API format.

---

## 9. Resolution Flow

### Complete Resolution Timeline (Pull-Based Model)

```
T+0: Market endTime reached
│
├─ STEP 1: User/Bot calls requestResolution() [ON-CHAIN]
│  ├─ SEDAResolutionModule: Validate market ended, not yet resolved
│  ├─ SEDAResolutionModule: Look up Oracle Program ID for oracleType
│  ├─ SEDAResolutionModule: Build SedaDataTypes.RequestInputs struct
│  └─ SEDAResolutionModule: Call sedaCore.postRequest{value: fee}(inputs)
│
├─ SEDA Prover Contract: Store request, emit event, return requestId
│  └─ requestId stored in resolutionRequests mapping
│
T+5sec: SEDA's Solver Network picks up event [OFF-CHAIN]
│  ├─ Solver (operated by SEDA): Monitor Prover contract for events
│  ├─ Solver: Forward request to SEDA Chain
│  └─ SEDA Chain: Assign request to Overlay Network
│
T+10-30sec: Overlay Network executes Oracle Program [OFF-CHAIN]
│  ├─ Node 1: Execute hockey-oracle (Rust WASM)
│  │  ├─ Parse inputs: {"apiUrl":"...","gameId":"..."}
│  │  ├─ http_fetch("https://api-web.nhle.com/v1/gamecenter/.../landing")
│  │  ├─ Parse JSON response, check gameState === "FINAL"
│  │  ├─ Determine outcome (0 = home wins, 1 = away wins)
│  │  └─ Return: {"outcome":0,"homeScore":4,"awayScore":2}
│  │
│  ├─ Nodes 2-3: Same process independently
│  └─ All nodes submit reveals to SEDA Chain
│
T+35sec: Tally Module runs tally() [ON SEDA CHAIN]
│  ├─ Input reveals: [
│  │    '{"outcome":0}',  // Node 1
│  │    '{"outcome":0}',  // Node 2
│  │    '{"outcome":0}'   // Node 3 (unanimous)
│  │  ]
│  ├─ Count votes: outcome=0 has 3/3 (100% > 50% threshold)
│  ├─ Consensus: TRUE
│  └─ Final result: uint128(0) encoded as 16 bytes
│
T+40sec: Result batched on SEDA Chain [ON SEDA CHAIN]
│  ├─ Apply tamper-proof resistance (Merkle proofs)
│  ├─ Validators sign result batch
│  └─ Result ready for relay
│
T+45sec: SEDA's Solver relays result back [OFF-CHAIN → ON-CHAIN]
│  ├─ Solver: Fetch verified result from SEDA Chain
│  ├─ Solver: Submit result to Prover Contract on Hyperliquid
│  └─ Prover: Store result with cryptographic proof
│
T+50sec: RESULT IS NOW AVAILABLE (but market not yet resolved)
│  └─ Can call sedaCore.getResult(requestId) to retrieve it
│
T+55sec: STEP 2: User/Bot calls fulfillResolution() [ON-CHAIN]
│  ├─ SEDAResolutionModule: Call sedaCore.getResult(requestId)
│  │
│  └─ SEDAResolutionModule.fulfillResolution():
│     ├─ Check: result.consensus === true ✓
│     ├─ Decode: outcome = uint256(uint128(bytes16(result.result))) → 0
│     ├─ Validate: outcome < outcomeCount ✓
│     └─ Call: factory.resolveMarketInternal(conditionId, 0)
│
T+60sec: Market resolved!
│  ├─ MarketResolved event emitted
│  ├─ Conditional tokens updated
│  └─ Users can claim winnings
```

**Key insights:**
- ✅ **Two separate transactions**: `requestResolution()` and `fulfillResolution()`
- ✅ **Pull-based, not push**: We pull results from Prover, not receive callbacks
- ✅ **SEDA's infrastructure**: Solvers and Overlay Network are operated by SEDA
- ✅ **Total time**: ~15-60 seconds depending on network conditions

### Fallback Scenario (SEDA Timeout)

```
T+0: Market endTime reached
│
├─ User calls requestResolution()
│  └─ SEDA request submitted successfully, requestId stored
│
T+30sec: Attempt to fulfill
│  ├─ User calls fulfillResolution()
│  ├─ sedaCore.getResult(requestId) returns result with consensus: false
│  └─ Transaction reverts: "No consensus reached"
│
T+2min: Still no consensus (API issues, network problems, etc.)
│  └─ Periodic checks of getResult() continue to show consensus: false
│
T+60min: SEDA_TIMEOUT reached (1 hour since request)
│  └─ Admin can now call fallbackResolution()
│
Admin calls fallbackResolution(conditionId, outcome):
│  ├─ Check: block.timestamp >= requestedAt + SEDA_TIMEOUT ✓
│  ├─ Check: !fulfilled ✓
│  ├─ Admin manually verifies outcome from NHL API off-chain
│  └─ Call: factory.resolveMarketInternal(conditionId, outcome)
│
Market resolved via fallback
│  └─ FallbackResolution event emitted
```

**When to use fallback:**
- SEDA overlay nodes can't reach consensus (contradictory API responses)
- External API is down or returning errors
- Network connectivity issues prevent Oracle Program execution
- SEDA Chain experiencing downtime (rare)

### Key Resolution Parameters

**In SEDAResolutionModule.sol:**
```solidity
// SEDA request configuration
uint256 public constant GAS_PRICE = 2000;              // aSEDA tokens per gas unit
uint64 public constant EXEC_GAS_LIMIT = 10000000000000;  // Gas for execute()
uint64 public constant TALLY_GAS_LIMIT = 10000000000000; // Gas for tally()
uint16 public constant REPLICATION_FACTOR = 3;         // Number of overlay nodes
bytes public constant CONSENSUS_FILTER = hex"00";      // None (≥66% required)

uint256 public constant SEDA_TIMEOUT = 1 hours;  // Fallback timeout
```

**Fee Structure:**

Based on official SEDA docs, typical fees are:
- Request Fee: ~0.0001 ETH (posting to SEDA)
- Result Fee: ~0.0001 ETH (relaying result back)
- Batch Fee: ~0.0001 ETH (cryptographic proofs)
- **Total: ~0.0003 ETH per resolution**

```solidity
function getResolutionFee() public pure returns (uint256) {
    // Simplified fee estimate - actual fees may vary
    return 0.0003 ether;
}
```

Fee varies based on:
- Oracle Program complexity (execution time, API calls)
- Gas limits (execGasLimit, tallyGasLimit)
- Replication factor (more nodes = higher cost)
- SEDA network demand
- Chain-specific gas prices

---

## Summary

This integration enables decentralized, multi-sport oracle resolution using SEDA's pull-based oracle architecture:

### Key Components

1. **SEDA Prover Contract** (on Hyperliquid)
   - Check for existing deployment first
   - Acts as bridge to SEDA network
   - Stores verified results for pulling

2. **SEDAResolutionModule Contract** (our custom contract)
   - Two-step resolution: `requestResolution()` → `fulfillResolution()`
   - Pull-based model: calls `getResult()` to retrieve results
   - Consensus checking: validates `result.consensus` before using data
   - Fallback mechanism: admin can resolve if SEDA times out

3. **Oracle Programs** (Rust WASM on SEDA network)
   - Written in Rust using `seda-sdk-rs`
   - One program per sport (hockey, football, etc.)
   - Each program fetches from sport-specific API
   - Tally phase aggregates results from multiple nodes

4. **SEDA's Infrastructure** (operated by SEDA, not by us)
   - Solver Network: relays requests and results automatically
   - Overlay Network: executes Oracle Programs and fetches data
   - SEDA Chain: settlement layer with cryptographic proofs
   - We don't run any infrastructure - just deploy contracts and call functions

### Integration Steps

1. Deploy (or use existing) SEDA Prover Contract on Hyperliquid
2. Deploy SEDAResolutionModule with Prover address
3. Build Oracle Programs in Rust for each sport
4. Deploy Oracle Programs to SEDA Network
5. Register Oracle Program IDs in SEDAResolutionModule
6. Update MarketFactory to store `oracleType` and `oracleData`
7. When market ends: call `requestResolution()` to post request
8. Wait ~15-60 seconds for SEDA to process
9. Call `fulfillResolution()` to pull result and resolve market

### Critical Differences from Traditional Oracles

- ✅ **Pull-based, not push**: We pull results, no callbacks
- ✅ **Two transactions**: Request then fulfill (not automatic)
- ✅ **No infrastructure**: SEDA's Solvers handle everything
- ✅ **Consensus built-in**: Check `result.consensus` before using data
- ✅ **Rust-only**: Oracle Programs must use `seda-sdk-rs`

**The system supports unlimited sports** by deploying new Oracle Programs (in Rust) and registering them with unique oracle type identifiers. Each sport can have custom API logic, scoring rules, and data parsing.
