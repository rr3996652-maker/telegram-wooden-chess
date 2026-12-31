'use strict';

require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');
const { ChessGame } = require('./chess-engine.js');

const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const WEBAPP_URL = (process.env.WEBAPP_URL || '').trim().replace(/\/+$/, '');
const USE_WEBHOOK = String(process.env.USE_WEBHOOK || 'false').toLowerCase() === 'true';
const WEBHOOK_SECRET = (process.env.WEBHOOK_SECRET || crypto.randomBytes(16).toString('hex')).trim();
const MONETAG_ZONE_ID = (process.env.MONETAG_ZONE_ID || '').trim();
const MONETAG_SDK_NAME = (process.env.MONETAG_SDK_NAME || (MONETAG_ZONE_ID ? `show_${MONETAG_ZONE_ID}` : '')).trim();
const MONETAG_SDK_URL = (process.env.MONETAG_SDK_URL || 'https://libtl.com/sdk.js').trim();
const MONETAG_POSTBACK_KEY = (process.env.MONETAG_POSTBACK_KEY || '').trim();

let BOT_USERNAME = (process.env.BOT_USERNAME || '').trim().replace(/^@/, '');

// -----------------------------
// Lightweight Persistent Store
// -----------------------------
const DATA_DIR = path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

let store = { users: {}, adEvents: [] };
try {
  if (fs.existsSync(STORE_FILE)) {
    store = { ...store, ...JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) };
  }
} catch (_) {
  store = { users: {}, adEvents: [] };
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
    } catch (err) {
      console.error('Failed to save store:', err.message);
    }
  }, 400);
}

function getOrCreateUser(id, name) {
  const key = String(id || 'guest');
  if (!store.users[key]) {
    store.users[key] = {
      id: key,
      name: (name || 'Меҳмон').slice(0, 28),
      rating: 1200,
      wins: 0,
      losses: 0,
      draws: 0,
      coins: 50,
      adsWatched: 0,
      updatedAt: Date.now()
    };
    scheduleSave();
  } else if (name && name !== 'Меҳмон' && store.users[key].name !== name.slice(0, 28)) {
    store.users[key].name = name.slice(0, 28);
    store.users[key].updatedAt = Date.now();
    scheduleSave();
  }
  return store.users[key];
}

// -----------------------------
// Express App & REST Endpoints
// -----------------------------
const app = express();
app.use(express.json());
// Flat-layout static allowlist (keeps server.js, package.json, .env, and data/ private)
const PUBLIC_FILES = new Set([
  '/index.html',
  '/styles.css',
  '/chess-engine.js',
  '/pieces.js',
  '/sound.js',
  '/monetag.js',
  '/app.js'
]);
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.use((req, res, next) => {
  if (req.method === 'GET' && PUBLIC_FILES.has(req.path)) {
    return res.sendFile(path.join(__dirname, req.path.slice(1)));
  }
  return next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    onlinePlayers: clients.size,
    activeRooms: rooms.size,
    botConfigured: Boolean(BOT_TOKEN),
    monetagConfigured: Boolean(MONETAG_ZONE_ID)
  });
});

app.get('/api/config', (_req, res) => {
  res.json({
    botUsername: BOT_USERNAME,
    webAppUrl: WEBAPP_URL,
    onlinePlayers: clients.size,
    monetag: {
      zoneId: MONETAG_ZONE_ID,
      sdkName: MONETAG_SDK_NAME,
      sdkUrl: MONETAG_SDK_URL,
      autoEnabled: String(process.env.MONETAG_AUTO_ENABLED || 'true').toLowerCase() !== 'false',
      autoSettings: {
        frequency: Number(process.env.MONETAG_AUTO_FREQUENCY || 2),
        capping: Number(process.env.MONETAG_AUTO_CAPPING || 0.1),
        interval: Number(process.env.MONETAG_AUTO_INTERVAL || 45),
        timeout: Number(process.env.MONETAG_AUTO_TIMEOUT || 20),
        everyPage: false
      }
    }
  });
});

