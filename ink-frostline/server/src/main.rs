// Zero-database ephemeral 6-player WebSocket room server for FROSTLINE.
// Rooms live strictly in RAM and are deleted automatically when the last player leaves.
// Serves WebSocket upgrades AND returns {"ok":true,"rooms":N} on plain HTTP health checks (Railway).

use futures_util::{SinkExt, StreamExt};
use rand::seq::SliceRandom;
use rand::Rng;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::env;
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::io::AsyncWriteExt;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, Mutex};
use tokio_tungstenite::tungstenite::Message;

const MAX_PLAYERS: usize = 6;
const COLORS: [&str; 6] = ["#00d8ff", "#ff3355", "#a6ff24", "#ff9d1c", "#cc55ff", "#ffe933"];
const CODE_CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

type Tx = mpsc::UnboundedSender<String>;

struct Player {
    id: u32,
    slot: usize,
    name: String,
    car_idx: u32,
    color: String,
    tx: Tx,
}

struct Room {
    code: String,
    host_id: u32,
    next_id: u32,
    map_id: u32,
    time_of_day: String,
    started: bool,
    players: HashMap<u32, Player>,
}

type Rooms = Arc<Mutex<HashMap<String, Room>>>;

fn make_code(rooms: &HashMap<String, Room>) -> String {
    let mut rng = rand::thread_rng();
    for _ in 0..64 {
        let code: String = (0..4)
            .map(|_| CODE_CHARS[rng.gen_range(0..CODE_CHARS.len())] as char)
            .collect();
        if !rooms.contains_key(&code) {
            return code;
        }
    }
    format!("{:04X}", rng.gen::<u16>())
}

fn public_lobby(room: &Room, msg_type: &str) -> Value {
    let mut list: Vec<&Player> = room.players.values().collect();
    list.sort_by_key(|p| p.slot);
    let players: Vec<Value> = list
        .into_iter()
        .map(|p| {
            json!({
                "id": p.id,
                "name": p.name,
                "carIdx": p.car_idx,
                "color": p.color,
                "slot": p.slot,
            })
        })
        .collect();
    json!({
        "type": msg_type,
        "code": room.code,
        "hostId": room.host_id,
        "mapId": room.map_id,
        "timeOfDay": room.time_of_day,
        "started": room.started,
        "players": players,
    })
}

fn send_json(tx: &Tx, val: &Value) {
    let _ = tx.send(val.to_string());
}

fn broadcast(room: &Room, val: &Value, exclude_id: Option<u32>) {
    let raw = val.to_string();
    for p in room.players.values() {
        if Some(p.id) != exclude_id {
            let _ = p.tx.send(raw.clone());
        }
    }
}

fn trunc_name(s: Option<&str>, fallback: &str) -> String {
    let trimmed = s.unwrap_or("").trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(18).collect()
    }
}

async fn leave_room(rooms: &Rooms, my_room: &mut Option<String>, my_id: &mut Option<u32>) {
    let (Some(code), Some(id)) = (my_room.take(), my_id.take()) else {
        return;
    };
    let mut guard = rooms.lock().await;
    if let Some(room) = guard.get_mut(&code) {
        room.players.remove(&id);
        if room.players.is_empty() {
            guard.remove(&code);
            return;
        }
        if room.host_id == id {
            if let Some(&next_host) = room.players.keys().next() {
                room.host_id = next_host;
            }
        }
        let lobby = public_lobby(room, "lobby");
        broadcast(room, &lobby, None);
        broadcast(room, &json!({ "type": "left", "id": id }), None);
    }
}

