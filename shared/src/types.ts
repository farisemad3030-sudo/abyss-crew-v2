export const GamePhase = {
  LOBBY: 'LOBBY',
  ROLE_REVEAL: 'ROLE_REVEAL',
  PLAYING: 'PLAYING',
  MEETING: 'MEETING',
  BOSS_INTRO: 'BOSS_INTRO',
  BOSS_FIGHT: 'BOSS_FIGHT',
  GAME_OVER: 'GAME_OVER',
} as const;

export type GamePhase = (typeof GamePhase)[keyof typeof GamePhase];

export type DeckIndex = 0 | 1 | 2;
export type PlayerRole = 'crew' | 'saboteur';

export type TaskTemplateType =
  | 'timing_bar'
  | 'memory_sequence'
  | 'wire_connect'
  | 'rhythm_tap'
  | 'slider_balance'
  | 'scrub_clean';

export type TaskDifficulty = 'easy' | 'medium' | 'hard';

export interface TimingBarConfig {
  hitsRequired: number;
  speed: number; // cycles per second
  zoneWidth: number; // 0.12..0.32
}

export interface MemorySequenceConfig {
  length: number;
  padCount: number;
  flashMs: number;
}

export interface WireConnectConfig {
  pairs: number;
}

export interface RhythmTapConfig {
  targetTaps: number;
  drainPerSec: number;
}

export interface SliderBalanceConfig {
  holdSeconds: number;
  bandWidth: number; // 0.16..0.32
  driftSpeed: number;
}

export interface ScrubCleanConfig {
  spots: number;
  scrubHitsPerSpot: number;
}

export type TaskConfig =
  | TimingBarConfig
  | MemorySequenceConfig
  | WireConnectConfig
  | RhythmTapConfig
  | SliderBalanceConfig
  | ScrubCleanConfig;

export type TaskCategory = 'engines' | 'water' | 'navigation' | 'deck' | 'support';

export interface SabotagedVariant {
  duration: number;
  config: TaskConfig;
  reward: number;
  penalty: number;
  flavorAr: string;
}

export interface TaskDefinition {
  id: number;
  key: string;
  nameAr: string;
  location: string;
  category: TaskCategory;
  deck: DeckIndex;
  duration: number; // seconds (20-60)
  difficulty: TaskDifficulty;
  template: TaskTemplateType;
  icon: string;
  accentColor: string;
  flavorAr: string;
  actionLabelAr: string;
  config: TaskConfig;
  reward: number; // integrity gain on success
  penalty: number; // integrity loss on fail/timeout
  sabotaged: SabotagedVariant;
}

export interface AssignedTask {
  taskId: number;
  status: 'pending' | 'active' | 'completed' | 'failed';
  isFake: boolean;
  startedAt: number | null;
  deadlineAt: number | null;
}

export interface PrivatePlayerData {
  role: PlayerRole;
  tasks: AssignedTask[];
  saboteurCooldowns?: SaboteurCooldowns;
}

export const INNOCENT_EJECT_PENALTY = 10;

export interface GameOverSummary {
  winner: 'crew' | 'saboteur';
  reason:
    | 'tasks_completed'
    | 'integrity_zero'
    | 'timeout'
    | 'saboteur_ejected'
    | 'sabotage_overload'
    | 'saboteur_majority'
    | 'boss_defeated'
    | 'all_eliminated';
  saboteurId: string | null;
  saboteurName: string;
  saboteurActions?: string[];
  completedTasks: number;
  totalCrewTasks: number;
  finalIntegrity: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  sentAt: number;
}

export interface MeetingResult {
  ejectedPlayerId: string | null;
  ejectedName: string | null;
  wasSaboteur: boolean;
  isTie: boolean;
  wasSkip: boolean;
  tally: Record<string, number>; // playerId or 'skip' -> votes
}

export interface MeetingState {
  callerId: string;
  callerName: string;
  stage: 'discussion' | 'voting' | 'result';
  stageEndsAt: number;
  messages: ChatMessage[];
  votedPlayerIds: string[];
  result: MeetingResult | null;
}