app.get('/api/profile/:id', (req, res) => {
  const user = getOrCreateUser(req.params.id, req.query.name);
  res.json(user);
});

app.post('/api/profile/:id/reward', (req, res) => {
  const user = getOrCreateUser(req.params.id, req.body && req.body.name);
  const amount = Math.min(200, Math.max(1, Number((req.body && req.body.amount) || 25)));
  const reason = String((req.body && req.body.reason) || 'ad_reward');
  user.coins += amount;
  if (reason.startsWith('ad')) user.adsWatched += 1;
  user.updatedAt = Date.now();
  scheduleSave();
  res.json({ ok: true, user });
});

app.get('/api/leaderboard', (_req, res) => {
  const list = Object.values(store.users)
    .filter((u) => u.id && !u.id.startsWith('test_') && (u.wins + u.losses + u.draws > 0 || u.rating !== 1200))
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins)
    .slice(0, 20)
    .map((u) => ({
      id: u.id,
      name: u.name,
      rating: u.rating,
      wins: u.wins,
      losses: u.losses,
      draws: u.draws
    }));
  res.json({ leaderboard: list });
});

/**
 * Monetag Server-to-Server Postback Endpoint
 * Example URL to paste in Monetag SSP dashboard:
 * https://YOUR-DOMAIN/api/monetag/postback?ymid={ymid}&telegram_id={telegram_id}&event={reward_event_type}&price={estimated_price}&var={request_var}&key=YOUR_KEY
 */
app.get('/api/monetag/postback', (req, res) => {
  if (MONETAG_POSTBACK_KEY && req.query.key !== MONETAG_POSTBACK_KEY) {
    return res.status(403).send('Forbidden');
  }
  const telegramId = String(req.query.telegram_id || '').trim();
  const ymid = String(req.query.ymid || '').trim();
  const eventType = String(req.query.event || req.query.reward_event_type || '').trim();
  const price = Number(req.query.price || req.query.estimated_price || 0);
  const requestVar = String(req.query.var || req.query.request_var || '').trim();

  store.adEvents.push({
    at: Date.now(),
    telegramId,
    ymid,
    eventType,
    price,
    requestVar
  });
  if (store.adEvents.length > 500) store.adEvents = store.adEvents.slice(-500);

  if (telegramId && (eventType === 'valued' || eventType === 'impression')) {
    const user = getOrCreateUser(telegramId);
    if (eventType === 'valued') {
      user.coins += 30;
      user.adsWatched += 1;
      user.updatedAt = Date.now();
    }
  }
  scheduleSave();
  res.status(200).send('OK');
});

// Telegram Webhook Endpoint (when USE_WEBHOOK=true)
app.post(`/telegram/webhook/${WEBHOOK_SECRET}`, (req, res) => {
  res.sendStatus(200);
  handleTelegramUpdate(req.body).catch((err) => console.error('Webhook error:', err.message));
});

// -----------------------------
// WebSocket Multiplayer Engine
// -----------------------------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const clients = new Map(); // ws -> { clientId, userId, name, roomCode, color }
const rooms = new Map();   // code -> room object
const waitingQueue = [];   // [{ ws, timeControl }]

function safeSend(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastOnlineCount() {
  const msg = { type: 'online_count', count: clients.size };
  for (const ws of clients.keys()) safeSend(ws, msg);
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));
  return code;
}

