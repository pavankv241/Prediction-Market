use seda_sdk_rs::*;
use serde::{Deserialize, Serialize};
use serde_json;

#[derive(Deserialize)]
struct OracleInput {
    api_url: String, // e.g. https://api-web.nhle.com/v1
    game_id: String, // e.g. 2024020123
}

#[derive(Deserialize)]
struct TeamData {
    score: u32,
}

#[derive(Deserialize)]
struct GameData {
    #[serde(rename = "gameState")]
    game_state: String, // "FINAL" or "OFF" when finished
    #[serde(rename = "homeTeam")]
    home_team: TeamData,
    #[serde(rename = "awayTeam")]
    away_team: TeamData,
}

#[derive(Serialize, Deserialize)]
struct ExecutionResult {
    outcome: u32,    // 0 = home wins, 1 = away wins
    home_score: u32,
    away_score: u32,
}

// Simple entry point required by SEDA VM for FAST
// For FAST, we only need to run the execution phase here.
#[no_mangle]
pub extern "C" fn _start() {
    execute();
}

#[no_mangle]
pub extern "C" fn execute() {
    let inputs = Process::get_inputs();
    let input_str = String::from_utf8(inputs).expect("Invalid UTF-8 input");
    let params: OracleInput =
        serde_json::from_str(&input_str).expect("Failed to parse input JSON");

    let url = format!("{}/gamecenter/{}/landing", params.api_url, params.game_id);
    let response = http_fetch(&url, None);
    if !response.is_ok() {
        Process::error(b"HTTP fetch failed");
    }

    let game_data: GameData = serde_json::from_slice(&response.bytes)
        .expect("Failed to parse game data");

    if game_data.game_state != "OFF" && game_data.game_state != "FINAL" {
        Process::error(b"Game not finished");
    }

    let outcome = if game_data.home_team.score > game_data.away_team.score {
        0
    } else if game_data.away_team.score > game_data.home_team.score {
        1
    } else {
        Process::error(b"Tie detected");
    };

    let result = ExecutionResult {
        outcome,
        home_score: game_data.home_team.score,
        away_score: game_data.away_team.score,
    };

    let result_json =
        serde_json::to_string(&result).expect("Serialization failed");
    let bytes = result_json.into_bytes();
    Process::success(&bytes);
}

#[no_mangle]
pub extern "C" fn tally() {
    // For SEDA FAST: Single execution, tally just passes through the result
    // For SEDA Core (distributed): Multiple executions, tally aggregates for consensus
    
    let reveals = match get_reveals() {
        Ok(r) => r,
        Err(_) => {
            // If get_reveals fails, return empty result (FAST mode - execute result is used directly)
            let result_bytes = vec![0u8; 16];
            Process::success(&result_bytes);
        }
    };

    // Handle single reveal (SEDA FAST mode)
    if reveals.len() == 1 {
        // Single execution - just use that result directly
        let reveal = &reveals[0];
        
        // Check if reveal body is empty
        if reveal.body.reveal.is_empty() {
            // Empty reveal body - return default outcome (0) for SEDA FAST passthrough
            let result_bytes = vec![0u8; 16];
            Process::success(&result_bytes);
        } else {
            // Try to parse as JSON (ExecutionResult)
            match String::from_utf8(reveal.body.reveal.clone()) {
                Ok(s) => {
                    match serde_json::from_str::<ExecutionResult>(&s) {
                        Ok(exec_result) => {
                            // Output as little-endian u128 (16 bytes) with outcome in lowest byte
                            let mut result_bytes = vec![0u8; 16];
                            result_bytes[0] = exec_result.outcome as u8;
                            Process::success(&result_bytes);
                        }
                        Err(_) => {
                            // Not JSON - try parsing as raw u128 bytes (16 bytes little-endian)
                            if reveal.body.reveal.len() >= 16 {
                                let mut result_bytes = vec![0u8; 16];
                                result_bytes[0..16].copy_from_slice(&reveal.body.reveal[0..16]);
                                Process::success(&result_bytes);
                            } else if !reveal.body.reveal.is_empty() {
                                // Try parsing first byte as outcome
                                let mut result_bytes = vec![0u8; 16];
                                result_bytes[0] = reveal.body.reveal[0];
                                Process::success(&result_bytes);
                            } else {
                                // Empty after all checks - return default
                                let result_bytes = vec![0u8; 16];
                                Process::success(&result_bytes);
                            }
                        }
                    }
                }
                Err(_) => {
                    // Not valid UTF-8 - try parsing as raw bytes
                    if reveal.body.reveal.len() >= 16 {
                        let mut result_bytes = vec![0u8; 16];
                        result_bytes[0..16].copy_from_slice(&reveal.body.reveal[0..16]);
                        Process::success(&result_bytes);
                    } else if !reveal.body.reveal.is_empty() {
                        let mut result_bytes = vec![0u8; 16];
                        result_bytes[0] = reveal.body.reveal[0];
                        Process::success(&result_bytes);
                    } else {
                        // Empty after all checks - return default
                        let result_bytes = vec![0u8; 16];
                        Process::success(&result_bytes);
                    }
                }
            }
        }
    } else if reveals.is_empty() {
        // Handle empty reveals (SEDA FAST mode - tally doesn't receive reveals)
        // Return default outcome (0) - execute result is used directly
        let result_bytes = vec![0u8; 16];
        Process::success(&result_bytes);
    } else {
        // Distributed mode: Aggregate reveals from multiple nodes for consensus
        let mut votes: std::collections::HashMap<u32, u32> =
            std::collections::HashMap::new();

    for reveal in reveals {
        let s = String::from_utf8(reveal.body.reveal)
            .expect("Invalid UTF-8 in reveal");
        let exec_result: ExecutionResult =
            serde_json::from_str(&s).expect("Failed to parse reveal");
        *votes.entry(exec_result.outcome).or_insert(0) += 1;
    }

    let mut majority_outcome = 0u32;
    let mut max_votes = 0u32;
    for (o, c) in votes.iter() {
        if *c > max_votes {
            max_votes = *c;
            majority_outcome = *o;
        }
    }

    let total_votes: u32 = votes.values().sum();
    let threshold = (total_votes / 2) + 1;
    if max_votes < threshold {
        Process::error(b"No consensus reached");
    }

        // Output as little-endian u128 (16 bytes) with outcome in lowest byte
        let mut result_bytes = vec![0u8; 16];
        result_bytes[0] = majority_outcome as u8;
        Process::success(&result_bytes);
    }
}



