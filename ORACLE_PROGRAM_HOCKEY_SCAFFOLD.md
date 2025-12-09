# NHL Hockey Oracle Program (SEDA WASM)

This document outlines the Oracle Program you'll need to build in Rust for SEDA.

## Oracle Program Structure

```rust
// File: src/lib.rs
use seda_sdk::*;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct OracleInput {
    api_url: String,  // "https://api-web.nhle.com/v1"
    game_id: String,  // "2024020123"
}

#[derive(Deserialize)]
struct GameData {
    #[serde(rename = "gameState")]
    game_state: String,  // "FINAL", "OFF", "LIVE", etc.

    #[serde(rename = "homeTeam")]
    home_team: TeamData,

    #[serde(rename = "awayTeam")]
    away_team: TeamData,
}

#[derive(Deserialize)]
struct TeamData {
    score: u32,
}

/// Execution phase: Fetch and process game data
#[no_mangle]
pub extern "C" fn execute() {
    // 1. Parse input parameters
    let inputs = Process::get_inputs();
    let params: OracleInput = match serde_json::from_slice(&inputs) {
        Ok(p) => p,
        Err(e) => {
            Process::error(format!("Failed to parse inputs: {}", e));
            return;
        }
    };

    // 2. Construct API URL
    let url = format!("{}/gamecenter/{}/landing", params.api_url, params.game_id);

    // 3. Fetch data from NHL API
    let response = match http_fetch(&url) {
        Ok(r) => r,
        Err(e) => {
            Process::error(format!("HTTP fetch failed: {}", e));
            return;
        }
    };

    // 4. Parse JSON response
    let game_data: GameData = match serde_json::from_slice(&response) {
        Ok(d) => d,
        Err(e) => {
            Process::error(format!("Failed to parse game data: {}", e));
            return;
        }
    };

    // 5. Verify game is finished
    if game_data.game_state != "OFF" && game_data.game_state != "FINAL" {
        Process::error(format!("Game not finished, state: {}", game_data.game_state));
        return;
    }

    // 6. Determine winner
    let outcome: u128 = if game_data.home_team.score > game_data.away_team.score {
        0  // Home team wins (outcome 0)
    } else if game_data.away_team.score > game_data.home_team.score {
        1  // Away team wins (outcome 1)
    } else {
        // Tie - this shouldn't happen in NHL (shootout decides), but handle gracefully
        Process::error("Game ended in a tie".to_string());
        return;
    };

    // 7. Return result
    Process::set_result(outcome.to_le_bytes().to_vec());
}

/// Tally phase: Aggregate results from multiple nodes
#[no_mangle]
pub extern "C" fn tally() {
    // Get all reveals from execution phase
    let reveals = Process::get_reveals();

    if reveals.is_empty() {
        Process::error("No reveals to tally".to_string());
        return;
    }

    // Count occurrences of each outcome
    let mut outcome_counts: std::collections::HashMap<u128, usize> =
        std::collections::HashMap::new();

    for reveal in reveals {
        if reveal.exit_code.is_success() {
            let outcome = u128::from_le_bytes(
                reveal.result[..16].try_into().unwrap_or([0u8; 16])
            );
            *outcome_counts.entry(outcome).or_insert(0) += 1;
        }
    }

    // Find most common outcome (consensus)
    let (consensus_outcome, _count) = outcome_counts
        .iter()
        .max_by_key(|(_, count)| *count)
        .unwrap_or((&0, &0));

    // Return consensus result
    Process::set_result(consensus_outcome.to_le_bytes().to_vec());
}
```

## Cargo.toml

```toml
[package]
name = "seda-oracle-nhl-hockey"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
seda-sdk = "0.1"  # Check latest version
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"

[profile.release]
opt-level = "z"     # Optimize for size
lto = true          # Enable Link Time Optimization
codegen-units = 1   # Better optimization
panic = "abort"     # Reduce binary size
strip = true        # Strip symbols
```

## Build Instructions

```bash
# Install Rust and wasm32-wasip1 target (SEDA uses wasip1, not unknown)
rustup target add wasm32-wasip1

# Build the Oracle Program
cargo build --release --target wasm32-wasip1

# Optimize the WASM binary for size
wasm-opt target/wasm32-wasip1/release/seda_oracle_nhl_hockey.wasm \
  -o target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm \
  -Oz

# Output will be at:
# target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm
```

## Testing Locally

