import './style.css';
import { GamePhase, SERVER_TICK_MS } from '@abyss/shared';
import { t } from './i18n/index.js';
import { SoundManager } from './audio/soundManager.js';
import { SocketClient } from './net/socketClient.js';
import { LobbyUI } from './ui/lobby.js';
import { HudUI } from './ui/hud.js';
import { TouchControls } from './ui/touchControls.js';
import { GameOverOverlay, RoleRevealOverlay, ToastBanner } from './ui/overlays.js';
import { MeetingOverlay } from './ui/meetingOverlay.js';
import { BossHud } from './ui/bossHud.js';
import { TaskModalSystem } from './tasks/taskModal.js';
import { createPhaserGame } from './game/createGame.js';
import { mountDebugPage } from './debug/debugPage.js';

const sound = new SoundManager();

if (window.location.pathname === '/debug' || window.location.pathname === '/debug/') {
  const appEl = document.getElementById('app')!;
  document.documentElement.style.overflow = 'auto';
  document.body.style.overflow = 'auto';
  appEl.style.overflow = 'auto';
  mountDebugPage(appEl, sound);
} else {
  bootGameApp(sound);
}

function bootGameApp(sound: SoundManager): void {
const params = new URLSearchParams(window.location.search);
const devMode = params.get('dev') === '1';

const gameContainer = document.getElementById('game-container')!;
const lobbyContainer = document.getElementById('lobby-overlay')!;
const hudContainer = document.getElementById('hud-overlay')!;
const bossContainer = document.getElementById('boss-overlay')!;
const touchContainer = document.getElementById('touch-overlay')!;
const taskContainer = document.getElementById('task-overlay')!;
const meetingContainer = document.getElementById('meeting-overlay')!;
const roleContainer = document.getElementById('role-overlay')!;
const gameOverContainer = document.getElementById('gameover-overlay')!;
const toastEl = document.getElementById('toast-banner')!;

const client = new SocketClient();
const lobby = new LobbyUI(lobbyContainer, client, devMode);
const roleOverlay = new RoleRevealOverlay(roleContainer);
const toast = new ToastBanner(toastEl);
const gameOverOverlay = new GameOverOverlay(gameOverContainer, () => {
  sound.playClick();
  void client.returnToLobby();
});
const meetingOverlay = new MeetingOverlay(meetingContainer, {
  onSendChat: (text) => {
    void client.sendMeetingChat(text);
  },
  onVote: (targetId) => {
    sound.playClick();
    void client.castMeetingVote(targetId);
  },
  onReturnLobby: () => {
    sound.playClick();
    void client.returnToLobby();
  },
});

const bossHud = new BossHud(bossContainer, (action, tentacleId) => {
  if (action === 'fire_cannon') sound.playCannon();
  else sound.playClick();
  void client.bossAction(action, tentacleId);
});

const taskModal = new TaskModalSystem(taskContainer, {
  onSubmit: async (taskId, success) => {
    await client.completeTask(taskId, success);
  },
  onCancel: (taskId) => {
    client.cancelTask(taskId);
  },
  onTickSound: () => sound.playClick(),
});

let currentNearTaskId: number | null = null;
let lastPhase: GamePhase | null = null;

async function tryStartNearbyTask(): Promise<void> {
  if (taskModal.isOpen()) return;
  if (!client.room || client.room.phase !== GamePhase.PLAYING) return;
  if (currentNearTaskId === null || !client.privateData) return;

  const isSabotaged = Boolean(client.room.sabotagedTaskIds.includes(currentNearTaskId));
  const assigned = client.privateData.tasks.find(
    (item) => item.taskId === currentNearTaskId && item.status !== 'completed'
  );
  const canRepairSab = isSabotaged && client.privateData.role === 'crew';
  if (!assigned && !canRepairSab) return;

  const res = await client.startTask(currentNearTaskId);
  if (res.ok && res.data) {
    sound.playTaskOpen();
    taskModal.open(res.data.task, res.data.definition, isSabotaged);
  } else if (res.error) {
    toast.show(t(`errors.${res.error}`), 'danger');
  }
}

const hud = new HudUI(
  hudContainer,
  {
    onLeave: () => {
      taskModal.close();
      client.leaveRoom();
    },
    onToggleMute: () => sound.toggleMute(),
    onInteractClick: () => void tryStartNearbyTask(),
    onCallMeeting: async () => {
      const res = await client.callMeeting();
      if (!res.ok && res.error) toast.show(t(`errors.${res.error}`), 'danger');
    },
    onSabotageTask: async () => {
      if (currentNearTaskId === null) return;
      const res = await client.startSabotage(currentNearTaskId);
      if (res.ok) toast.show('⏳ ابقَ ثابتاً 4 ثوانٍ لإتمام التخريب...', 'info');
      else if (res.error) toast.show(t(`errors.${res.error}`), 'danger');
    },
    onSabotageLeak: async () => {
      const res = await client.triggerLeak();
      if (!res.ok && res.error) toast.show(t(`errors.${res.error}`), 'danger');
    },
    onSabotageBlackout: async () => {
      const res = await client.triggerBlackout();
      if (!res.ok && res.error) toast.show(t(`errors.${res.error}`), 'danger');
    },
    onSabotageVent: async () => {
      const res = await client.useVent();
      if (res.ok) sound.playClick();
      else if (res.error) toast.show(t(`errors.${res.error}`), 'danger');
    },
  },
  sound.isMuted()
);

const touch = new TouchControls(touchContainer);
const { scene } = createPhaserGame(gameContainer);

scene.onLocalTelemetry = ({ deck, nearTaskId, nearVentId }) => {
  currentNearTaskId = nearTaskId;
  hud.updateLocalPlayer(deck, nearTaskId, nearVentId);
  const canInteract = Boolean(
    nearTaskId !== null &&
      (client.privateData?.tasks.some(
        (item) => item.taskId === nearTaskId && item.status !== 'completed'
      ) ||
        (client.privateData?.role === 'crew' && client.room?.sabotagedTaskIds.includes(nearTaskId)))
  );
  touch.setInteractReady(canInteract);
};

client.onStatus((status) => {
  hud.updateStatus(status);
});

client.onPrivateData((priv) => {
  hud.updatePrivateData(priv);
  scene.setPrivateData(priv);
  roleOverlay.update(client.room, priv);
});

client.onTaskResult((res) => {
  taskModal.closeIfMatching(res.taskId);
  if (res.status === 'completed') {
    sound.playTaskSuccess();
    toast.show(res.isFake ? t('taskModal.fakeSuccess') : t('taskModal.success'), 'success');
  } else {
    sound.playTaskFail();
    toast.show(res.reason === 'timeout' ? t('taskModal.timeout') : t('taskModal.failed'), 'danger');
  }
});

client.onNotice((notice) => {
  if (notice.type === 'warn') sound.playAlarm();
  toast.show(notice.message, notice.type === 'warn' ? 'danger' : 'info');
});

client.onRoomState((room) => {
  lobby.render(room);
  hud.updateRoom(room, client.playerId);
  roleOverlay.update(room, client.privateData);
  meetingOverlay.update(room, client.playerId);
  bossHud.update(room?.phase ?? null, room?.boss ?? null, room);
  gameOverOverlay.update(room, client.playerId);

  const inPlayable = Boolean(
    room && (room.phase === GamePhase.PLAYING || room.phase === GamePhase.BOSS_FIGHT)
  );
  touch.setVisible(inPlayable);
  if (!inPlayable) {
    taskModal.close();
  }

  // Trigger audio cues on phase changes
  const nextPhase = room?.phase ?? null;
  if (nextPhase !== lastPhase) {
    if (nextPhase === GamePhase.ROLE_REVEAL && client.privateData) {
      sound.playRoleReveal(client.privateData.role === 'saboteur');
    } else if (nextPhase === GamePhase.MEETING) {
      sound.playBell();
    } else if (nextPhase === GamePhase.GAME_OVER && room?.gameOver) {
      sound.setTension(0);
      sound.playGameOver(room.gameOver.winner === 'crew');
    } else if (nextPhase === GamePhase.LOBBY || nextPhase === null) {
      sound.setTension(0);
    }
    lastPhase = nextPhase;
  }

  scene.syncRoom(room, client.playerId);
});

client.onSnapshot((snapshot) => {
  scene.applySnapshot(snapshot);
  bossHud.update(snapshot.phase, snapshot.boss, client.room);
  const tension =
    snapshot.phase === GamePhase.BOSS_FIGHT
      ? 0.9
      : Math.max(0, (70 - snapshot.integrity) / 70);
  sound.setTension(tension);
  hud.updateMeters(
    snapshot.integrity,
    snapshot.timeLeftSec,
    snapshot.completedTasks,
    snapshot.targetTasks
  );
});

// Keyboard state (WASD + Arrow keys + E)
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (
    document.activeElement instanceof HTMLInputElement ||
    document.activeElement instanceof HTMLTextAreaElement
  ) {
    return;
  }
  if (e.code === 'KeyE' && !e.repeat) {
    void tryStartNearbyTask();
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});
window.addEventListener('blur', () => {
  keys.clear();
});

// Stream input intents to authoritative server at 20 Hz
let inputSeq = 0;
let prevTouchInteract = false;
setInterval(() => {
  if (
    !client.room ||
    (client.room.phase !== GamePhase.PLAYING && client.room.phase !== GamePhase.BOSS_FIGHT)
  ) {
    return;
  }

  if (touch.state.interact && !prevTouchInteract) {
    void tryStartNearbyTask();
  }
  prevTouchInteract = touch.state.interact;

  if (taskModal.isOpen()) {
    inputSeq += 1;
    client.sendInput({ moveX: 0, moveY: 0, interact: false, seq: inputSeq });
    return;
  }

  let kbX = 0;
  let kbY = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) kbX -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) kbX += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) kbY -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) kbY += 1;
  const kbInteract = keys.has('KeyE');

  const moveX = Math.abs(touch.state.moveX) > 0.05 ? touch.state.moveX : kbX;
  const moveY = Math.abs(touch.state.moveY) > 0.05 ? touch.state.moveY : kbY;
  const interact = touch.state.interact || kbInteract;

  inputSeq += 1;
  client.sendInput({ moveX, moveY, interact, seq: inputSeq });
}, SERVER_TICK_MS);
}