function getRoomPublicState(room) {
  const status = room.game.getStatus();
  const lastMove = room.game.history.length ? room.game.history[room.game.history.length - 1] : null;
  const elapsed = room.turnStartedAt && room.started && !room.finished
    ? Date.now() - room.turnStartedAt
    : 0;
  let wTime = room.clocks.w;
  let bTime = room.clocks.b;
  if (room.started && !room.finished && room.timeControl > 0) {
    if (room.game.turn === 'w') wTime = Math.max(0, wTime - elapsed);
    else bTime = Math.max(0, bTime - elapsed);
  }
  return {
    code: room.code,
    fen: room.game.toFEN(),
    turn: room.game.turn,
    started: room.started,
    finished: room.finished,
    result: room.result,
    reason: room.reason,
    inCheck: status.inCheck,
    timeControl: room.timeControl,
    clocks: { w: Math.round(wTime), b: Math.round(bTime) },
    players: {
      w: room.players.w ? { name: room.players.w.name, userId: room.players.w.userId, rating: room.players.w.rating, connected: Boolean(room.players.w.ws && room.players.w.ws.readyState === WebSocket.OPEN) } : null,
      b: room.players.b ? { name: room.players.b.name, userId: room.players.b.userId, rating: room.players.b.rating, connected: Boolean(room.players.b.ws && room.players.b.ws.readyState === WebSocket.OPEN) } : null
    },
    lastMove: lastMove ? { from: lastMove.from, to: lastMove.to, san: lastMove.san, castle: lastMove.castle } : null,
    moves: room.game.history.map((h) => h.san),
    captured: room.game.getCaptured(),
    drawOfferBy: room.drawOfferBy,
    rematchBy: Array.from(room.rematchVotes)
  };
}

function broadcastRoom(room, extra = null) {
  const state = getRoomPublicState(room);
  for (const c of ['w', 'b']) {
    const p = room.players[c];
    if (p && p.ws) {
      safeSend(p.ws, { type: 'room_state', yourColor: c, state, ...(extra || {}) });
    }
  }
}

function applyRatingChange(room) {
  if (room.ratedApplied) return;
  const pw = room.players.w;
  const pb = room.players.b;
  if (!pw || !pb) return;
  room.ratedApplied = true;

  const uw = getOrCreateUser(pw.userId, pw.name);
  const ub = getOrCreateUser(pb.userId, pb.name);

  const K = 24;
  const ew = 1 / (1 + Math.pow(10, (ub.rating - uw.rating) / 400));
  const eb = 1 - ew;

  let sw = 0.5, sb = 0.5;
  if (room.result === 'w') {
    sw = 1; sb = 0;
    uw.wins++; uw.coins += 20;
    ub.losses++; ub.coins += 5;
  } else if (room.result === 'b') {
    sw = 0; sb = 1;
    ub.wins++; ub.coins += 20;
    uw.losses++; uw.coins += 5;
  } else {
    uw.draws++; uw.coins += 10;
    ub.draws++; ub.coins += 10;
  }

  uw.rating = Math.max(400, Math.round(uw.rating + K * (sw - ew)));
  ub.rating = Math.max(400, Math.round(ub.rating + K * (sb - eb)));
  pw.rating = uw.rating;
  pb.rating = ub.rating;
  uw.updatedAt = Date.now();
  ub.updatedAt = Date.now();
  scheduleSave();
}

function finishRoom(room, result, reason) {
  if (room.finished) return;
  room.finished = true;
  room.result = result;
  room.reason = reason;
  room.drawOfferBy = null;
  applyRatingChange(room);
  broadcastRoom(room, { type: 'game_over', result, reason });
}

function createRoom({ timeControl = 300, hostClient }) {
  const code = generateRoomCode();
  const user = getOrCreateUser(hostClient.userId, hostClient.name);
  const room = {
    code,
    game: new ChessGame(),
    timeControl: Number(timeControl) || 300, // seconds per side (0 = unlimited)
    clocks: { w: (Number(timeControl) || 300) * 1000, b: (Number(timeControl) || 300) * 1000 },
    turnStartedAt: null,
    started: false,
    finished: false,
    ratedApplied: false,
    result: null,
    reason: null,
    drawOfferBy: null,
    rematchVotes: new Set(),
    createdAt: Date.now(),
    players: {
      w: {
        ws: hostClient.ws,
        userId: hostClient.userId,
        clientId: hostClient.clientId,
        name: user.name,
        rating: user.rating,
        disconnectedAt: null
      },
      b: null
    }
  };
  rooms.set(code, room);
  hostClient.roomCode = code;
  hostClient.color = 'w';
  return room;
}