```rust
// tests/integration_test.rs
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_game_data() {
        let sample_json = r#"{
            "gameState": "FINAL",
            "homeTeam": {"score": 3},
            "awayTeam": {"score": 2}
        }"#;

        let game_data: GameData = serde_json::from_str(sample_json).unwrap();
        assert_eq!(game_data.game_state, "FINAL");
        assert_eq!(game_data.home_team.score, 3);
        assert_eq!(game_data.away_team.score, 2);
    }

    #[test]
    fn test_determine_winner() {
        // Home team wins: outcome should be 0
        assert_eq!(determine_winner(3, 2), 0);

        // Away team wins: outcome should be 1
        assert_eq!(determine_winner(2, 3), 1);
    }
}

fn determine_winner(home_score: u32, away_score: u32) -> u128 {
    if home_score > away_score {
        0
    } else {
        1
    }
}
```

## Deployment to SEDA Network

### Prerequisites

```bash
# 1. Install SEDA SDK
bun install @seda-protocol/dev-tools

# 2. Set up environment variables
export SEDA_RPC_ENDPOINT=https://rpc.testnet.seda.xyz
export SEDA_MNEMONIC="your twelve word mnemonic phrase here"

# For mainnet (future):
# export SEDA_RPC_ENDPOINT=https://rpc.seda.xyz
```

### Deploy Oracle Program

```bash
# 1. Build optimized WASM (from Build Instructions above)
cargo build --release --target wasm32-wasip1
wasm-opt target/wasm32-wasip1/release/seda_oracle_nhl_hockey.wasm \
  -o target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm -Oz

# 2. Deploy to SEDA network using SEDA SDK
bunx seda-sdk oracle-program upload target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm

# Expected output:
# ✓ Uploading Oracle Program to the SEDA network
# ┌─────────────────┬────────────────────────────────────────────────────────────────────┐
# │ tx              │ 'EA3D08F153152936DD0D1BC047986E8CD24479ACF237D2113A3C5B2B106A55F7' │
# │ oracleProgramId │ '1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa' │
# └─────────────────┴────────────────────────────────────────────────────────────────────┘

# 3. Save the oracleProgramId - you'll need it for registration
```

### List Deployed Oracle Programs

```bash
# View all Oracle Programs you've deployed
bunx seda-sdk oracle-program list

# Expected output:
# ✓ Querying Oracle Programs from the SEDA network
# ┌─────────┬────────────────────────────────────────────────────────────────────┐
# │ (index) │ oracleProgramId                                                    │
# ├─────────┼────────────────────────────────────────────────────────────────────┤
# │ 0       │ '1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa' │
# └─────────┴────────────────────────────────────────────────────────────────────┘
```

## Register Oracle Program with Smart Contract

Once deployed to SEDA, register it with your SEDAResolutionModule:

### Option 1: Via Script

Create `scripts/register-oracle-program.js`:

```javascript
const hre = require("hardhat");
require('dotenv').config();

async function main() {
  // Get deployed contract addresses
  const addresses = require('../addresses.json');

  // Oracle Program ID from SEDA deployment
  const HOCKEY_PROGRAM_ID = "0x1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa";

  // Connect to SEDAResolutionModule
  const sedaModule = await hre.ethers.getContractAt(
    "SEDAResolutionModule",
    addresses.sedaModule
  );

  // Register Oracle Program
  console.log("Registering hockey Oracle Program...");
  const tx = await sedaModule.registerOracleProgram(
    hre.ethers.id("hockey"),  // oracleType = keccak256("hockey")
    HOCKEY_PROGRAM_ID
  );
  await tx.wait();

  console.log("✓ Oracle Program registered");
  console.log(`  Oracle Type: hockey`);
  console.log(`  Program ID: ${HOCKEY_PROGRAM_ID}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
```

Run it:

```bash
npx hardhat run scripts/register-oracle-program.js --network baseSepolia
```

### Option 2: Update Existing Script

Modify `scripts/create-seda-market.js` to include registration:

```javascript
// At the top of the script
const HOCKEY_PROGRAM_ID = "0x1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa";

// Before creating markets, register the program
console.log("Registering Oracle Program...");
const oracleType = hre.ethers.id("hockey");
const programId = HOCKEY_PROGRAM_ID;

await sedaModule.registerOracleProgram(oracleType, programId);
console.log("✓ Oracle Program registered");

// Now create market using this oracle type
const oracleData = hre.ethers.toUtf8Bytes(JSON.stringify({
  api_url: "https://api-web.nhle.com/v1",
  game_id: "2024020123"
}));

