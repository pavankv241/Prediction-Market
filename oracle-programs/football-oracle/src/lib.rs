use seda_sdk_rs::*;
use serde::{Deserialize, Serialize};
use serde_json;

#[derive(Deserialize)]
struct OracleInput {
    api_url: String, // e.g. https://sports.api.espn.com/apis/v2/sports/football/nfl
    game_id: String, // e.g. 401547417
}

#[derive(Deserialize)]
struct Competitor {
    score: String,
    #[serde(rename = "homeAway")]
    home_away: String,
}

#[derive(Deserialize)]
struct EventStatusType {
    state: String, // "post" when finished
}

#[derive(Deserialize)]
struct EventStatus {
    r#type: EventStatusType,
}

#[derive(Deserialize)]
struct Event {
    competitors: Vec<Competitor>,
    status: EventStatus,
}

#[derive(Deserialize)]
struct EventWrapper {
    competitions: Vec<Event>,
}

#[derive(Deserialize, Serialize)]
struct ExecutionResult {
    outcome: u32,    // 0 = home wins, 1 = away wins
    home_score: u32,
    away_score: u32,
}

#[no_mangle]
pub extern "C" fn execute() {
    let inputs = Process::get_inputs();
    let input_str = String::from_utf8(inputs).expect("Invalid UTF-8 input");
    let params: OracleInput =
        serde_json::from_str(&input_str).expect("Failed to parse input JSON");

    let url = format!("{}/scoreboard?event={}", params.api_url, params.game_id);
    let response = http_fetch(&url, None);
    if !response.is_ok() {
        Process::error(b"HTTP fetch failed");
    }

    let data: EventWrapper = serde_json::from_slice(&response.bytes)
        .expect("Failed to parse game data");

    let event = data
        .competitions
        .get(0)
        .expect("No competition in response");

    if event.status.r#type.state.to_lowercase() != "post" {
        Process::error(b"Game not finished");
    }

    let mut home_score: Option<u32> = None;
    let mut away_score: Option<u32> = None;

    for comp in event.competitors.iter() {
        let parsed_score: u32 = comp.score.parse().expect("Score parse failed");
        if comp.home_away == "home" {
            home_score = Some(parsed_score);
        } else if comp.home_away == "away" {
            away_score = Some(parsed_score);
        }
    }

    let home = home_score.expect("Missing home score");
    let away = away_score.expect("Missing away score");

    let outcome = if home > away {
        0
    } else if away > home {
        1
    } else {
        Process::error(b"Tie detected");
    };

    let result = ExecutionResult {
        outcome,
        home_score: home,
        away_score: away,
    };

    let result_json =
        serde_json::to_string(&result).expect("Serialization failed");
    let bytes = result_json.into_bytes();
    Process::success(&bytes);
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

