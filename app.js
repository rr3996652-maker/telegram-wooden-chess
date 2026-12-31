/**
 * Шоҳмат — Telegram Mini App Frontend Controller
 * Supports: Online 2P (WebSocket), Smart AI Bot (3 levels), Local 2P,
 * Drag-and-drop + Tap-to-move, Clocks, Emoji Reactions, Leaderboard,
 * and Monetag Ads (In-App Interstitial + Rewarded Interstitial).
 */
(function () {
  'use strict';

  const { ChessGame, findBestMove, idxToAlg, algToIdx, FILES } = window.ChessEngine;
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

  // -----------------------------
  // User Identity & App State
  // -----------------------------
  function initUser() {
    let userId = null;
    let name = null;

    if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
      const u = tg.initDataUnsafe.user;
      userId = 'tg_' + u.id;
      name = [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || 'Ўйинчи';
    } else {
      try {
        userId = localStorage.getItem('chess_guest_id');
        if (!userId) {
          userId = 'guest_' + Math.random().toString(36).slice(2, 10);
          localStorage.setItem('chess_guest_id', userId);
        }
        name = localStorage.getItem('chess_guest_name') || 'Ўйинчи ' + userId.slice(-3).toUpperCase();
      } catch (_) {
        userId = 'guest_' + Math.random().toString(36).slice(2, 8);
        name = 'Ўйинчи';
      }
    }
    return { userId, name };
  }

  const identity = initUser();

  const state = {
    config: { botUsername: '', webAppUrl: '', monetag: {} },
    profile: { id: identity.userId, name: identity.name, rating: 1200, wins: 0, losses: 0, draws: 0, coins: 50 },
    onlinePlayers: 1,
    ws: null,
    wsReady: false,

    // Mode: 'lobby' | 'online' | 'bot' | 'local'
    mode: 'lobby',
    game: new ChessGame(),
    myColor: 'w',
    flipped: false,
    botLevel: 2,
    timeControl: 300, // seconds (0 = unlimited)
    clocks: { w: 300000, b: 300000 },
    lastTickAt: null,
    clockInterval: null,
    botTimer: null,
    gameOver: false,

    // Selection & drag
    selectedSq: null, // { r, c }
    legalTargets: [],
    lastMove: null,
    hintMove: null,
    pendingPromo: null,
    drag: null,

    // Online room state
    roomCode: null,
    roomPlayers: { w: null, b: null },
    roomWaiting: false,
    rematchRequested: false,
    gamesCompletedSinceAd: 0
  };

  // -----------------------------
  // Helpers
  // -----------------------------
  const $ = (id) => document.getElementById(id);

  function haptic(type = 'light') {
    try {
      if (tg && tg.HapticFeedback) {
        if (type === 'success' || type === 'error' || type === 'warning') {
          tg.HapticFeedback.notificationOccurred(type);
        } else {
          tg.HapticFeedback.impactOccurred(type);
        }
      }
    } catch (_) {}
  }

  let toastTimer = null;
  function showToast(msg, duration = 2600) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
  }

  function showModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function hideModal(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function switchScreen(name) {
    $('screen-lobby').classList.toggle('active', name === 'lobby');
    $('screen-game').classList.toggle('active', name === 'game');
    if (name === 'lobby') {
      state.mode = 'lobby';
      stopClockLoop();
      clearTimeout(state.botTimer);
    }
  }

  function formatClock(ms) {
    if (state.timeControl === 0) return '∞';
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getInviteUrl(code) {
    if (state.config.botUsername) {
      return `https://t.me/${state.config.botUsername}?startapp=room_${code}`;
    }
    const base = state.config.webAppUrl || window.location.origin;
    return `${base}?room=${code}`;
  }

  function updateProfileUI() {
    const p = state.profile;
    $('lobby-name').textContent = p.name;
    $('lobby-avatar').textContent = (p.name || 'Ў').trim().charAt(0).toUpperCase();
    $('lobby-rating').textContent = p.rating;
    $('lobby-coins').textContent = p.coins;
    $('lobby-online').textContent = state.onlinePlayers;
  }

  function syncSoundIcons() {
    const icon = window.SoundFX.isEnabled() ? '🔊' : '🔇';
    document.querySelectorAll('.sound-icon').forEach((el) => { el.textContent = icon; });
  }

  function renderMiniPreview() {
    const brandIcon = $('brand-king-icon');
    if (brandIcon) brandIcon.innerHTML = window.WoodenPieces.getSVG('wk');

    const mini = $('mini-preview-board');
    if (!mini) return;
    const g = new ChessGame();
    // Play a classy Italian Opening preview snapshot
    g.makeMove('e2', 'e4');
    g.makeMove('e7', 'e5');
    g.makeMove('g1', 'f3');
    g.makeMove('b8', 'c6');
    g.makeMove('f1', 'c4');
    mini.innerHTML = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = document.createElement('div');
        sq.className = `mini-sq ${(r + c) % 2 === 0 ? 'sq-light' : 'sq-dark'}`;
        const pc = g.board[r][c];
        if (pc) sq.innerHTML = window.WoodenPieces.getSVG(pc);
        mini.appendChild(sq);
      }
    }
  }

  // -----------------------------
  // Server Config & Profile
  // -----------------------------
  async function loadConfigAndProfile() {
    try {
      const cfgRes = await fetch('/api/config');
      if (cfgRes.ok) {
        state.config = await cfgRes.json();
        state.onlinePlayers = state.config.onlinePlayers || 1;
      }
    } catch (_) {}

    try {
      const prRes = await fetch(`/api/profile/${encodeURIComponent(identity.userId)}?name=${encodeURIComponent(identity.name)}`);
      if (prRes.ok) {
        state.profile = await prRes.json();
      }
    } catch (_) {}

    updateProfileUI();

    // Initialize Monetag SDK
    const live = await window.MonetagAds.init(state.config.monetag || {}, identity.userId);
    const statusLine = $('monetag-status-line');
    const statusText = $('monetag-status-text');
    if (live) {
      statusLine.classList.add('live');
      statusText.textContent = `Monetag уланган (Zone: ${state.config.monetag.zoneId})`;
    } else if (state.config.monetag && state.config.monetag.zoneId) {
      statusText.textContent = `Monetag SDK тайёр (Zone: ${state.config.monetag.zoneId})`;
    } else {
      statusText.textContent = 'Monetag тест режими • .env га Zone ID қўшинг';
    }
  }

  async function grantCoinReward(amount, reason = 'ad_reward') {
    state.profile.coins += amount;
    updateProfileUI();
    window.SoundFX.coin();
    try {
      const res = await fetch(`/api/profile/${encodeURIComponent(identity.userId)}/reward`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, reason, name: identity.name })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          state.profile = data.user;
          updateProfileUI();
        }
      }
    } catch (_) {}
  }

  // -----------------------------
  // WebSocket Multiplayer Client
  // -----------------------------
  function connectWS() {
    if (state.ws && (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    state.ws = ws;

    ws.onopen = () => {
      state.wsReady = true;
      wsSend({ type: 'hello', userId: identity.userId, name: identity.name });
      checkDeepLinkRoom();
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      handleWSMessage(msg);
    };

    ws.onclose = () => {
      state.wsReady = false;
      setTimeout(connectWS, 2500);
    };

    ws.onerror = () => {
      state.wsReady = false;
    };
  }

  function wsSend(payload) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  function handleWSMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        if (msg.onlineCount) {
          state.onlinePlayers = msg.onlineCount;
          updateProfileUI();
        }
        if (msg.user) {
          state.profile = msg.user;
          updateProfileUI();
        }
        break;

      case 'online_count':
        state.onlinePlayers = msg.count;
        $('lobby-online').textContent = msg.count;
        break;

      case 'queue_joined':
        $('waiting-title').textContent = 'Рақиб қидирилмоқда...';
        $('waiting-desc').textContent = 'Бошқа ўйинчи уланиши билан ўйин автоматик бошланади.';
        $('waiting-code-box').classList.add('hidden');
        $('btn-share-tg').classList.add('hidden');
        $('btn-copy-code').classList.add('hidden');
        showModal('modal-waiting');
        break;

      case 'queue_cancelled':
        hideModal('modal-waiting');
        break;

      case 'room_created':
        state.roomCode = msg.code;
        state.roomWaiting = true;
        $('waiting-title').textContent = 'Дўстингиз кутилмоқда';
        $('waiting-desc').textContent = 'Ушбу кодни ёки Telegram ҳаволани дўстингизга юборинг:';
        $('waiting-code-box').textContent = msg.code;
        $('waiting-code-box').classList.remove('hidden');
        $('btn-share-tg').classList.remove('hidden');
        $('btn-copy-code').classList.remove('hidden');
        showModal('modal-waiting');
        break;

      case 'match_started':
        hideModal('modal-waiting');
        hideModal('modal-online');
        hideModal('modal-gameover');
        state.mode = 'online';
        state.roomWaiting = false;
        state.rematchRequested = false;
        state.gameOver = false;
        state.hintMove = null;
        state.selectedSq = null;
        state.legalTargets = [];
        applyRoomState(msg);
        switchScreen('game');
        window.SoundFX.start();
        haptic('success');
        showToast(msg.rematch ? 'Реванш бошланди!' : 'Рақиб топилди! Омад!');
        break;

      case 'move_made':
        applyRoomState(msg);
        if (msg.move) {
          if (msg.move.inCheck) window.SoundFX.check();
          else if (msg.move.castle) window.SoundFX.castle();
          else if (msg.move.captured) window.SoundFX.capture();
          else window.SoundFX.move();
          haptic(msg.move.inCheck ? 'warning' : 'light');
        }
        break;

      case 'room_state':
        applyRoomState(msg);
        break;

      case 'illegal_move':
        state.game.loadFEN(msg.fen);
        window.SoundFX.illegal();
        renderBoard();
        break;

      case 'draw_offered':
        if (msg.by !== state.myColor) {
          showModal('modal-draw-offer');
          haptic('warning');
        } else {
          showToast('Дуранг таклифи юборилди');
        }
        break;

      case 'draw_declined':
        showToast('Дуранг таклифи рад этилди');
        break;

      case 'rematch_requested':
        if (msg.by !== state.myColor) {
          showToast('Рақиб реванш сўрамоқда!');
        } else {
          showToast('Реванш сўрови юборилди...');
        }
        break;

      case 'opponent_status':
        showToast(msg.connected ? 'Рақиб қайта уланди ✓' : 'Рақиб вақтинча узилди...');
        break;

      case 'reaction':
        showFloatingReaction(msg.emoji);
        break;

      case 'game_over':
        applyRoomState(msg);
        handleGameOver(msg.result, msg.reason);
        break;

      case 'error':
        showToast(msg.message || 'Хатолик юз берди');
        haptic('error');
        break;
    }
  }

  function applyRoomState(msg) {
    if (!msg.state) return;
    const s = msg.state;
    state.roomCode = s.code;
    state.myColor = msg.yourColor || state.myColor;
    state.flipped = state.myColor === 'b';
    state.timeControl = s.timeControl;
    state.clocks = { w: s.clocks.w, b: s.clocks.b };
    state.lastTickAt = Date.now();
    state.roomPlayers = s.players;
    state.lastMove = s.lastMove ? {
      from: algToIdx(s.lastMove.from),
      to: algToIdx(s.lastMove.to),
      san: s.lastMove.san
    } : null;

    // Load FEN and preserve SAN history ticker
    state.game.loadFEN(s.fen);
    state.game.history = (s.moves || []).map((san) => ({ san }));

    if (s.started && !s.finished) {
      startClockLoop();
    } else {
      stopClockLoop();
    }
    updateGameChrome();
    renderBoard();
  }

  // -----------------------------
  // Deep Link Auto Join (?room=XXXX or TG start_param)
  // -----------------------------
  let deepLinkHandled = false;
  function checkDeepLinkRoom() {
    if (deepLinkHandled) return;
    let code = null;
    if (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) {
      const sp = tg.initDataUnsafe.start_param;
      if (sp.startsWith('room_')) code = sp.slice(5);
    }
    if (!code) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('room')) code = params.get('room');
    }
    if (code) {
      deepLinkHandled = true;
      const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (clean.length >= 4) {
        showToast(`Хонага уланмоқда: ${clean}...`);
        wsSend({ type: 'join_room', code: clean });
      }
    }
  }

  // -----------------------------
  // Starting Local & Bot Games
  // -----------------------------
  function startBotGame(level, colorChoice, timeSec) {
    state.mode = 'bot';
    state.botLevel = Number(level) || 2;
    state.myColor = colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice;
    state.flipped = state.myColor === 'b';
    state.timeControl = Number(timeSec);
    state.clocks = { w: state.timeControl * 1000, b: state.timeControl * 1000 };
    state.lastTickAt = Date.now();
    state.game = new ChessGame();
    state.selectedSq = null;
    state.legalTargets = [];
    state.lastMove = null;
    state.hintMove = null;
    state.gameOver = false;
    clearTimeout(state.botTimer);

    hideModal('modal-bot');
    hideModal('modal-gameover');
    switchScreen('game');
    startClockLoop();
    updateGameChrome();
    renderBoard();
    window.SoundFX.start();

    if (state.myColor === 'b') {
      scheduleBotMove();
    }
  }

  function startLocalGame() {
    state.mode = 'local';
    state.myColor = 'w';
    state.flipped = false;
    state.timeControl = 600;
    state.clocks = { w: 600000, b: 600000 };
    state.lastTickAt = Date.now();
    state.game = new ChessGame();
    state.selectedSq = null;
    state.legalTargets = [];
    state.lastMove = null;
    state.hintMove = null;
    state.gameOver = false;
    clearTimeout(state.botTimer);

    hideModal('modal-gameover');
    switchScreen('game');
    startClockLoop();
    updateGameChrome();
    renderBoard();
    window.SoundFX.start();
  }

  function scheduleBotMove() {
    if (state.mode !== 'bot' || state.gameOver) return;
    if (state.game.turn === state.myColor) return;
    updateGameChrome();
    state.botTimer = setTimeout(() => {
      if (state.mode !== 'bot' || state.gameOver) return;
      const best = findBestMove(state.game, state.botLevel);
      if (!best) return;
      executeLocalMove(best.fromR, best.fromC, best.toR, best.toC, best.promotion || null);
    }, state.botLevel === 3 ? 320 : 480);
  }

  // -----------------------------
  // Clocks
  // -----------------------------
  function startClockLoop() {
    stopClockLoop();
    state.lastTickAt = Date.now();
    state.clockInterval = setInterval(() => {
      if (state.gameOver || state.timeControl === 0) return;
      const now = Date.now();
      const dt = now - (state.lastTickAt || now);
      state.lastTickAt = now;
      const t = state.game.turn;
      state.clocks[t] = Math.max(0, state.clocks[t] - dt);
      updateClocksUI();

      if (state.mode !== 'online' && state.clocks[t] <= 0) {
        handleGameOver(t === 'w' ? 'b' : 'w', 'timeout');
      }
    }, 200);
  }

  function stopClockLoop() {
    if (state.clockInterval) {
      clearInterval(state.clockInterval);
      state.clockInterval = null;
    }
  }

  function updateClocksUI() {
    const topColor = state.flipped ? 'w' : 'b';
    const bottomColor = state.flipped ? 'b' : 'w';
    const topEl = $('top-clock');
    const botEl = $('bottom-clock');

    topEl.textContent = formatClock(state.clocks[topColor]);
    botEl.textContent = formatClock(state.clocks[bottomColor]);

    topEl.classList.toggle('low-time', state.timeControl > 0 && state.clocks[topColor] > 0 && state.clocks[topColor] < 20000);
    botEl.classList.toggle('low-time', state.timeControl > 0 && state.clocks[bottomColor] > 0 && state.clocks[bottomColor] < 20000);
  }

  // -----------------------------
  // Board Rendering & Controls
  // -----------------------------
  function renderCoords() {
    const files = state.flipped ? [...FILES].reverse() : FILES;
    const ranks = state.flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
    const fHtml = files.map((f) => `<span>${f}</span>`).join('');
    const rHtml = ranks.map((r) => `<span>${r}</span>`).join('');
    $('coords-top').innerHTML = fHtml;
    $('coords-bottom').innerHTML = fHtml;
    $('coords-left').innerHTML = rHtml;
    $('coords-right').innerHTML = rHtml;
  }

  function renderBoard() {
    renderCoords();
    const boardEl = $('chess-board');
    // Preserve SVG hint layer
    const arrowLayer = $('hint-arrow-layer');
    boardEl.innerHTML = '';
    boardEl.appendChild(arrowLayer);

    const statusCheck = state.game.isInCheck(state.game.turn);
    const kingPos = statusCheck ? state.game.findKing(state.game.turn) : null;

    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = state.flipped ? 7 - vr : vr;
        const c = state.flipped ? 7 - vc : vc;

        const sq = document.createElement('div');
        sq.className = `square ${(r + c) % 2 === 0 ? 'sq-light' : 'sq-dark'}`;
        sq.dataset.r = r;
        sq.dataset.c = c;
        sq.setAttribute('role', 'gridcell');
        sq.setAttribute('aria-label', idxToAlg(r, c));

        if (state.lastMove &&
            ((state.lastMove.from.r === r && state.lastMove.from.c === c) ||
             (state.lastMove.to.r === r && state.lastMove.to.c === c))) {
          sq.classList.add('last-move');
        }
        if (state.selectedSq && state.selectedSq.r === r && state.selectedSq.c === c) {
          sq.classList.add('selected');
        }
        if (kingPos && kingPos.r === r && kingPos.c === c) {
          sq.classList.add('in-check');
        }

        const piece = state.game.board[r][c];
        if (piece) {
          sq.innerHTML = window.WoodenPieces.getSVG(piece);
        }

        const isLegal = state.legalTargets.some((m) => m.toR === r && m.toC === c);
        if (isLegal) {
          const indicator = document.createElement('span');
          indicator.className = piece ? 'legal-ring' : 'legal-dot';
          sq.appendChild(indicator);
        }

        boardEl.appendChild(sq);
      }
    }

    renderHintArrow();
  }

  function renderHintArrow() {
    const svg = $('hint-arrow-layer');
    if (!state.hintMove) {
      svg.innerHTML = '';
      return;
    }
    const { fromR, fromC, toR, toC } = state.hintMove;
    const toCenter = (r, c) => {
      const vr = state.flipped ? 7 - r : r;
      const vc = state.flipped ? 7 - c : c;
      return { x: vc * 100 + 50, y: vr * 100 + 50 };
    };
    const p1 = toCenter(fromR, fromC);
    const p2 = toCenter(toR, toC);
    svg.innerHTML = `
      <defs>
        <marker id="hint-head" markerWidth="6" markerHeight="6" refX="3.5" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="#5ce187" />
        </marker>
      </defs>
      <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"
            stroke="#5ce187" stroke-width="18" stroke-linecap="round"
            opacity="0.85" marker-end="url(#hint-head)" />
      <circle cx="${p1.x}" cy="${p1.y}" r="22" fill="none" stroke="#5ce187" stroke-width="10" opacity="0.7" />
    `;
  }

  function updateGameChrome() {
    const topColor = state.flipped ? 'w' : 'b';
    const bottomColor = state.flipped ? 'b' : 'w';
    const botNames = { 1: 'Бот (Осон)', 2: 'Бот (Ўрта)', 3: 'Бот (Қийин)' };

    const getPlayerInfo = (color) => {
      if (state.mode === 'online') {
        const p = state.roomPlayers[color];
        return p
          ? { name: p.name, rating: `🏅 ${p.rating}`, av: p.name.charAt(0).toUpperCase() }
          : { name: 'Кутилмоқда...', rating: '', av: '?' };
      }
      if (state.mode === 'bot') {
        if (color === state.myColor) {
          return { name: state.profile.name, rating: `🏅 ${state.profile.rating}`, av: state.profile.name.charAt(0).toUpperCase() };
        }
        return { name: botNames[state.botLevel] || 'Бот', rating: 'AI', av: '🤖' };
      }
      return color === 'w'
        ? { name: 'Оқ ўйинчи', rating: '', av: '♔' }
        : { name: 'Қора ўйинчи', rating: '', av: '♚' };
    };

    const topP = getPlayerInfo(topColor);
    const botP = getPlayerInfo(bottomColor);
    $('top-name').textContent = topP.name;
    $('top-rating').textContent = topP.rating;
    $('top-avatar').textContent = topP.av;
    $('bottom-name').textContent = botP.name;
    $('bottom-rating').textContent = botP.rating;
    $('bottom-avatar').textContent = botP.av;

    const turn = state.game.turn;
    $('player-bar-top').classList.toggle('active-turn', !state.gameOver && turn === topColor);
    $('player-bar-bottom').classList.toggle('active-turn', !state.gameOver && turn === bottomColor);

    // Mode pill & controls visibility
    const pillText = state.mode === 'online'
      ? `🌐 Онлайн • ${state.roomCode || ''}`
      : state.mode === 'bot'
        ? `🤖 ${botNames[state.botLevel]}`
        : '👥 Бир телефонда';
    $('game-mode-pill').textContent = pillText;

    const roomChip = $('room-code-chip');
    if (state.mode === 'online' && state.roomCode) {
      roomChip.textContent = `Код: ${state.roomCode}`;
      roomChip.classList.remove('hidden');
    } else {
      roomChip.classList.add('hidden');
    }

    $('reactions-bar').classList.toggle('hidden', state.mode !== 'online');
    $('btn-undo').disabled = state.mode === 'online' || state.game.history.length === 0 || state.gameOver;
    $('btn-extra-time').disabled = state.mode === 'online' || state.timeControl === 0 || state.gameOver;
    $('btn-hint').disabled = state.gameOver || (state.mode === 'online' && state.game.turn !== state.myColor);
    $('btn-draw').disabled = state.gameOver;
    $('btn-resign').disabled = state.gameOver;

    // Status line
    const inCheck = state.game.isInCheck(turn);
    const strip = $('status-strip');
    strip.classList.toggle('in-check', inCheck);
    $('turn-dot').className = `turn-dot ${turn === 'b' ? 'turn-b' : ''}`;

    let statusText = turn === 'w' ? 'Оқлар юради' : 'Қоралар юради';
    if (state.mode === 'online' && !state.gameOver) {
      statusText = turn === state.myColor ? 'Сизнинг навбатингиз' : 'Рақиб ўйламоқда...';
    } else if (state.mode === 'bot' && !state.gameOver) {
      statusText = turn === state.myColor ? 'Сизнинг навбатингиз' : 'Бот ўйламоқда...';
    }
    if (inCheck && !state.gameOver) {
      statusText = '⚠️ ШОҲ! ' + statusText;
    }
    $('status-text').textContent = statusText;

    // Captured pieces
    const cap = state.game.getCaptured();
    const renderCap = (color, containerId) => {
      const pieces = color === 'w' ? cap.byWhite : cap.byBlack;
      const adv = color === 'w' ? cap.advantage : -cap.advantage;
      const html = pieces.map((pc) => window.WoodenPieces.getSVG(pc)).join('') +
        (adv > 0 ? `<span class="mat-adv">+${adv}</span>` : '');
      $(containerId).innerHTML = html;
    };
    renderCap(topColor, 'top-captured');
    renderCap(bottomColor, 'bottom-captured');

    // Move history ticker
    const ticker = $('moves-ticker');
    const hist = state.game.history;
    if (!hist.length) {
      ticker.innerHTML = '<span class="moves-empty">Юришлар бу ерда кўринади...</span>';
    } else {
      let html = '';
      for (let i = 0; i < hist.length; i += 2) {
        const wSan = hist[i] ? hist[i].san : '';
        const bSan = hist[i + 1] ? hist[i + 1].san : '';
        html += `<span class="move-pair"><span class="move-num">${Math.floor(i / 2) + 1}.</span><span class="move-san ${i === hist.length - 1 ? 'last-san' : ''}">${wSan}</span>${bSan ? `<span class="move-san ${i + 1 === hist.length - 1 ? 'last-san' : ''}">${bSan}</span>` : ''}</span>`;
      }
      ticker.innerHTML = html;
      ticker.scrollLeft = ticker.scrollWidth;
    }

    updateClocksUI();
  }

  // -----------------------------
  // Move Execution & Interaction
  // -----------------------------
  function canInteract() {
    if (state.gameOver) return false;
    if (state.mode === 'online' || state.mode === 'bot') {
      return state.game.turn === state.myColor;
    }
    return state.mode === 'local';
  }

  function tryMove(fromR, fromC, toR, toC) {
    const move = state.legalTargets.find((m) => m.fromR === fromR && m.fromC === fromC && m.toR === toR && m.toC === toC);
    if (!move) return false;

    if (move.promotion) {
      openPromotionModal(fromR, fromC, toR, toC, move.piece[0]);
      return true;
    }

    if (state.mode === 'online') {
      state.selectedSq = null;
      state.legalTargets = [];
      state.hintMove = null;
      wsSend({
        type: 'move',
        from: idxToAlg(fromR, fromC),
        to: idxToAlg(toR, toC)
      });
      renderBoard();
    } else {
      executeLocalMove(fromR, fromC, toR, toC, null);
    }
    return true;
  }

  function executeLocalMove(fromR, fromC, toR, toC, promotion) {
    const rec = state.game.makeMove({ r: fromR, c: fromC }, { r: toR, c: toC }, promotion);
    if (!rec) return;

    state.selectedSq = null;
    state.legalTargets = [];
    state.hintMove = null;
    state.lastMove = { from: { r: fromR, c: fromC }, to: { r: toR, c: toC }, san: rec.san };

    if (rec.inCheck) window.SoundFX.check();
    else if (rec.castle) window.SoundFX.castle();
    else if (rec.captured) window.SoundFX.capture();
    else window.SoundFX.move();
    haptic(rec.inCheck ? 'warning' : 'light');

    updateGameChrome();
    renderBoard();

    const status = state.game.getStatus();
    if (status.over) {
      handleGameOver(status.result, status.reason);
      return;
    }
    if (state.mode === 'bot' && state.game.turn !== state.myColor) {
      scheduleBotMove();
    }
  }

  function openPromotionModal(fromR, fromC, toR, toC, color) {
    state.pendingPromo = { fromR, fromC, toR, toC };
    const box = $('promo-choices');
    box.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.innerHTML = window.WoodenPieces.getSVG(color + t);
      btn.addEventListener('click', () => {
        hideModal('modal-promotion');
        const p = state.pendingPromo;
        state.pendingPromo = null;
        if (!p) return;
        if (state.mode === 'online') {
          state.selectedSq = null;
          state.legalTargets = [];
          wsSend({ type: 'move', from: idxToAlg(p.fromR, p.fromC), to: idxToAlg(p.toR, p.toC), promotion: t });
          renderBoard();
        } else {
          executeLocalMove(p.fromR, p.fromC, p.toR, p.toC, t);
        }
      });
      box.appendChild(btn);
    });
    showModal('modal-promotion');
  }

  function getSquareFromPoint(clientX, clientY) {
    const rect = $('chess-board').getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    const vc = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const vr = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (vr < 0 || vr > 7 || vc < 0 || vc > 7) return null;
    return {
      r: state.flipped ? 7 - vr : vr,
      c: state.flipped ? 7 - vc : vc,
      sqSize: rect.width / 8
    };
  }

  function bindBoardPointerEvents() {
    const board = $('chess-board');

    board.addEventListener('pointerdown', (e) => {
      window.SoundFX.unlock();
      if (!canInteract()) return;
      const hit = getSquareFromPoint(e.clientX, e.clientY);
      if (!hit) return;
      const { r, c, sqSize } = hit;

      // If tapping a valid legal destination for already selected piece
      if (state.selectedSq && tryMove(state.selectedSq.r, state.selectedSq.c, r, c)) {
        return;
      }

      const piece = state.game.board[r][c];
      if (piece && piece[0] === state.game.turn) {
        state.selectedSq = { r, c };
        state.legalTargets = state.game.getLegalMovesFrom(r, c);
        renderBoard();
        haptic('light');

        // Start ghost drag element
        const ghost = document.createElement('div');
        ghost.className = 'piece-ghost-drag';
        ghost.style.width = `${sqSize * 1.1}px`;
        ghost.style.height = `${sqSize * 1.1}px`;
        ghost.style.left = `${e.clientX}px`;
        ghost.style.top = `${e.clientY}px`;
        ghost.innerHTML = window.WoodenPieces.getSVG(piece);
        document.body.appendChild(ghost);
        state.drag = { fromR: r, fromC: c, startX: e.clientX, startY: e.clientY, ghost, moved: false };
      } else {
        state.selectedSq = null;
        state.legalTargets = [];
        renderBoard();
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!state.drag) return;
      const dist = Math.hypot(e.clientX - state.drag.startX, e.clientY - state.drag.startY);
      if (dist > 6) state.drag.moved = true;
      state.drag.ghost.style.left = `${e.clientX}px`;
      state.drag.ghost.style.top = `${e.clientY}px`;
    });

    window.addEventListener('pointerup', (e) => {
      if (!state.drag) return;
      const d = state.drag;
      state.drag = null;
      if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);

      if (d.moved) {
        const hit = getSquareFromPoint(e.clientX, e.clientY);
        if (hit && (hit.r !== d.fromR || hit.c !== d.fromC)) {
          tryMove(d.fromR, d.fromC, hit.r, hit.c);
        }
      }
    });
  }

  // -----------------------------
  // Game Over & Monetag Ad Flow
  // -----------------------------
  function handleGameOver(result, reason) {
    if (state.gameOver) return;
    state.gameOver = true;
    state.gamesCompletedSinceAd += 1;
    stopClockLoop();
    clearTimeout(state.botTimer);
    updateGameChrome();

    const reasonMap = {
      checkmate: 'Шоҳ ва мот!',
      stalemate: 'Пат — дуранг!',
      timeout: 'Вақт тугади!',
      resign: 'Ўйинчи таслим бўлди.',
      agreement: 'Келишув асосида дуранг.',
      insufficient: 'Мот қўйиш учун фигура етмайди.',
      repetition: 'Позиция 3 марта такрорланди.',
      fifty_move: '50 юриш қоидаси — дуранг.',
      disconnect: 'Рақиб ўйиндан чиқиб кетди.'
    };

    const isDraw = result === 'draw';
    const didWin = !isDraw && (state.mode === 'local' ? false : result === state.myColor);

    if (isDraw) {
      $('gameover-icon').textContent = '🤝';
      $('gameover-title').textContent = 'Дуранг!';
      window.SoundFX.start();
    } else if (state.mode === 'local') {
      $('gameover-icon').textContent = '🏆';
      $('gameover-title').textContent = result === 'w' ? 'Оқлар ғолиб!' : 'Қоралар ғолиб!';
      window.SoundFX.win();
    } else if (didWin) {
      $('gameover-icon').textContent = '🏆';
      $('gameover-title').textContent = 'Ғалаба!';
      window.SoundFX.win();
      haptic('success');
      if (state.mode === 'bot') grantCoinReward(15, 'bot_win');
    } else {
      $('gameover-icon').textContent = '😔';
      $('gameover-title').textContent = 'Мағлубият';
      window.SoundFX.lose();
      haptic('error');
    }

    $('gameover-reason').textContent = reasonMap[reason] || 'Ўйин тугади';
    const rewardsBox = $('gameover-rewards');
    if (state.mode === 'bot' && didWin) {
      rewardsBox.innerHTML = '<span class="reward-chip">🪙 +15 танга</span>';
    } else if (state.mode === 'online') {
      rewardsBox.innerHTML = isDraw
        ? '<span class="reward-chip">🪙 +10 танга</span>'
        : didWin
          ? '<span class="reward-chip">🪙 +20 танга</span><span class="reward-chip">🏅 Рейтинг +</span>'
          : '<span class="reward-chip">🪙 +5 танга</span>';
    } else {
      rewardsBox.innerHTML = '';
    }

    $('btn-rematch').textContent = state.mode === 'online' ? '🔄 Реванш сўраш' : '🔄 Яна ўйнаш';
    showModal('modal-gameover');
  }

  function showFloatingReaction(emoji) {
    const el = $('floating-reaction');
    el.textContent = emoji;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    setTimeout(() => el.classList.add('hidden'), 1550);
  }

  // -----------------------------
  // Leaderboard
  // -----------------------------
  async function openLeaderboard() {
    showModal('modal-leaderboard');
    const listEl = $('leaderboard-list');
    listEl.innerHTML = '<div class="lb-empty">Юкланмоқда...</div>';
    try {
      const res = await fetch('/api/leaderboard');
      const data = await res.json();
      const rows = data.leaderboard || [];
      if (!rows.length) {
        listEl.innerHTML = '<div class="lb-empty">Ҳали рейтинг ўйинлари йўқ. Биринчи бўлинг!</div>';
        return;
      }
      const medals = ['🥇', '🥈', '🥉'];
      listEl.innerHTML = rows.map((u, idx) => `
        <div class="lb-row">
          <span class="lb-rank">${medals[idx] || idx + 1}</span>
          <span class="lb-name">${escapeHTML(u.name)}</span>
          <span class="lb-meta">🏅 ${u.rating} (${u.wins} ғ.)</span>
        </div>
      `).join('');
    } catch (_) {
      listEl.innerHTML = '<div class="lb-empty">Юклаб бўлмади</div>';
    }
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // -----------------------------
  // Bind UI Events
  // -----------------------------
  function setupSegmented(groupId) {
    const group = $(groupId);
    if (!group) return;
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      group.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      window.SoundFX.click();
    });
  }

  function getSegValue(groupId) {
    const active = document.querySelector(`#${groupId} .seg-btn.active`);
    return active ? active.dataset.val : null;
  }

  function bindUI() {
    setupSegmented('online-time-group');
    setupSegmented('bot-level-group');
    setupSegmented('bot-color-group');
    setupSegmented('bot-time-group');

    // Close buttons
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => hideModal(btn.dataset.close));
    });

    // Sound toggle
    const toggleSound = () => {
      window.SoundFX.setEnabled(!window.SoundFX.isEnabled());
      syncSoundIcons();
      window.SoundFX.click();
    };
    $('btn-sound-lobby').addEventListener('click', toggleSound);
    $('btn-sound-game').addEventListener('click', toggleSound);

    // Lobby buttons (Monetag interstitial ad on all 3 modes: Online, Bot, One Phone)
    let modeAdBusy = false;
    const openModeWithAd = async (requestVar, nextAction) => {
      if (modeAdBusy) return;
      modeAdBusy = true;
      window.SoundFX.click();
      try {
        await window.MonetagAds.showInterstitial(requestVar, true);
      } finally {
        modeAdBusy = false;
      }
      nextAction();
    };
    $('btn-open-online').addEventListener('click', () => {
      openModeWithAd('mode_online', () => showModal('modal-online'));
    });
    $('btn-open-bot').addEventListener('click', () => {
      openModeWithAd('mode_bot', () => showModal('modal-bot'));
    });
    $('btn-start-local').addEventListener('click', () => {
      openModeWithAd('mode_local', () => startLocalGame());
    });
    $('btn-open-leaderboard').addEventListener('click', openLeaderboard);

    // Rewarded coin ads from lobby / profile / inline banner
    const handleCoinAd = async (amount, varName) => {
      window.SoundFX.click();
      const res = await window.MonetagAds.showRewarded(varName);
      if (res && res.rewarded) {
        await grantCoinReward(amount, 'ad_' + varName);
        showToast(`🎉 +${amount} танга қўшилди!`);
        haptic('success');
      } else {
        showToast('Реклама ҳозирча мавжуд эмас, бироздан сўнг уриниб кўринг');
      }
    };
    $('btn-watch-bonus-ad').addEventListener('click', () => handleCoinAd(50, 'lobby_bonus'));
    $('btn-coin-badge').addEventListener('click', () => handleCoinAd(50, 'coin_pill'));
    $('btn-inline-ad').addEventListener('click', () => handleCoinAd(25, 'ingame_banner'));

    // Bot start
    $('btn-start-bot').addEventListener('click', () => {
      startBotGame(getSegValue('bot-level-group'), getSegValue('bot-color-group'), getSegValue('bot-time-group'));
    });

    // Online actions
    $('btn-find-match').addEventListener('click', () => {
      const tc = Number(getSegValue('online-time-group'));
      if (!wsSend({ type: 'find_match', timeControl: tc })) {
        showToast('Сервер билан алоқа йўқ, қайта уринилмоқда...');
        connectWS();
      }
    });

    $('btn-create-room').addEventListener('click', () => {
      const tc = Number(getSegValue('online-time-group'));
      if (!wsSend({ type: 'create_room', timeControl: tc })) {
        showToast('Сервер билан алоқа йўқ, қайта уринилмоқда...');
        connectWS();
      }
    });

    $('btn-join-room').addEventListener('click', () => {
      const code = $('input-room-code').value.trim().toUpperCase();
      if (code.length < 4) {
        showToast('Илтимос, тўғри хона кодини киритинг');
        return;
      }
      wsSend({ type: 'join_room', code });
    });

    // Waiting modal cancel & share
    const cancelWait = () => {
      wsSend({ type: 'cancel_match' });
      wsSend({ type: 'leave_room' });
      hideModal('modal-waiting');
    };
    $('btn-cancel-wait').addEventListener('click', cancelWait);
    $('btn-cancel-wait-bottom').addEventListener('click', cancelWait);

    $('btn-share-tg').addEventListener('click', () => {
      const url = getInviteUrl(state.roomCode);
      const text = `♟️ Менинг билан онлайн шахмат ўйнанг! Хона коди: ${state.roomCode}`;
      const shareLink = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
      if (tg && typeof tg.openTelegramLink === 'function') {
        tg.openTelegramLink(shareLink);
      } else {
        window.open(shareLink, '_blank');
      }
    });

    $('btn-copy-code').addEventListener('click', () => {
      const url = getInviteUrl(state.roomCode);
      navigator.clipboard?.writeText(url).then(() => {
        showToast('Ҳавола нусхаланди! 📋');
      }).catch(() => {
        showToast(`Хона коди: ${state.roomCode}`);
      });
    });

    // Game topbar
    $('btn-back-lobby').addEventListener('click', () => {
      if (state.mode === 'online' && !state.gameOver) {
        wsSend({ type: 'leave_room' });
      }
      switchScreen('lobby');
    });

    $('btn-flip-board').addEventListener('click', () => {
      state.flipped = !state.flipped;
      window.SoundFX.click();
      renderBoard();
      updateGameChrome();
    });

    $('room-code-chip').addEventListener('click', () => {
      if (!state.roomCode) return;
      navigator.clipboard?.writeText(getInviteUrl(state.roomCode)).then(() => {
        showToast(`Ҳавола нусхаланди (${state.roomCode})`);
      }).catch(() => {});
    });

    // In-game Rewarded Ad actions
    $('btn-hint').addEventListener('click', async () => {
      if (state.gameOver) return;
      const res = await window.MonetagAds.showRewarded('hint');
      if (res && res.rewarded) {
        const best = findBestMove(state.game, 2);
        if (best) {
          state.hintMove = best;
          renderHintArrow();
          showToast(`💡 Маслаҳат: ${idxToAlg(best.fromR, best.fromC)} → ${idxToAlg(best.toR, best.toC)}`);
          haptic('success');
        }
      } else {
        showToast('Реклама юкланмади');
      }
    });

    $('btn-undo').addEventListener('click', async () => {
      if (state.mode === 'online' || state.gameOver || !state.game.history.length) return;
      const res = await window.MonetagAds.showRewarded('undo');
      if (res && res.rewarded) {
        if (state.mode === 'bot' && state.game.turn === state.myColor && state.game.history.length >= 2) {
          state.game.undo();
          state.game.undo();
        } else {
          state.game.undo();
        }
        state.selectedSq = null;
        state.legalTargets = [];
        state.hintMove = null;
        const last = state.game.history[state.game.history.length - 1];
        state.lastMove = last ? { from: { r: last.fromR, c: last.fromC }, to: { r: last.toR, c: last.toC } } : null;
        updateGameChrome();
        renderBoard();
        showToast('↩️ Юриш ортга қайтарилди!');
      }
    });

    $('btn-extra-time').addEventListener('click', async () => {
      if (state.mode === 'online' || state.timeControl === 0 || state.gameOver) return;
      const res = await window.MonetagAds.showRewarded('extra_time');
      if (res && res.rewarded) {
        const target = state.mode === 'bot' ? state.myColor : state.game.turn;
        state.clocks[target] += 30000;
        updateClocksUI();
        showToast('⏱️ +30 сония қўшилди!');
        haptic('success');
      }
    });

    $('btn-draw').addEventListener('click', () => {
      if (state.gameOver) return;
      if (state.mode === 'online') {
        wsSend({ type: 'offer_draw' });
      } else {
        handleGameOver('draw', 'agreement');
      }
    });

    $('btn-resign').addEventListener('click', () => {
      if (state.gameOver) return;
      if (state.mode === 'online') {
        wsSend({ type: 'resign' });
      } else {
        const winner = state.mode === 'bot' ? (state.myColor === 'w' ? 'b' : 'w') : (state.game.turn === 'w' ? 'b' : 'w');
        handleGameOver(winner, 'resign');
      }
    });

    $('btn-draw-accept').addEventListener('click', () => {
      hideModal('modal-draw-offer');
      wsSend({ type: 'respond_draw', accept: true });
    });
    $('btn-draw-decline').addEventListener('click', () => {
      hideModal('modal-draw-offer');
      wsSend({ type: 'respond_draw', accept: false });
    });

    // Emoji reactions
    document.querySelectorAll('.react-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const emoji = btn.dataset.emoji;
        showFloatingReaction(emoji);
        wsSend({ type: 'reaction', emoji });
        haptic('light');
      });
    });

    // Game Over buttons (with smooth Interstitial ad between games)
    $('btn-rematch').addEventListener('click', async () => {
      await window.MonetagAds.showInterstitial('game_rematch');
      if (state.mode === 'online') {
        wsSend({ type: 'request_rematch' });
        showToast('Реванш сўрови юборилди...');
      } else if (state.mode === 'bot') {
        startBotGame(state.botLevel, state.myColor === 'w' ? 'b' : 'w', state.timeControl);
      } else {
        startLocalGame();
      }
    });

    $('btn-gameover-home').addEventListener('click', async () => {
      hideModal('modal-gameover');
      await window.MonetagAds.showInterstitial('return_home');
      if (state.mode === 'online') wsSend({ type: 'leave_room' });
      switchScreen('lobby');
    });

    bindBoardPointerEvents();
  }

  // -----------------------------
  // Boot
  // -----------------------------
  function init() {
    if (tg) {
      try {
        tg.ready();
        tg.expand();
        if (typeof tg.setHeaderColor === 'function') tg.setHeaderColor('#24160d');
        if (typeof tg.setBackgroundColor === 'function') tg.setBackgroundColor('#180f09');
      } catch (_) {}
    }

    window.WoodenPieces.ensureDefs();
    renderMiniPreview();
    syncSoundIcons();
    updateProfileUI();
    bindUI();
    loadConfigAndProfile();
    connectWS();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