function leaveQueue(ws) {
  const idx = waitingQueue.findIndex((q) => q.ws === ws);
  if (idx !== -1) waitingQueue.splice(idx, 1);
}

function leaveCurrentRoom(client, silent = false) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  const color = client.color;
  client.roomCode = null;
  client.color = null;
  if (!room) return;

  if (!room.started && !room.finished) {
    // Delete waiting room if host leaves
    if (room.players[color] && room.players[color].clientId === client.clientId) {
      rooms.delete(room.code);
    }
    return;
  }

  if (room.players[color] && room.players[color].clientId === client.clientId) {
    if (!room.finished && !silent) {
      // Explicit leave forfeits active game
      finishRoom(room, color === 'w' ? 'b' : 'w', 'resign');
    } else if (!room.finished) {
      room.players[color].ws = null;
      room.players[color].disconnectedAt = Date.now();
      broadcastRoom(room, { type: 'opponent_status', connected: false });
    }
  }
}

// Clock & stale room sweep every 500ms
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.started && !room.finished && room.timeControl > 0 && room.turnStartedAt) {
      const turn = room.game.turn;
      const remaining = room.clocks[turn] - (now - room.turnStartedAt);
      if (remaining <= 0) {
        room.clocks[turn] = 0;
        finishRoom(room, turn === 'w' ? 'b' : 'w', 'timeout');
      }
    }
    // Check reconnect timeout (45s)
    if (room.started && !room.finished) {
      for (const c of ['w', 'b']) {
        const p = room.players[c];
        if (p && p.disconnectedAt && now - p.disconnectedAt > 45000) {
          finishRoom(room, c === 'w' ? 'b' : 'w', 'disconnect');
        }
      }
    }
    // Clean up old rooms (> 2 hours)
    if (now - room.createdAt > 2 * 60 * 60 * 1000 && (!room.players.w?.ws && !room.players.b?.ws)) {
      rooms.delete(code);
    }
  }
}, 500);

