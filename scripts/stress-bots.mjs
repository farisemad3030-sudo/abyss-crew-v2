import { io } from 'socket.io-client';

const SERVER_URL = process.env.SERVER_URL ?? 'http://127.0.0.1:3001';
const BOT_COUNT = 6;
const RUN_MS = Number(process.env.RUN_MS ?? 5000);

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout on ${event}`)), 5000);
    const cb = (res) => {
      clearTimeout(timer);
      resolve(res);
    };
    if (payload === undefined) socket.emit(event, cb);
    else socket.emit(event, payload, cb);
  });
}

async function main() {
  console.log(`🤖 Starting ${BOT_COUNT}-bot stress test against ${SERVER_URL}...`);
  const sockets = [];
  let snapshotsReceived = 0;

  for (let i = 0; i < BOT_COUNT; i++) {
    const s = io(SERVER_URL, { transports: ['websocket'] });
    await new Promise((resolve, reject) => {
      s.once('connect', resolve);
      s.once('connect_error', reject);
    });
    s.on('world:snapshot', () => {
      snapshotsReceived += 1;
    });
    sockets.push(s);
  }

  const host = sockets[0];
  const created = await emitAck(host, 'room:create', { name: 'BotHost', color: '#ef4444' });
  if (!created.ok) throw new Error(`Create failed: ${created.error}`);
  const code = created.data.room.code;
  console.log(`✅ Room created: ${code}`);

  for (let i = 1; i < BOT_COUNT; i++) {
    const joined = await emitAck(sockets[i], 'room:join', {
      code,
      name: `Bot_${i + 1}`,
      color: '',
    });
    if (!joined.ok) throw new Error(`Bot ${i + 1} join failed: ${joined.error}`);
  }
  console.log(`✅ All ${BOT_COUNT} bots joined room ${code}`);

  const started = await emitAck(host, 'room:start', { allowSolo: false });
  if (!started.ok) throw new Error(`Start failed: ${started.error}`);
  console.log('✅ Match started (ROLE_REVEAL -> PLAYING)');

  // Stream 20 Hz movement inputs from all 6 bots
  let seq = 0;
  const interval = setInterval(() => {
    seq += 1;
    sockets.forEach((s, idx) => {
      const dir = Math.sin(seq * 0.1 + idx) > 0 ? 1 : -1;
      s.emit('player:input', { moveX: dir, moveY: 0, interact: false, seq });
    });
  }, 50);

  // Mid-game disconnect & reconnect test on Bot_2
  await new Promise((r) => setTimeout(r, 3400));
  sockets[1].disconnect();
  await new Promise((r) => setTimeout(r, 300));
  const reconnSock = io(SERVER_URL, { transports: ['websocket'] });
  await new Promise((resolve) => reconnSock.once('connect', resolve));
  const reconnRes = await emitAck(reconnSock, 'room:join', {
    code,
    name: 'Bot_2',
    color: '',
  });
  if (!reconnRes.ok || !reconnRes.data.reconnected) {
    throw new Error('Mid-game reconnect failed!');
  }
  sockets[1] = reconnSock;
  console.log('✅ Bot_2 mid-game reconnect verified');

  await new Promise((r) => setTimeout(r, Math.max(1000, RUN_MS - 3700)));
  clearInterval(interval);

  sockets.forEach((s) => s.disconnect());
  console.log(`✅ Stress test complete! Total snapshots received across 6 bots: ${snapshotsReceived}`);
  if (snapshotsReceived < 20) {
    throw new Error(`Expected >= 20 snapshots, got ${snapshotsReceived}`);
  }
}

main().catch((err) => {
  console.error('❌ Stress test failed:', err);
  process.exit(1);
});
