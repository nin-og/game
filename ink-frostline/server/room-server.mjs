// Zero-database ephemeral 6-player WebSocket room server for FROSTLINE.
// Rooms live purely in RAM and are deleted automatically when the last player leaves.
// Run locally: cd server && npm install && npm start  (default port 8787)
// Deploy free on Render / Railway / Fly.io as a single Node service.

import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);
const MAX_PLAYERS = 6;
const COLORS = ['#00d8ff', '#ff3355', '#a6ff24', '#ff9d1c', '#cc55ff', '#ffe933'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map();

function makeCode() {
  for (let i = 0; i < 64; i++) {
    let c = '';
    for (let k = 0; k < 4; k++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  return String(Date.now()).slice(-4);
}

function shuffledColors() {
  const arr = [...COLORS];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg, excludeId = null) {
  const raw = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.id !== excludeId && p.ws.readyState === 1) p.ws.send(raw);
  }
}

function publicLobby(room) {
  return {
    type: 'lobby',
    code: room.code,
    hostId: room.hostId,
    mapId: room.mapId,
    timeOfDay: room.timeOfDay,
    started: room.started,
    players: Array.from(room.players.values()).map(p => ({
      id: p.id,
      name: p.name,
      carIdx: p.carIdx,
      color: p.color,
      slot: p.slot,
    })),
  };
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
});

const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  let myRoom = null;
  let myId = null;

  const leave = () => {
    if (!myRoom || myId === null) return;
    const room = myRoom;
    room.players.delete(myId);
    myRoom = null;
    if (room.players.size === 0) {
      rooms.delete(room.code);
      return;
    }
    if (room.hostId === myId) {
      room.hostId = room.players.keys().next().value;
    }
    broadcast(room, publicLobby(room));
    broadcast(room, { type: 'left', id: myId });
    myId = null;
  };

  ws.on('message', buf => {
    let msg;
    try { msg = JSON.parse(String(buf)); } catch { return; }

    if (msg.type === 'create') {
      leave();
      const code = makeCode();
      const room = {
        code,
        hostId: 1,
        nextId: 2,
        mapId: Number(msg.mapId) || 0,
        timeOfDay: String(msg.timeOfDay || 'auto'),
        started: false,
        players: new Map(),
      };
      const player = {
        id: 1,
        slot: 0,
        name: String(msg.name || 'Host').slice(0, 18),
        carIdx: Number(msg.carIdx) || 0,
        color: COLORS[0],
        ws,
      };
      room.players.set(1, player);
      rooms.set(code, room);
      myRoom = room;
      myId = 1;
      send(ws, { type: 'joined', you: 1, ...publicLobby(room) });
      return;
    }

    if (msg.type === 'join') {
      const code = String(msg.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) { send(ws, { type: 'error', error: 'Room not found' }); return; }
      if (room.started) { send(ws, { type: 'error', error: 'Match already started' }); return; }
      if (room.players.size >= MAX_PLAYERS) { send(ws, { type: 'error', error: 'Room is full (max 6)' }); return; }
      leave();
      const id = room.nextId++;
      const slot = room.players.size;
      room.players.set(id, {
        id,
        slot,
        name: String(msg.name || `Player ${id}`).slice(0, 18),
        carIdx: Number(msg.carIdx) || 0,
        color: COLORS[slot % COLORS.length],
        ws,
      });
      myRoom = room;
      myId = id;
      send(ws, { type: 'joined', you: id, ...publicLobby(room) });
      broadcast(room, publicLobby(room), id);
      return;
    }

    if (!myRoom || myId === null) return;
    const me = myRoom.players.get(myId);
    if (!me) return;

    if (msg.type === 'update_me') {
      if (typeof msg.name === 'string') me.name = msg.name.slice(0, 18) || me.name;
      if (typeof msg.carIdx === 'number') me.carIdx = msg.carIdx;
      broadcast(myRoom, publicLobby(myRoom));
      return;
    }

    if (msg.type === 'host_config' && myRoom.hostId === myId) {
      if (typeof msg.mapId === 'number') myRoom.mapId = msg.mapId;
      if (typeof msg.timeOfDay === 'string') myRoom.timeOfDay = msg.timeOfDay;
      broadcast(myRoom, publicLobby(myRoom));
      return;
    }

    if (msg.type === 'start' && myRoom.hostId === myId && !myRoom.started) {
      // Assign a unique random color to each player when the host starts!
      const palette = shuffledColors();
      let idx = 0;
      for (const p of myRoom.players.values()) {
        p.slot = idx;
        p.color = palette[idx % palette.length];
        idx++;
      }
      myRoom.started = true;
      broadcast(myRoom, { type: 'start', ...publicLobby(myRoom) });
      return;
    }

    if (msg.type === 'state') {
      broadcast(myRoom, { ...msg, id: myId }, myId);
      return;
    }

    if (msg.type === 'elim') {
      broadcast(myRoom, { type: 'elim', victimId: myId, killerId: msg.killerId ?? null, cause: String(msg.cause || '') }, myId);
      return;
    }
  });

  ws.on('close', leave);
  ws.on('error', leave);
});

server.listen(PORT, () => {
  console.log(`FROSTLINE room server listening on ws://localhost:${PORT}`);
});