async fn handle_conn(mut stream: TcpStream, rooms: Rooms) {
    // Peek complete HTTP header block (up to 8 KB) to answer plain HTTP health checks
    // cleanly without stealing bytes from WebSocket upgrades behind proxies (Render/Cloudflare).
    let mut peek = [0u8; 8192];
    let mut total = 0usize;
    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(2);
    loop {
        let rem = deadline.saturating_duration_since(tokio::time::Instant::now());
        if rem.is_zero() {
            break;
        }
        match tokio::time::timeout(rem, stream.peek(&mut peek[..])).await {
            Ok(Ok(n)) if n > 0 => {
                total = n;
                if peek[..n].windows(4).any(|w| w == b"\r\n\r\n") || n == peek.len() {
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_millis(5)).await;
            }
            _ => break,
        }
    }
    if total > 0 {
        let req = String::from_utf8_lossy(&peek[..total]).to_lowercase();
        let is_ws = req.contains("sec-websocket-key:")
            || (req.contains("\r\nupgrade:") && req.contains("websocket"));
        let is_http = req.starts_with("get ") || req.starts_with("head ");
        if is_http && !is_ws {
            let count = rooms.lock().await.len();
            let body = json!({ "ok": true, "rooms": count }).to_string();
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = stream.write_all(resp.as_bytes()).await;
            let _ = stream.shutdown().await;
            return;
        }
    }

    let Ok(ws) = tokio_tungstenite::accept_async(stream).await else {
        return;
    };
    let (mut sink, mut source) = ws.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    let writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if sink.send(Message::Text(msg)).await.is_err() {
                break;
            }
        }
    });

    let mut my_room: Option<String> = None;
    let mut my_id: Option<u32> = None;

    while let Some(Ok(frame)) = source.next().await {
        let text = match frame {
            Message::Text(t) => t,
            Message::Close(_) => break,
            _ => continue,
        };
        let Ok(msg) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let msg_type = msg.get("type").and_then(Value::as_str).unwrap_or("");

        match msg_type {
            "create" => {
                leave_room(&rooms, &mut my_room, &mut my_id).await;
                let mut guard = rooms.lock().await;
                let code = make_code(&guard);
                let mut players = HashMap::new();
                players.insert(
                    1,
                    Player {
                        id: 1,
                        slot: 0,
                        name: trunc_name(msg.get("name").and_then(Value::as_str), "Host"),
                        car_idx: msg.get("carIdx").and_then(Value::as_u64).unwrap_or(0) as u32,
                        color: COLORS[0].to_string(),
                        tx: tx.clone(),
                    },
                );
                let room = Room {
                    code: code.clone(),
                    host_id: 1,
                    next_id: 2,
                    map_id: msg.get("mapId").and_then(Value::as_u64).unwrap_or(0) as u32,
                    time_of_day: msg
                        .get("timeOfDay")
                        .and_then(Value::as_str)
                        .unwrap_or("auto")
                        .to_string(),
                    started: false,
                    players,
                };
                let mut joined = public_lobby(&room, "joined");
                joined["you"] = json!(1);
                guard.insert(code.clone(), room);
                my_room = Some(code);
                my_id = Some(1);
                send_json(&tx, &joined);
            }
            "join" => {
                let code = msg
                    .get("code")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim()
                    .to_uppercase();
                leave_room(&rooms, &mut my_room, &mut my_id).await;
                let mut guard = rooms.lock().await;
                let Some(room) = guard.get_mut(&code) else {
                    send_json(&tx, &json!({ "type": "error", "error": "Room not found" }));
                    continue;
                };
                if room.started {
                    send_json(&tx, &json!({ "type": "error", "error": "Match already started" }));
                    continue;
                }
                if room.players.len() >= MAX_PLAYERS {
                    send_json(&tx, &json!({ "type": "error", "error": "Room is full (max 6)" }));
                    continue;
                }
                let id = room.next_id;
                room.next_id += 1;
                let slot = room.players.len();
                let fallback = format!("Player {id}");
                room.players.insert(
                    id,
                    Player {
                        id,
                        slot,
                        name: trunc_name(msg.get("name").and_then(Value::as_str), &fallback),
                        car_idx: msg.get("carIdx").and_then(Value::as_u64).unwrap_or(0) as u32,
                        color: COLORS[slot % COLORS.len()].to_string(),
                        tx: tx.clone(),
                    },
                );
                let mut joined = public_lobby(room, "joined");
                joined["you"] = json!(id);
                let lobby = public_lobby(room, "lobby");
                send_json(&tx, &joined);
                broadcast(room, &lobby, Some(id));
                my_room = Some(code);
                my_id = Some(id);
            }
            "update_me" => {
                let (Some(code), Some(id)) = (&my_room, my_id) else { continue };
                let mut guard = rooms.lock().await;
                if let Some(room) = guard.get_mut(code) {
                    if let Some(me) = room.players.get_mut(&id) {
                        if let Some(n) = msg.get("name").and_then(Value::as_str) {
                            me.name = trunc_name(Some(n), &me.name);
                        }
                        if let Some(c) = msg.get("carIdx").and_then(Value::as_u64) {
                            me.car_idx = c as u32;
                        }
                    }
                    let lobby = public_lobby(room, "lobby");
                    broadcast(room, &lobby, None);
                }
            }
            "host_config" => {
                let (Some(code), Some(id)) = (&my_room, my_id) else { continue };
                let mut guard = rooms.lock().await;
                if let Some(room) = guard.get_mut(code) {
                    if room.host_id == id {
                        if let Some(m) = msg.get("mapId").and_then(Value::as_u64) {
                            room.map_id = m as u32;
                        }
                        if let Some(t) = msg.get("timeOfDay").and_then(Value::as_str) {
                            room.time_of_day = t.to_string();
                        }
                        let lobby = public_lobby(room, "lobby");
                        broadcast(room, &lobby, None);
                    }
                }
            }
            "start" => {
                let (Some(code), Some(id)) = (&my_room, my_id) else { continue };
                let mut guard = rooms.lock().await;
                if let Some(room) = guard.get_mut(code) {
                    if room.host_id == id && !room.started {
                        // Shuffle and assign a unique random color to each player on match start
                        let mut palette = COLORS.to_vec();
                        palette.shuffle(&mut rand::thread_rng());
                        let ids: Vec<u32> = room.players.keys().copied().collect();
                        for (idx, pid) in ids.into_iter().enumerate() {
                            if let Some(p) = room.players.get_mut(&pid) {
                                p.slot = idx;
                                p.color = palette[idx % palette.len()].to_string();
                            }
                        }
                        room.started = true;
                        let start_msg = public_lobby(room, "start");
                        broadcast(room, &start_msg, None);
                    }
                }
            }
            "state" => {
                let (Some(code), Some(id)) = (&my_room, my_id) else { continue };
                let mut out = msg;
                out["id"] = json!(id);
                let guard = rooms.lock().await;
                if let Some(room) = guard.get(code) {
                    broadcast(room, &out, Some(id));
                }
            }
            "elim" => {
                let (Some(code), Some(id)) = (&my_room, my_id) else { continue };
                let killer_id = msg.get("killerId").cloned().unwrap_or(Value::Null);
                let cause = msg.get("cause").and_then(Value::as_str).unwrap_or("");
                let ev = json!({
                    "type": "elim",
                    "victimId": id,
                    "killerId": killer_id,
                    "cause": cause,
                });
                let guard = rooms.lock().await;
                if let Some(room) = guard.get(code) {
                    broadcast(room, &ev, Some(id));
                }
            }
            _ => {}
        }
    }

    leave_room(&rooms, &mut my_room, &mut my_id).await;
    drop(tx);
    let _ = writer.await;
}

#[tokio::main]
async fn main() {
    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(8787);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = TcpListener::bind(addr).await.expect("Failed to bind port");
    println!("FROSTLINE Rust room server listening on ws://0.0.0.0:{port}");

    let rooms: Rooms = Arc::new(Mutex::new(HashMap::new()));
    loop {
        if let Ok((stream, _)) = listener.accept().await {
            let r = rooms.clone();
            tokio::spawn(handle_conn(stream, r));
        }
    }
}