await factory.createMarket(
  question,
  outcomes,
  endTime,
  initialLiquidity,
  initialOdds,
  oracleType,    // Links to registered Program ID
  oracleData     // Parameters passed to Oracle Program
);
```

## Complete End-to-End Flow

```bash
# ===== STEP 1: Build Oracle Program =====
cd oracle-programs/hockey
rustup target add wasm32-wasip1
cargo build --release --target wasm32-wasip1
wasm-opt target/wasm32-wasip1/release/seda_oracle_nhl_hockey.wasm \
  -o target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm -Oz

# ===== STEP 2: Deploy to SEDA Network =====
export SEDA_RPC_ENDPOINT=https://rpc.testnet.seda.xyz
export SEDA_MNEMONIC="your mnemonic here"

bunx seda-sdk oracle-program upload target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm
# Save the oracleProgramId from output

# ===== STEP 3: Register with Smart Contract =====
cd ../../  # Back to project root
# Update scripts/register-oracle-program.js with the Program ID
npx hardhat run scripts/register-oracle-program.js --network baseSepolia

# ===== STEP 4: Create Market =====
npx hardhat run scripts/create-seda-market.js --network baseSepolia

# ===== STEP 5: Wait for Game to Finish =====
# (Wait for real NHL game to complete)

# ===== STEP 6: Request SEDA Resolution =====
npx hardhat run scripts/seda-request-resolution.js --network baseSepolia
# Pays ~0.0003 ETH fee
# SEDA network processes request (15-60 seconds)

# ===== STEP 7: Fulfill Resolution =====
npx hardhat run scripts/seda-fulfill-resolution.js --network baseSepolia
# Market is now resolved with verified SEDA data
```

## Error Handling

The Oracle Program handles these error cases:
- ❌ Invalid input JSON
- ❌ HTTP fetch failure
- ❌ Invalid response JSON
- ❌ Game not finished
- ❌ Unexpected game state
- ❌ Tie (shouldn't happen in NHL)

## Getting SEDA Wallet Funded

Before deploying Oracle Programs, you need:

```bash
# 1. Generate a SEDA wallet (or use existing)
# You need a 12-word mnemonic phrase

# 2. Get your SEDA address
bunx seda-sdk wallet show

# 3. Fund your wallet on testnet
# Visit: https://testnet.explorer.seda.xyz/faucet
# Enter your SEDA address and request testnet tokens

# 4. Verify balance
bunx seda-sdk wallet balance
```

## Testing the Oracle Program

Test locally before deploying to SEDA:

```bash
# Using SEDA starter kit or dev tools
cd oracle-programs/hockey

# Run local tests
cargo test

# Test with SEDA dev tools (if available)
bunx seda-sdk oracle-program test \
  target/wasm32-wasip1/release/seda_oracle_nhl_hockey-opt.wasm \
  --inputs '{"api_url":"https://api-web.nhle.com/v1","game_id":"2024020123"}'
```

## Next Steps

1. **Immediate Actions**:
   - Install `@seda-protocol/dev-tools` via bun/npm
   - Get a SEDA wallet mnemonic
   - Fund wallet on testnet via faucet
   - Build and test Oracle Program locally

2. **Deploy to SEDA Testnet**:
   - Follow "Deploy Oracle Program" section above
   - Save the Oracle Program ID
   - Register it with your SEDAResolutionModule

3. **Customize for More Sports**:
   - Duplicate for NBA: Use different API endpoints
   - Add NFL, MLB, etc. following same pattern
   - Each sport gets its own Oracle Program ID

4. **Production Readiness**:
   - Test with multiple real games on testnet
   - Monitor gas costs and timing
   - Verify consensus behavior with multiple nodes
   - Deploy to mainnet when ready

## Troubleshooting

### Build Errors

```bash
# If wasm32-wasip1 target not found:
rustup target add wasm32-wasip1

# If wasm-opt not found:
cargo install binaryen  # or: npm install -g binaryen
```

### Deployment Errors

```bash
# If "insufficient funds" error:
# Check wallet balance:
bunx seda-sdk wallet balance

# Request testnet tokens:
# Visit https://testnet.explorer.seda.xyz/faucet

# If "Oracle Program too large" error:
# Make sure you're using the optimized version (-opt.wasm)
# and that wasm-opt is installed
```

### Registration Errors

```bash
# If "only admin" error:
# Make sure you're calling from the admin account

# If "already registered" error:
# Oracle type already has a Program ID
# Either use different oracle type or update existing registration
```
