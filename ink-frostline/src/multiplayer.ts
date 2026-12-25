// Lightweight WebSocket client for ephemeral 6-player rooms + overhead name/HP bar sprite helper.
import * as THREE from 'three';

export interface RoomPlayer {
  id: number;
  name: string;
  carIdx: number;
  color: string;
  slot: number;
}

export interface RoomLobby {
  code: string;
  hostId: number;
  mapId: number;
  timeOfDay: string;
  started: boolean;
  players: RoomPlayer[];
}

export interface NetState {
  id: number;
  x: number; z: number; angle: number; speed: number; steer: number;
  hp: number; alive: boolean; shield: number; boost: number;
  braking?: boolean; reverse?: boolean;
}

export class RoomClient {
  ws: WebSocket | null = null;
  you = 0;
  lobby: RoomLobby | null = null;

  onLobby?: (lobby: RoomLobby) => void;
  onStart?: (lobby: RoomLobby) => void;
  onState?: (s: NetState) => void;
  onElim?: (victimId: number, killerId: number | null, cause: string) => void;
  onLeft?: (id: number) => void;
  onError?: (err: string) => void;

  private connect(serverUrl: string): Promise<WebSocket> {
    this.close();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(serverUrl);
      this.ws = ws;
      ws.onopen = () => resolve(ws);
      ws.onerror = () => reject(new Error('Could not connect to room server'));
      ws.onmessage = ev => {
        let msg: Record<string, unknown>;
        try { msg = JSON.parse(String(ev.data)); } catch { return; }
        const type = msg['type'];
        if (type === 'joined') {
          this.you = Number(msg['you']);
          this.lobby = msg as unknown as RoomLobby;
          this.onLobby?.(this.lobby);
        } else if (type === 'lobby') {
          this.lobby = msg as unknown as RoomLobby;
          this.onLobby?.(this.lobby);
        } else if (type === 'start') {
          this.lobby = msg as unknown as RoomLobby;
          this.onStart?.(this.lobby);
        } else if (type === 'state') {
          this.onState?.(msg as unknown as NetState);
        } else if (type === 'elim') {
          this.onElim?.(Number(msg['victimId']), msg['killerId'] === null ? null : Number(msg['killerId']), String(msg['cause'] || ''));
        } else if (type === 'left') {
          this.onLeft?.(Number(msg['id']));
        } else if (type === 'error') {
          this.onError?.(String(msg['error'] || 'Room error'));
        }
      };
      ws.onclose = () => { if (this.ws === ws) this.ws = null; };
    });
  }

  async createRoom(serverUrl: string, name: string, carIdx: number, mapId: number, timeOfDay: string) {
    const ws = await this.connect(serverUrl);
    ws.send(JSON.stringify({ type: 'create', name, carIdx, mapId, timeOfDay }));
  }

  async joinRoom(serverUrl: string, code: string, name: string, carIdx: number) {
    const ws = await this.connect(serverUrl);
    ws.send(JSON.stringify({ type: 'join', code, name, carIdx }));
  }

  updateMe(name: string, carIdx: number) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'update_me', name, carIdx }));
  }

  hostConfig(mapId: number, timeOfDay: string) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'host_config', mapId, timeOfDay }));
  }

  startMatch() {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'start' }));
  }

  sendState(s: Omit<NetState, 'id'>) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'state', ...s }));
  }

  sendElim(killerId: number | null, cause: string) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'elim', killerId, cause }));
  }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
    this.ws = null;
    this.lobby = null;
    this.you = 0;
  }
}

export interface OverheadTag {
  sprite: THREE.Sprite;
  update: (hp: number, maxHp?: number) => void;
}

/** Creates a crisp floating player name + HP bar sprite above a vehicle. */
export function createOverheadTag(name: string, color: string): OverheadTag {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 76;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.6, 1.36, 1);
  sprite.position.set(0, 3.05, 0);
  sprite.renderOrder = 20;

  let lastHp = -1;
  const update = (hp: number, maxHp = 200) => {
    const rounded = Math.round(Math.max(0, Math.min(maxHp, hp)));
    if (rounded === lastHp) return;
    lastHp = rounded;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle dark pill behind name
    ctx.fillStyle = 'rgba(8, 12, 26, 0.78)';
    ctx.beginPath();
    ctx.roundRect(14, 6, 228, 60, 12);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Player name
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 14).toUpperCase(), 128, 28);

    // HP bar background + fill
    const pct = rounded / maxHp;
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(32, 46, 192, 11);
    ctx.fillStyle = pct > 0.5 ? '#22e58b' : pct > 0.25 ? '#ffbe3d' : '#ff4055';
    ctx.fillRect(32, 46, Math.round(192 * pct), 11);

    tex.needsUpdate = true;
  };
  update(200);
  return { sprite, update };
}