wss.on('connection', (ws) => {
  const client = {
    ws,
    clientId: crypto.randomBytes(8).toString('hex'),
    userId: 'guest_' + Math.random().toString(36).slice(2, 8),
    name: 'Ўйинчи',
    roomCode: null,
    color: null
  };
  clients.set(ws, client);
  broadcastOnlineCount();

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    switch (msg.type) {
      case 'hello': {
        if (msg.userId) client.userId = String(msg.userId).slice(0, 64);
        if (msg.name) client.name = String(msg.name).slice(0, 28);
        const u = getOrCreateUser(client.userId, client.name);
        safeSend(ws, {
          type: 'welcome',
          clientId: client.clientId,
          onlineCount: clients.size,
          user: u
        });
        break;
      }

      case 'create_room': {
        leaveQueue(ws);
        leaveCurrentRoom(client, false);
        const room = createRoom({ timeControl: msg.timeControl || 300, hostClient: client });
        safeSend(ws, {
          type: 'room_created',
          code: room.code,
          yourColor: 'w',
          state: getRoomPublicState(room)
        });
        break;
      }

      case 'join_room': {
        leaveQueue(ws);
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'error', message: 'Хона топилмади! Кодни текширинг.' });
          return;
        }
        // Check if reconnecting player
        for (const c of ['w', 'b']) {
          const p = room.players[c];
          if (p && p.userId === client.userId && (!p.ws || p.ws.readyState !== WebSocket.OPEN)) {
            p.ws = ws;
            p.clientId = client.clientId;
            p.disconnectedAt = null;
            client.roomCode = code;
            client.color = c;
            broadcastRoom(room, { type: 'opponent_status', connected: true });
            return;
          }
        }
        if (room.players.w && room.players.b) {
          safeSend(ws, { type: 'error', message: 'Бу хона аллақачон тўлган.' });
          return;
        }
        leaveCurrentRoom(client, false);
        const user = getOrCreateUser(client.userId, client.name);
        const seat = room.players.w ? 'b' : 'w';
        room.players[seat] = {
          ws,
          userId: client.userId,
          clientId: client.clientId,
          name: user.name,
          rating: user.rating,
          disconnectedAt: null
        };
        client.roomCode = code;
        client.color = seat;
        room.started = true;
        room.turnStartedAt = Date.now();
        broadcastRoom(room, { type: 'match_started' });
        break;
      }

      case 'find_match': {
        leaveCurrentRoom(client, false);
        leaveQueue(ws);
        const tc = Number(msg.timeControl) || 300;
        const matchIdx = waitingQueue.findIndex(
          (q) => q.ws.readyState === WebSocket.OPEN && q.ws !== ws && q.timeControl === tc
        );
        if (matchIdx !== -1) {
          const opp = waitingQueue.splice(matchIdx, 1)[0];
          const oppClient = clients.get(opp.ws);
          if (!oppClient) {
            waitingQueue.push({ ws, timeControl: tc });
            safeSend(ws, { type: 'queue_joined' });
            return;
          }
          // Randomly assign colors
          const hostFirst = Math.random() < 0.5;
          const whiteC = hostFirst ? oppClient : client;
          const blackC = hostFirst ? client : oppClient;
          const room = createRoom({ timeControl: tc, hostClient: whiteC });
          const bu = getOrCreateUser(blackC.userId, blackC.name);
          room.players.b = {
            ws: blackC.ws,
            userId: blackC.userId,
            clientId: blackC.clientId,
            name: bu.name,
            rating: bu.rating,
            disconnectedAt: null
          };
          blackC.roomCode = room.code;
          blackC.color = 'b';
          room.started = true;
          room.turnStartedAt = Date.now();
          broadcastRoom(room, { type: 'match_started' });
        } else {
          waitingQueue.push({ ws, timeControl: tc });
          safeSend(ws, { type: 'queue_joined' });
        }
        break;
      }

      case 'cancel_match': {
        leaveQueue(ws);
        safeSend(ws, { type: 'queue_cancelled' });
        break;
      }

      case 'move': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.started || room.finished) return;
        if (room.game.turn !== client.color) {
          safeSend(ws, { type: 'error', message: 'Ҳозир рақибнинг навбати!' });
          return;
        }
        const now = Date.now();
        if (room.timeControl > 0 && room.turnStartedAt) {
          room.clocks[client.color] = Math.max(0, room.clocks[client.color] - (now - room.turnStartedAt));
          if (room.clocks[client.color] <= 0) {
            finishRoom(room, client.color === 'w' ? 'b' : 'w', 'timeout');
            return;
          }
        }
        const rec = room.game.makeMove(msg.from, msg.to, msg.promotion || null);
        if (!rec) {
          safeSend(ws, { type: 'illegal_move', fen: room.game.toFEN() });
          return;
        }
        room.drawOfferBy = null;
        room.turnStartedAt = now;
        const status = room.game.getStatus();
        if (status.over) {
          finishRoom(room, status.result, status.reason);
        } else {
          broadcastRoom(room, {
            type: 'move_made',
            move: { from: rec.from, to: rec.to, san: rec.san, captured: Boolean(rec.captured), castle: rec.castle, inCheck: rec.inCheck }
          });
        }
        break;
      }

      case 'resign': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.started || room.finished) return;
        finishRoom(room, client.color === 'w' ? 'b' : 'w', 'resign');
        break;
      }

      case 'offer_draw': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.started || room.finished) return;
        room.drawOfferBy = client.color;
        broadcastRoom(room, { type: 'draw_offered', by: client.color });
        break;
      }

      case 'respond_draw': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.started || room.finished) return;
        if (room.drawOfferBy && room.drawOfferBy !== client.color) {
          if (msg.accept) {
            finishRoom(room, 'draw', 'agreement');
          } else {
            room.drawOfferBy = null;
            broadcastRoom(room, { type: 'draw_declined' });
          }
        }
        break;
      }

      case 'request_rematch': {
        const room = rooms.get(client.roomCode);
        if (!room || !room.finished) return;
        room.rematchVotes.add(client.color);
        if (room.rematchVotes.size >= 2) {
          // Swap colors and restart cleanly
          const oldW = room.players.w;
          const oldB = room.players.b;
          room.players.w = oldB;
          room.players.b = oldW;
          if (room.players.w?.ws) {
            const cw = clients.get(room.players.w.ws);
            if (cw) cw.color = 'w';
          }
          if (room.players.b?.ws) {
            const cb = clients.get(room.players.b.ws);
            if (cb) cb.color = 'b';
          }
          room.game = new ChessGame();
          room.clocks = { w: room.timeControl * 1000, b: room.timeControl * 1000 };
          room.turnStartedAt = Date.now();
          room.started = true;
          room.finished = false;
          room.ratedApplied = false;
          room.result = null;
          room.reason = null;
          room.drawOfferBy = null;
          room.rematchVotes.clear();
          broadcastRoom(room, { type: 'match_started', rematch: true });
        } else {
          broadcastRoom(room, { type: 'rematch_requested', by: client.color });
        }
        break;
      }

      case 'reaction': {
        const room = rooms.get(client.roomCode);
        if (!room) return;
        const allowed = ['👏', '🔥', '😮', '😄', '🤝', '⏳'];
        const emoji = String(msg.emoji || '');
        if (!allowed.includes(emoji)) return;
        const oppColor = client.color === 'w' ? 'b' : 'w';
        const opp = room.players[oppColor];
        if (opp && opp.ws) {
          safeSend(opp.ws, { type: 'reaction', emoji, from: client.name });
        }
        break;
      }

      case 'leave_room': {
        leaveQueue(ws);
        leaveCurrentRoom(client, false);
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    leaveQueue(ws);
    leaveCurrentRoom(client, true);
    clients.delete(ws);
    broadcastOnlineCount();
  });
});

