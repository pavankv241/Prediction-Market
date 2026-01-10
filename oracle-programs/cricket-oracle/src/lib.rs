use seda_sdk_rs::*;
use serde::{Deserialize, Serialize};
use serde_json;

#[derive(Deserialize)]
struct OracleInput {
    api_url: String, // e.g. https://cricapi.com/api or https://api.cricapi.com/v1
    match_id: String, // e.g. match ID from cricket API
}

#[derive(Deserialize)]
struct Team {
    name: String,
    score: Option<String>,
    runs: Option<u32>,
    wickets: Option<u32>,
}

#[derive(Deserialize)]
struct Score {
    r: Option<u32>, // runs
    w: Option<u32>, // wickets
    o: Option<f32>, // overs
}

#[derive(Deserialize)]
struct TeamScore {
    #[serde(rename = "teamName")]
    team_name: Option<String>,
    score: Option<String>,
    runs: Option<u32>,
    wickets: Option<u32>,
    #[serde(rename = "inngs1")]
    innings1: Option<Score>,
    #[serde(rename = "inngs2")]
    innings2: Option<Score>,
}

#[derive(Deserialize)]
struct MatchStatus {
    status: String, // "completed", "finished", "live", etc.
    #[serde(rename = "matchStarted")]
    match_started: Option<bool>,
    #[serde(rename = "matchEnded")]
    match_ended: Option<bool>,
}

#[derive(Deserialize)]
struct MatchData {
    status: Option<String>,
    #[serde(rename = "matchStarted")]
    match_started: Option<bool>,
    #[serde(rename = "matchEnded")]
    match_ended: Option<bool>,
    teams: Option<Vec<String>>,
    score: Option<Vec<TeamScore>>,
    #[serde(rename = "statusStr")]
    status_str: Option<String>,
}

#[derive(Deserialize)]
struct CricApiResponse {
    status: Option<String>,
    data: Option<MatchData>,
    #[serde(rename = "matchStarted")]
    match_started: Option<bool>,
    #[serde(rename = "matchEnded")]
    match_ended: Option<bool>,
    teams: Option<Vec<String>>,
    score: Option<Vec<TeamScore>>,
}

#[derive(Serialize, Deserialize)]
struct ExecutionResult {
    outcome: u32,    // 0 = team1 wins, 1 = team2 wins
    team1_score: u32,
    team2_score: u32,
    team1_wickets: u32,
    team2_wickets: u32,
}

