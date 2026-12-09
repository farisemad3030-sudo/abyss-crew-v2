import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  ClientToServerEvents,
  InputState,
  JoinSuccessData,
  PrivatePlayerData,
  RoomState,
  ServerToClientEvents,
  TaskCompleteSuccessData,
  TaskResultEvent,
  TaskStartSuccessData,
  WorldSnapshot,
} from '@abyss/shared';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface SessionHint {
  code: string;
  name: string;
  color: string;
}

const SESSION_KEY = 'abyss_crew_session';

export class SocketClient {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  public playerId: string | null = null;
  public room: RoomState | null = null;
  public privateData: PrivatePlayerData | null = null;
  public status: ConnectionStatus = 'disconnected';

  private onRoomListeners = new Set<(room: RoomState | null) => void>();
  private onSnapshotListeners = new Set<(snapshot: WorldSnapshot) => void>();
  private onPrivateListeners = new Set<(data: PrivatePlayerData | null) => void>();
  private onTaskResultListeners = new Set<(res: TaskResultEvent) => void>();
  private onNoticeListeners = new Set<(notice: { type: 'info' | 'warn'; message: string }) => void>();
  private onStatusListeners = new Set<(status: ConnectionStatus) => void>();

  constructor() {
    this.socket = io({
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
    });

    this.socket.on('connect', () => {
      this.setStatus('connected');
      const saved = this.loadSession();
      if (saved && this.room) {
        this.joinRoom(saved.code, saved.name, saved.color).catch(() => {});
      }
    });

    this.socket.io.on('reconnect_attempt', () => {
      this.setStatus('reconnecting');
    });

    this.socket.on('disconnect', () => {
      this.setStatus('disconnected');
    });

    this.socket.on('room:state', (room) => {
      this.room = room;
      this.onRoomListeners.forEach((fn) => fn(room));
    });

    this.socket.on('world:snapshot', (snapshot) => {
      this.onSnapshotListeners.forEach((fn) => fn(snapshot));
    });

    this.socket.on('player:private', (data) => {
      this.privateData = data;
      this.onPrivateListeners.forEach((fn) => fn(data));
    });

    this.socket.on('task:result', (res) => {
      this.onTaskResultListeners.forEach((fn) => fn(res));
    });

    this.socket.on('room:notice', (notice) => {
      this.onNoticeListeners.forEach((fn) => fn(notice));
    });
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.onStatusListeners.forEach((fn) => fn(status));
  }

  onRoomState(fn: (room: RoomState | null) => void): () => void {
    this.onRoomListeners.add(fn);
    return () => this.onRoomListeners.delete(fn);
  }

  onSnapshot(fn: (snapshot: WorldSnapshot) => void): () => void {
    this.onSnapshotListeners.add(fn);
    return () => this.onSnapshotListeners.delete(fn);
  }

  onPrivateData(fn: (data: PrivatePlayerData | null) => void): () => void {
    this.onPrivateListeners.add(fn);
    return () => this.onPrivateListeners.delete(fn);
  }

  onTaskResult(fn: (res: TaskResultEvent) => void): () => void {
    this.onTaskResultListeners.add(fn);
    return () => this.onTaskResultListeners.delete(fn);
  }

  onNotice(fn: (notice: { type: 'info' | 'warn'; message: string }) => void): () => void {
    this.onNoticeListeners.add(fn);
    return () => this.onNoticeListeners.delete(fn);
  }

  onStatus(fn: (status: ConnectionStatus) => void): () => void {
    this.onStatusListeners.add(fn);
    return () => this.onStatusListeners.delete(fn);
  }

  saveSession(hint: SessionHint): void {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(hint));
    } catch {
      // ignore
    }
  }

  loadSession(): SessionHint | null {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as SessionHint) : null;
    } catch {
      return null;
    }
  }

  clearSession(): void {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }

  createRoom(name: string, color: string, devMode: boolean): Promise<AckResult<JoinSuccessData>> {
    return new Promise((resolve) => {
      this.socket.emit('room:create', { name, color, devMode }, (res) => {
        if (res.ok && res.data) {
          this.playerId = res.data.playerId;
          this.room = res.data.room;
          this.saveSession({ code: res.data.room.code, name, color });
          this.onRoomListeners.forEach((fn) => fn(res.data!.room));
        }
        resolve(res);
      });
    });
  }

  joinRoom(code: string, name: string, color: string): Promise<AckResult<JoinSuccessData>> {
    return new Promise((resolve) => {
      this.socket.emit('room:join', { code, name, color }, (res) => {
        if (res.ok && res.data) {
          this.playerId = res.data.playerId;
          this.room = res.data.room;
          this.saveSession({ code: res.data.room.code, name, color });
          this.onRoomListeners.forEach((fn) => fn(res.data!.room));
        }
        resolve(res);
      });
    });
  }

  leaveRoom(): void {
    this.socket.emit('room:leave');
    this.room = null;
    this.playerId = null;
    this.privateData = null;
    this.clearSession();
    this.onPrivateListeners.forEach((fn) => fn(null));
    this.onRoomListeners.forEach((fn) => fn(null));
  }

  startGame(allowSolo = false): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('room:start', { allowSolo }, resolve);
    });
  }

  returnToLobby(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('room:returnLobby', resolve);
    });
  }

  devAddBot(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('room:devAddBot', resolve);
    });
  }

  devRemoveBot(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('room:devRemoveBot', resolve);
    });
  }

  startTask(taskId: number): Promise<AckResult<TaskStartSuccessData>> {
    return new Promise((resolve) => {
      this.socket.emit('task:start', { taskId }, resolve);
    });
  }

  completeTask(taskId: number, success: boolean): Promise<AckResult<TaskCompleteSuccessData>> {
    return new Promise((resolve) => {
      this.socket.emit('task:complete', { taskId, success }, resolve);
    });
  }

  cancelTask(taskId: number): void {
    this.socket.emit('task:cancel', { taskId });
  }

  startSabotage(taskId: number): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('sabotage:start', { taskId }, resolve);
    });
  }

  triggerLeak(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('sabotage:leak', resolve);
    });
  }

  triggerBlackout(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('sabotage:blackout', resolve);
    });
  }

  useVent(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('sabotage:vent', resolve);
    });
  }

  callMeeting(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('meeting:call', resolve);
    });
  }

  sendMeetingChat(text: string): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('meeting:chat', { text }, resolve);
    });
  }

  castMeetingVote(targetId: string | 'skip'): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('meeting:vote', { targetId }, resolve);
    });
  }

  devStartBoss(): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('room:devStartBoss', resolve);
    });
  }

  bossAction(
    action:
      | 'pin_tentacle'
      | 'strike_tentacle'
      | 'repair_plank'
      | 'rescue_player'
      | 'charge_cannon'
      | 'fire_cannon',
    tentacleId?: number
  ): Promise<AckResult> {
    return new Promise((resolve) => {
      this.socket.emit('boss:action', { action, tentacleId }, resolve);
    });
  }

  sendInput(input: InputState): void {
    if (this.socket.connected) {
      this.socket.emit('player:input', input);
    }
  }
}