// -----------------------------
// Built-in Telegram Bot API
// -----------------------------
async function tgCall(method, body = {}) {
  if (!BOT_TOKEN) return null;
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram ${method} error: ${data.description || 'unknown'}`);
  }
  return data.result;
}

async function handleTelegramUpdate(update) {
  if (!update || !update.message) return;
  const msg = update.message;
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();
  const from = msg.from || {};
  const userName = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Дўст';
  const u = getOrCreateUser(from.id, userName);

  const launchBase = WEBAPP_URL || `http://localhost:${PORT}`;

  if (text.startsWith('/start')) {
    const parts = text.split(/\s+/);
    const param = parts[1] || '';
    let url = launchBase;
    let welcomeText =
      `♟️ <b>Ассалому алайкум, ${escapeHtml(userName)}!</b>\n\n` +
      `Классик ёғоч шахматга хуш келибсиз!\n` +
      `• 🌐 Дўстлар ёки тасодифий рақиб билан <b>онлайн 2 кишилик</b> ўйин\n` +
      `• 🤖 3 даражали ақлли ботга қарши ўйин\n` +
      `• 🏆 Рейтинг, тангалар ва бонуслар\n\n` +
      `Бошлаш учун пастдаги тугмани босинг 👇`;
    let btnText = '♟️ Шахмат ўйнаш';

    if (param.startsWith('room_')) {
      const code = param.replace('room_', '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      url = `${launchBase}?room=${code}`;
      welcomeText =
        `⚔️ <b>Сизни шахмат ўйинига таклиф қилишди!</b>\n\n` +
        `Хона коди: <code>${code}</code>\n` +
        `Қўшилиш учун пастдаги тугмани босинг 👇`;
      btnText = `⚔️ Ўйинга қўшилиш (${code})`;
    }

    const replyMarkup = launchBase.startsWith('https://')
      ? { inline_keyboard: [[{ text: btnText, web_app: { url } }]] }
      : { inline_keyboard: [[{ text: btnText, url }]] };

    await tgCall('sendMessage', {
      chat_id: chatId,
      text: welcomeText,
      parse_mode: 'HTML',
      reply_markup: replyMarkup
    });
  } else if (text.startsWith('/play')) {
    const replyMarkup = launchBase.startsWith('https://')
      ? { inline_keyboard: [[{ text: '♟️ Ўйинни очиш', web_app: { url: launchBase } }]] }
      : { inline_keyboard: [[{ text: '♟️ Ўйинни очиш', url: launchBase }]] };
    await tgCall('sendMessage', {
      chat_id: chatId,
      text: 'Шахмат тахтаси тайёр! 👇',
      reply_markup: replyMarkup
    });
  } else if (text.startsWith('/stats')) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `📊 <b>Сизнинг статистика:</b>\n` +
        `🏅 Рейтинг: <b>${u.rating}</b>\n` +
        `✅ Ғалабалар: <b>${u.wins}</b>\n` +
        `🤝 Дуранглар: <b>${u.draws}</b>\n` +
        `❌ Мағлубиятлар: <b>${u.losses}</b>\n` +
        `🪙 Тангалар: <b>${u.coins}</b>`
    });
  } else if (text.startsWith('/rules')) {
    await tgCall('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `📜 <b>Ўйин қоидалари:</b>\n` +
        `• Классик халқаро шахмат қоидалари (рокировка, йўл-йўлакай олиш, пиёдани айлантириш)\n` +
        `• Онлайн ўйинда хона яратиб, дўстингизга ҳавола юборишингиз мумкин\n` +
        `• Реклама кўриб маслаҳат, ортга қайтариш ва қўшимча танга олиш мумкин!`
    });
  }
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