#[no_mangle]
pub extern "C" fn execute() {
    let inputs = Process::get_inputs();
    let input_str = String::from_utf8(inputs).expect("Invalid UTF-8 input");
    let params: OracleInput =
        serde_json::from_str(&input_str).expect("Failed to parse input JSON");

    // Try ESPN API format first (similar to football)
    let url = format!("{}/scoreboard?event={}", params.api_url, params.match_id);
    let response = http_fetch(&url, None);
    
    if !response.is_ok() {
        Process::error(b"HTTP fetch failed");
    }
    
    // Parse response as JSON
    let json_data: serde_json::Value = serde_json::from_slice(&response.bytes)
        .expect("Failed to parse API response");
    
    // Check if it's ESPN format (has competitions array)
    if json_data.get("competitions").is_some() {
            // ESPN format - similar to football oracle
            let event = espn_data["competitions"][0].as_object()
                .expect("No competition in response");
            
            let status = event.get("status").and_then(|s| s.get("type"))
                .and_then(|t| t.get("state"))
                .and_then(|s| s.as_str())
                .unwrap_or("");
            
            if status.to_lowercase() != "post" && status.to_lowercase() != "final" {
                Process::error(b"Match not finished");
            }
            
            let competitors = event.get("competitors")
                .and_then(|c| c.as_array())
                .expect("No competitors in response");
            
            let mut team1_score = 0u32;
            let mut team2_score = 0u32;
            let mut team1_wickets = 0u32;
            let mut team2_wickets = 0u32;
            
            for comp in competitors {
                let score_str = comp.get("score").and_then(|s| s.as_str()).unwrap_or("0");
                let home_away = comp.get("homeAway").and_then(|h| h.as_str()).unwrap_or("");
                
                // Parse cricket score format (e.g., "150/3" = 150 runs, 3 wickets)
                let parts: Vec<&str> = score_str.split('/').collect();
                let runs: u32 = parts.get(0).and_then(|r| r.parse().ok()).unwrap_or(0);
                let wickets: u32 = parts.get(1).and_then(|w| w.parse().ok()).unwrap_or(0);
                
                if home_away == "home" {
                    team1_score = runs;
                    team1_wickets = wickets;
                } else if home_away == "away" {
                    team2_score = runs;
                    team2_wickets = wickets;
                }
            }
            
            let outcome = if team1_score > team2_score {
                0
            } else if team2_score > team1_score {
                1
            } else {
                Process::error(b"Tie detected");
            };
            
            let result = ExecutionResult {
                outcome,
                team1_score,
                team2_score,
                team1_wickets,
                team2_wickets,
            };
            
            let result_json = serde_json::to_string(&result).expect("Serialization failed");
            let bytes = result_json.into_bytes();
            Process::success(&bytes);
    } else {
        // Try CricAPI format
        let cric_data: CricApiResponse = serde_json::from_value(json_data)
            .expect("Failed to parse cricket API response");
            
            let match_ended = cric_data.match_ended.unwrap_or(false);
            let status_str = cric_data.status.as_ref()
                .or(cric_data.data.as_ref().and_then(|d| d.status.as_ref()))
                .unwrap_or(&String::from(""));
            
            if !match_ended && status_str.to_lowercase() != "completed" && status_str.to_lowercase() != "finished" {
                Process::error(b"Match not finished");
            }
            
            let scores = cric_data.score.as_ref()
                .or(cric_data.data.as_ref().and_then(|d| d.score.as_ref()))
                .expect("No scores in response");
            
            if scores.len() < 2 {
                Process::error(b"Insufficient score data");
            }
            
            let team1 = &scores[0];
            let team2 = &scores[1];
            
            // Get final scores (use innings2 if available, otherwise innings1)
            let team1_runs = team1.innings2.as_ref()
                .and_then(|i| i.r)
                .or(team1.innings1.as_ref().and_then(|i| i.r))
                .or(team1.runs)
                .unwrap_or(0);
            
            let team2_runs = team2.innings2.as_ref()
                .and_then(|i| i.r)
                .or(team2.innings1.as_ref().and_then(|i| i.r))
                .or(team2.runs)
                .unwrap_or(0);
            
            let team1_wickets = team1.innings2.as_ref()
                .and_then(|i| i.w)
                .or(team1.innings1.as_ref().and_then(|i| i.w))
                .or(team1.wickets)
                .unwrap_or(0);
            
            let team2_wickets = team2.innings2.as_ref()
                .and_then(|i| i.w)
                .or(team2.innings1.as_ref().and_then(|i| i.w))
                .or(team2.wickets)
                .unwrap_or(0);
            
            let outcome = if team1_runs > team2_runs {
                0
            } else if team2_runs > team1_runs {
                1
            } else {
                Process::error(b"Tie detected");
            };
            
            let result = ExecutionResult {
                outcome,
                team1_score: team1_runs,
                team2_score: team2_runs,
                team1_wickets,
                team2_wickets,
            };
            
            let result_json = serde_json::to_string(&result).expect("Serialization failed");
            let bytes = result_json.into_bytes();
            Process::success(&bytes);
    }
}

#[no_mangle]
pub extern "C" fn tally() {
    let reveals = get_reveals().expect("Failed to get reveals");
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

    let mut result_bytes = vec![0u8; 16];
    result_bytes[15] = majority_outcome as u8; // little-endian u128
    Process::success(&result_bytes);
}
