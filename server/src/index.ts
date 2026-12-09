import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@abyss/shared';
import { getLanIp } from './network.js';
import { RoomManager } from './roomManager.js';
import { startGameLoop } from './gameLoop.js';

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_PORT = Number(process.env.CLIENT_PORT ?? 5173);
const LAN_IP = getLanIp();

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/lan-info', (_req, res) => {
  res.json({
    lanIp: LAN_IP,
    serverPort: PORT,
    clientPort: CLIENT_PORT,
    lanUrl: `http://${LAN_IP}:${process.env.NODE_ENV === 'production' ? PORT : CLIENT_PORT}`,
  });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: '*' },
});

const roomManager = new RoomManager();

function emitRoomState(code: string): void {
  const managed = roomManager.getRoom(code);
  if (!managed) return;
  io.to(code).emit('room:state', roomManager.cloneRoomState(managed.state));
}

function emitPrivateToPlayer(code: string, playerId: string): void {
  const managed = roomManager.getRoom(code);
  if (!managed) return;
  const sockId = managed.playerIdToSocket.get(playerId);
  if (!sockId) return;
  const priv = roomManager.getPrivateData(code, playerId);
  if (priv) {
    io.to(sockId).emit('player:private', priv);
  }
}

function emitPrivateToAll(code: string): void {
  const managed = roomManager.getRoom(code);
  if (!managed) return;
  for (const p of managed.state.players) {
    if (!p.isBot) emitPrivateToPlayer(code, p.id);
  }
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload, cb) => {
    const res = roomManager.createRoom(
      socket.id,
      payload?.name ?? '',
      payload?.color ?? '',
      Boolean(payload?.devMode)
    );
    if (res.ok && res.data) {
      socket.join(res.data.room.code);
      emitRoomState(res.data.room.code);
    }
    cb(res);
  });

  socket.on('room:join', (payload, cb) => {
    const res = roomManager.joinRoom(
      socket.id,
      payload?.code ?? '',
      payload?.name ?? '',
      payload?.color ?? ''
    );
    if (res.ok && res.data) {
      socket.join(res.data.room.code);
      emitRoomState(res.data.room.code);
      if (res.data.reconnected) {
        emitPrivateToPlayer(res.data.room.code, res.data.playerId);
      }
    }
    cb(res);
  });

  socket.on('room:devAddBot', (cb) => {
    const res = roomManager.devAddBot(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) emitRoomState(managed.state.code);
    cb(res);
  });

  socket.on('room:devRemoveBot', (cb) => {
    const res = roomManager.devRemoveBot(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) emitRoomState(managed.state.code);
    cb(res);
  });

  socket.on('room:start', (payload, cb) => {
    const res = roomManager.startGame(socket.id, Boolean(payload?.allowSolo));
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      emitRoomState(managed.state.code);
      emitPrivateToAll(managed.state.code);
    }
    cb(res);
  });

  socket.on('room:returnLobby', (cb) => {
    const res = roomManager.returnToLobby(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      emitRoomState(managed.state.code);
    }
    cb(res);
  });

  socket.on('task:start', (payload, cb) => {
    const res = roomManager.startTask(socket.id, payload?.taskId);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      const playerId = managed.socketToPlayerId.get(socket.id);
      if (playerId) emitPrivateToPlayer(managed.state.code, playerId);
    }
    cb(res);
  });

  socket.on('task:complete', (payload, cb) => {
    const res = roomManager.completeTask(socket.id, payload?.taskId, Boolean(payload?.success));
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      const playerId = managed.socketToPlayerId.get(socket.id);
      if (playerId) {
        emitPrivateToPlayer(managed.state.code, playerId);
        socket.emit('task:result', {
          taskId: payload.taskId,
          status: payload.success ? 'completed' : 'failed',
          reason: payload.success ? 'done' : 'failed',
          isFake: Boolean(res.isFake),
        });
      }
      if (res.special?.notice) {
        if (res.special.broadcastAll) {
          io.to(managed.state.code).emit('room:notice', res.special.notice);
        } else {
          socket.emit('room:notice', res.special.notice);
        }
      }
      if (res.phaseChanged) {
        emitRoomState(managed.state.code);
      }
    }
    cb({ ok: res.ok, data: res.data, error: res.error });
  });

  socket.on('task:cancel', (payload) => {
    const cancelled = roomManager.cancelTask(socket.id, payload?.taskId);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (cancelled && managed) {
      const playerId = managed.socketToPlayerId.get(socket.id);
      if (playerId) emitPrivateToPlayer(managed.state.code, playerId);
    }
  });

  // ===== PHASE 4: SABOTEUR & MEETINGS =====
  socket.on('sabotage:start', (payload, cb) => {
    const res = roomManager.startSabotage(socket.id, payload?.taskId);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed && managed.saboteurId) {
      emitPrivateToPlayer(managed.state.code, managed.saboteurId);
    }
    cb(res);
  });

  socket.on('sabotage:leak', (cb) => {
    const res = roomManager.triggerLeak(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      if (managed.saboteurId) emitPrivateToPlayer(managed.state.code, managed.saboteurId);
      io.to(managed.state.code).emit('room:notice', {
        type: 'warn',
        message: '🌊 إنذار! تم فتح تسريب مياه جديد في السفينة!',
      });
      if (res.phaseChanged) emitRoomState(managed.state.code);
    }
    cb({ ok: res.ok, error: res.error });
  });

  socket.on('sabotage:blackout', (cb) => {
    const res = roomManager.triggerBlackout(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      if (managed.saboteurId) emitPrivateToPlayer(managed.state.code, managed.saboteurId);
      io.to(managed.state.code).emit('room:notice', {
        type: 'warn',
        message: '💡 انقطعت الإضاءة في السفينة لمدة 15 ثانية!',
      });
    }
    cb(res);
  });

  socket.on('sabotage:vent', (cb) => {
    const res = roomManager.useVent(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed && managed.saboteurId) {
      emitPrivateToPlayer(managed.state.code, managed.saboteurId);
    }
    cb(res);
  });

  socket.on('meeting:call', (cb) => {
    const res = roomManager.callMeeting(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      emitRoomState(managed.state.code);
      io.to(managed.state.code).emit('room:notice', {
        type: 'warn',
        message: '🔔 اجتماع طارئ! اجتمع الطاقم للنقاش والتصويت.',
      });
    }
    cb(res);
  });

  socket.on('meeting:chat', (payload, cb) => {
    const res = roomManager.sendMeetingChat(socket.id, payload?.text ?? '');
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) emitRoomState(managed.state.code);
    cb(res);
  });

  socket.on('meeting:vote', (payload, cb) => {
    const res = roomManager.castMeetingVote(socket.id, payload?.targetId ?? 'skip');
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) emitRoomState(managed.state.code);
    cb({ ok: res.ok, error: res.error });
  });

  // ===== PHASE 5: GIANT OCTOPUS BOSS =====
  socket.on('room:devStartBoss', (cb) => {
    const res = roomManager.devStartBoss(socket.id);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed) {
      emitRoomState(managed.state.code);
      io.to(managed.state.code).emit('room:notice', {
        type: 'warn',
        message: '🦑 ظهر الأخطبوط العملاق! الكل يتحد للنجاة!',
      });
    }
    cb(res);
  });

  socket.on('boss:action', (payload, cb) => {
    const res = roomManager.performBossAction(socket.id, payload.action, payload.tentacleId);
    const managed = roomManager.getRoomBySocket(socket.id);
    if (res.ok && managed && res.notice) {
      io.to(managed.state.code).emit('room:notice', { type: 'info', message: res.notice });
    }
    cb({ ok: res.ok, error: res.error });
  });

  socket.on('player:input', (input) => {
    roomManager.setPlayerInput(socket.id, input);
  });

  const handleLeave = () => {
    const result = roomManager.leaveRoom(socket.id);
    if (result) {
      socket.leave(result.code);
      if (!result.deleted) {
        emitRoomState(result.code);
      }
    }
  };

  socket.on('room:leave', handleLeave);
  socket.on('disconnect', handleLeave);
});

startGameLoop(roomManager, {
  onSnapshot: (code, snapshot) => {
    io.to(code).emit('world:snapshot', snapshot);
  },
  onRoomStateChanged: (code) => {
    emitRoomState(code);
  },
  onTaskTimeout: (sockId, result, playerId, code) => {
    io.to(sockId).emit('task:result', result);
    emitPrivateToPlayer(code, playerId);
  },
  onPrivateUpdate: (code, playerId) => {
    emitPrivateToPlayer(code, playerId);
  },
  onPlayerNotice: (sockId, notice) => {
    io.to(sockId).emit('room:notice', notice);
  },
  onRoomNotice: (code, notice) => {
    io.to(code).emit('room:notice', notice);
  },
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('⚓ Abyss Crew v2 Server running!');
  console.log(`   Local API:   http://localhost:${PORT}`);
  console.log(`   LAN Play:    http://${LAN_IP}:${CLIENT_PORT}`);
  console.log(`   Dev Mode:    http://${LAN_IP}:${CLIENT_PORT}/?dev=1`);
  console.log('');
});