let pollOffset = 0;
async function startLongPolling() {
  try {
    await tgCall('deleteWebhook', { drop_pending_updates: false });
  } catch (_) {}
  console.log('Telegram Bot: long polling started.');
  while (true) {
    try {
      const updates = await tgCall('getUpdates', { offset: pollOffset, timeout: 25 });
      if (Array.isArray(updates)) {
        for (const u of updates) {
          pollOffset = u.update_id + 1;
          handleTelegramUpdate(u).catch((e) => console.error('Bot handler error:', e.message));
        }
      }
    } catch (err) {
      console.error('Polling error:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function initBot() {
  if (!BOT_TOKEN) {
    console.log('Telegram Bot: BOT_TOKEN not set (running in standalone WebApp mode).');
    return;
  }
  try {
    const me = await tgCall('getMe');
    if (me && me.username && !BOT_USERNAME) {
      BOT_USERNAME = me.username;
    }
    console.log(`Telegram Bot connected as @${BOT_USERNAME}`);

    if (WEBAPP_URL.startsWith('https://')) {
      await tgCall('setChatMenuButton', {
        menu_button: {
          type: 'web_app',
          text: 'Шахмат',
          web_app: { url: WEBAPP_URL }
        }
      }).catch(() => {});
    }

    if (USE_WEBHOOK && WEBAPP_URL.startsWith('https://')) {
      const hookUrl = `${WEBAPP_URL}/telegram/webhook/${WEBHOOK_SECRET}`;
      await tgCall('setWebhook', { url: hookUrl });
      console.log('Telegram Bot: webhook configured.');
    } else {
      startLongPolling();
    }
  } catch (err) {
    console.error('Telegram Bot init failed:', err.message);
  }
}

server.listen(PORT, () => {
  console.log(`Wooden Chess Telegram Mini App running on http://localhost:${PORT}`);
  initBot();
});
