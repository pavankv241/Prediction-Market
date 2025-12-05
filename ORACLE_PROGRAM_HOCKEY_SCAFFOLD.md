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
# Install Rust and wasm32 target
rustup target add wasm32-unknown-unknown

# Build the Oracle Program
cargo build --release --target wasm32-unknown-unknown

# Output will be at:
# target/wasm32-unknown-unknown/release/seda_oracle_nhl_hockey.wasm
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

## Deployment to SEDA

```bash
# 1. Build optimized WASM
cargo build --release --target wasm32-unknown-unknown

# 2. Deploy to SEDA (get CLI from SEDA team)
seda-cli deploy \
  --wasm target/wasm32-unknown-unknown/release/seda_oracle_nhl_hockey.wasm \
  --name "NHL Hockey Oracle" \
  --description "Fetches NHL game results and determines winner"

# 3. Get Program ID (will be returned from deploy command)
# Example: 0x1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa
```

## Integration with Your Smart Contract

Once deployed, update your script:

```javascript
// scripts/create-seda-market.js

// This is the Oracle Program ID you get from SEDA deployment
const HOCKEY_PROGRAM_ID = "0x1a61a58ec46dcb0d8445cc5770f98275ddf869cd4e2ff2232e10f946118158fa";

// Register it with your SEDAResolutionModule
await sedaModule.registerOracleProgram(
  hre.ethers.id("hockey"),  // oracleType
  HOCKEY_PROGRAM_ID         // programId
);
```

## Error Handling

The Oracle Program handles these error cases:
- ❌ Invalid input JSON
- ❌ HTTP fetch failure
- ❌ Invalid response JSON
- ❌ Game not finished
- ❌ Unexpected game state
- ❌ Tie (shouldn't happen in NHL)

## Next Steps

1. **Ask SEDA team for**:
   - Latest `seda-sdk` version
   - SEDA CLI tool for deployment
   - Oracle Program deployment documentation
   - Testing tools/environment

2. **Customize for your needs**:
   - Add more sports (NBA, NFL)
   - Add error retry logic
   - Add data validation
   - Add logging for debugging

3. **Test before mainnet**:
   - Deploy to SEDA testnet
   - Test with real games
   - Verify consensus behavior
   - Monitor gas costs