export interface SaboteurCooldowns {
  sabotageEndsAt: number;
  leakEndsAt: number;
  blackoutEndsAt: number;
  ventEndsAt: number;
  channelTaskId: number | null;
  channelEndsAt: number | null;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const SERVER_TICK_RATE = 20;
export const SERVER_TICK_MS = 1000 / SERVER_TICK_RATE;
export const ROUND_DURATION_SEC = 480; // 8 minutes
export const ROLE_REVEAL_MS = 3000;
export const TASKS_PER_PLAYER = 3;
export const CREW_WIN_TASK_RATIO = 0.7;
export const SPEED_BOOST_DURATION_MS = 20_000;
export const SPEED_BOOST_MULTIPLIER = 1.35;
export const MAX_ACTIVE_SABOTAGES = 5;
export const SABOTAGE_CHANNEL_MS = 4_000;
export const SABOTAGE_COOLDOWN_MS = 30_000;
export const LEAK_COOLDOWN_MS = 35_000;
export const LEAK_INTEGRITY_DAMAGE = 12;
export const BLACKOUT_DURATION_MS = 15_000;
export const BLACKOUT_COOLDOWN_MS = 45_000;
export const VENT_COOLDOWN_MS = 10_000;
export const MEETING_DISCUSSION_SEC = 45;
export const MEETING_VOTING_SEC = 20;
export const BOSS_INTRO_MS = 4_000;
export const BOSS_LAST_STAND_SEC = 45;
export const BOSS_GRAB_DURATION_MS = 10_000;

export type BossStage = 'tentacles' | 'head' | 'last_stand';
export type TentacleRole = 'deck_slam' | 'ship_tilt' | 'grabber';

export interface TentacleState {
  id: number; // 0, 1, 2
  role: TentacleRole;
  nameAr: string;
  deck: DeckIndex;
  x: number;
  hp: number;
  maxHp: number;
  severed: boolean;
  pinnedBy: string[]; // player IDs pinning with net
}

export interface BossState {
  stage: BossStage;
  introEndsAt: number | null;
  headHp: number;
  headMaxHp: number;
  tentacles: TentacleState[];
  pinsRequired: number; // scales with active player count (1 for <=3, 2 for >=4)
  shipTilt: number; // -1..1
  tiltTarget: -1 | 0 | 1;
  brokenPlanks: number;
  grabbedPlayerId: string | null;
  grabEndsAt: number | null;
  cannonCharge: number; // 0..100
  lastStandEndsAt: number | null;
  attackCooldownAt: number;
}

export const PLAYER_COLORS = [
  { id: 'crimson', hex: '#ef4444', nameAr: 'أحمر' },
  { id: 'cobalt', hex: '#3b82f6', nameAr: 'أزرق' },
  { id: 'emerald', hex: '#22c55e', nameAr: 'أخضر' },
  { id: 'amber', hex: '#f59e0b', nameAr: 'ذهبي' },
  { id: 'violet', hex: '#a855f7', nameAr: 'بنفسجي' },
  { id: 'cyan', hex: '#06b6d4', nameAr: 'سماوي' },
] as const;

export type PlayerColorId = (typeof PLAYER_COLORS)[number]['id'];

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (for climbing ladders)
  interact: boolean;
  seq: number;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string; // hex color
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 'left' | 'right';
  deck: DeckIndex;
  onLadder: boolean;
  nearTaskId: number | null;
  nearVentId: string | null;
  workingTaskId: number | null;
  isSpectator: boolean;
  usedEmergencyBell: boolean;
  lastInputSeq: number;
}

export interface RoomState {
  code: string;
  phase: GamePhase;
  hostId: string;
  devMode: boolean;
  players: PlayerState[];
  integrity: number; // 0..100
  timeLeftSec: number; // 0..480
  completedTasks: number;
  totalCrewTasks: number;
  targetTasks: number;
  floodLevel: number; // 0..1
  sabotagedTaskIds: number[];
  speedBoostEndsAt: number | null;
  blackoutEndsAt: number | null;
  meeting: MeetingState | null;
  boss: BossState | null;
  roleRevealEndsAt: number | null;
  gameOver: GameOverSummary | null;
  serverTime: number;
}

export interface WorldSnapshot {
  tick: number;
  serverTime: number;
  phase: GamePhase;
  integrity: number;
  timeLeftSec: number;
  completedTasks: number;
  totalCrewTasks: number;
  targetTasks: number;
  floodLevel: number;
  sabotagedTaskIds: number[];
  speedBoostActive: boolean;
  blackoutActive: boolean;
  boss: BossState | null;
  players: Array<{
    id: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: 'left' | 'right';
    deck: DeckIndex;
    onLadder: boolean;
    nearTaskId: number | null;
    nearVentId: string | null;
    workingTaskId: number | null;
    isSpectator: boolean;
    connected: boolean;
    lastInputSeq: number;
  }>;
}

export type ErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'INVALID_NAME'
  | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_HOST'
  | 'NAME_TAKEN'
  | 'INVALID_PHASE'
  | 'TASK_NOT_ASSIGNED'
  | 'TASK_ALREADY_DONE'
  | 'TASK_TOO_FAR'
  | 'TASK_NOT_ACTIVE'
  | 'NOT_SABOTEUR'
  | 'ON_COOLDOWN'
  | 'ALREADY_SABOTAGED'
  | 'BELL_ALREADY_USED'
  | 'SPECTATOR_FORBIDDEN'
  | 'ALREADY_VOTED';

export interface AckResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: ErrorCode;
}
