import type {
  AckResult,
  AssignedTask,
  InputState,
  PrivatePlayerData,
  RoomState,
  TaskDefinition,
  WorldSnapshot,
} from './types.js';

export interface JoinRoomPayload {
  code: string;
  name: string;
  color: string;
}

export interface CreateRoomPayload {
  name: string;
  color: string;
  devMode?: boolean;
}

export interface JoinSuccessData {
  playerId: string;
  room: RoomState;
  reconnected: boolean;
}

export interface TaskStartSuccessData {
  task: AssignedTask;
  definition: TaskDefinition;
}

export interface TaskCompleteSuccessData {
  integrity: number;
  completedTasks: number;
  totalCrewTasks: number;
}

export interface TaskResultEvent {
  taskId: number;
  status: 'completed' | 'failed';
  reason: 'done' | 'failed' | 'timeout';
  isFake: boolean;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: CreateRoomPayload,
    cb: (res: AckResult<JoinSuccessData>) => void
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    cb: (res: AckResult<JoinSuccessData>) => void
  ) => void;
  'room:leave': () => void;
  'room:start': (
    payload: { allowSolo?: boolean },
    cb: (res: AckResult) => void
  ) => void;
  'room:returnLobby': (cb: (res: AckResult) => void) => void;
  'room:devAddBot': (cb: (res: AckResult) => void) => void;
  'room:devRemoveBot': (cb: (res: AckResult) => void) => void;
  'player:input': (input: InputState) => void;
  'task:start': (
    payload: { taskId: number },
    cb: (res: AckResult<TaskStartSuccessData>) => void
  ) => void;
  'task:complete': (
    payload: { taskId: number; success: boolean },
    cb: (res: AckResult<TaskCompleteSuccessData>) => void
  ) => void;
  'task:cancel': (payload: { taskId: number }) => void;
  'sabotage:start': (payload: { taskId: number }, cb: (res: AckResult) => void) => void;
  'sabotage:leak': (cb: (res: AckResult) => void) => void;
  'sabotage:blackout': (cb: (res: AckResult) => void) => void;
  'sabotage:vent': (cb: (res: AckResult) => void) => void;
  'meeting:call': (cb: (res: AckResult) => void) => void;
  'meeting:chat': (payload: { text: string }, cb: (res: AckResult) => void) => void;
  'meeting:vote': (payload: { targetId: string | 'skip' }, cb: (res: AckResult) => void) => void;
  'boss:action': (
    payload: {
      action: 'pin_tentacle' | 'strike_tentacle' | 'repair_plank' | 'rescue_player' | 'charge_cannon' | 'fire_cannon';
      tentacleId?: number;
    },
    cb: (res: AckResult) => void
  ) => void;
  'room:devStartBoss': (cb: (res: AckResult) => void) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void;
  'world:snapshot': (snapshot: WorldSnapshot) => void;
  'player:private': (data: PrivatePlayerData) => void;
  'task:result': (result: TaskResultEvent) => void;
  'room:notice': (notice: { type: 'info' | 'warn'; message: string }) => void;
}
