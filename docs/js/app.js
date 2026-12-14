/**
 * UTTT Champion v3 — Interactive Web Arena & Live Elo Telemetry Controller
 */

'use strict';

(() => {
  const WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];

  const SUB_NAMES = [
    'Top-Left', 'Top-Center', 'Top-Right',
    'Mid-Left', 'Center', 'Mid-Right',
    'Bottom-Left', 'Bottom-Center', 'Bottom-Right',
  ];

  // ============================================================
  // SYNTHESIZED TACTICAL SOUND FX (Web Audio API, zero assets)
  // ============================================================
  const SoundFX = (() => {
    let ctx = null;
    let enabled = true;

    function getCtx() {
      if (!ctx && typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        ctx = new Ctx();
      }
      if (ctx && ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function tone(freq, dur, type = 'sine', gainVal = 0.06, delay = 0) {
      if (!enabled) return;
      const ac = getCtx();
      if (!ac) return;
      const t = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + dur);
    }

    return {
      isEnabled: () => enabled,
      toggle: () => { enabled = !enabled; return enabled; },
      playMove: (isHuman) => tone(isHuman ? 520 : 390, 0.07, 'triangle', 0.055),
      playSubWin: () => {
        tone(523.25, 0.09, 'sine', 0.06, 0);
        tone(659.25, 0.14, 'sine', 0.06, 0.06);
      },
      playGameWin: (humanWon) => {
        const notes = humanWon ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 311.13, 261.63];
        notes.forEach((f, idx) => tone(f, 0.16, 'triangle', 0.06, idx * 0.08));
      },
    };
  })();

  // ============================================================
  // GAME STATE & RULES ENGINE
  // ============================================================
  function createEmptyState() {
    return {
      cells: new Uint8Array(81), // indexed by sub*9 + cell (0=empty, 1=X, 2=O)
      macro: new Uint8Array(9),  // 0=open, 1=X won, 2=O won, 3=draw
      activeSub: -1,             // -1 = any open sub-board, else 0..8
      turn: 0,                   // 0 = X, 1 = O
      winner: 0,                 // 0 = ongoing, 1 = X, 2 = O, 3 = draw
      winLine: null,             // macro line [a,b,c] if 3-in-a-row win
      winReason: '',
      lastMove: null,            // { sub, cell, side }
      moves: [],                 // { ply, side, sub, cell, row, col, evalX, isAi }
    };
  }

  function cloneState(st) {
    return {
      cells: new Uint8Array(st.cells),
      macro: new Uint8Array(st.macro),
      activeSub: st.activeSub,
      turn: st.turn,
      winner: st.winner,
      winLine: st.winLine ? [...st.winLine] : null,
      winReason: st.winReason,
      lastMove: st.lastMove ? { ...st.lastMove } : null,
      moves: st.moves.map((m) => ({ ...m })),
    };
  }

  function checkLine9(arr, offset, val) {
    for (const line of WIN_LINES) {
      if (arr[offset + line[0]] === val && arr[offset + line[1]] === val && arr[offset + line[2]] === val) {
        return line;
      }
    }
    return null;
  }

  function isSubFull(cells, s) {
    const off = s * 9;
    for (let c = 0; c < 9; c++) if (cells[off + c] === 0) return false;
    return true;
  }

  function isLegalMove(st, s, c) {
    if (st.winner !== 0) return false;
    if (st.macro[s] !== 0) return false;
    if (st.activeSub !== -1 && st.activeSub !== s) return false;
    return st.cells[s * 9 + c] === 0;
  }

  function applyMoveToState(st, s, c, meta = {}) {
    const side = st.turn;
    const mark = side === 0 ? 1 : 2;
    st.cells[s * 9 + c] = mark;

    let subWonNow = false;
    if (checkLine9(st.cells, s * 9, mark)) {
      st.macro[s] = mark;
      subWonNow = true;
    } else if (isSubFull(st.cells, s)) {
      st.macro[s] = 3;
    }

    const macroWinLine = checkLine9(st.macro, 0, mark);
    if (macroWinLine) {
      st.winner = mark;
      st.winLine = macroWinLine;
      st.winReason = `${mark === 1 ? 'X' : 'O'} aligned three sub-boards on the macro grid.`;
    } else if (st.macro.every((m) => m !== 0)) {
      let xCnt = 0;
      let oCnt = 0;
      for (let i = 0; i < 9; i++) {
        if (st.macro[i] === 1) xCnt++;
        else if (st.macro[i] === 2) oCnt++;
      }
      if (xCnt > oCnt) {
        st.winner = 1;
        st.winReason = `All 9 sub-boards closed — X wins tiebreak (${xCnt} vs ${oCnt} sub-boards).`;
      } else if (oCnt > xCnt) {
        st.winner = 2;
        st.winReason = `All 9 sub-boards closed — O wins tiebreak (${oCnt} vs ${xCnt} sub-boards).`;
      } else {
        st.winner = 3;
        st.winReason = `All 9 sub-boards closed — tied ${xCnt}–${oCnt} in sub-boards.`;
      }
    }

    st.activeSub = st.macro[c] === 0 ? c : -1;
    st.turn = side ^ 1;
    st.lastMove = { sub: s, cell: c, side };

    const row = Math.floor(s / 3) * 3 + Math.floor(c / 3);
    const col = (s % 3) * 3 + (c % 3);
    st.moves.push({
      ply: st.moves.length + 1,
      side,
      sub: s,
      cell: c,
      row,
      col,
      evalX: meta.evalX ?? null,
      isAi: !!meta.isAi,
    });

    return { subWonNow };
  }

  function stateToBoardStr(st) {
    let str = '';
    for (let i = 0; i < 81; i++) str += st.cells[i];
    return str;
  }

  // ============================================================
  // UI STATE & WORKER ORCHESTRATION
  // ============================================================
  let gameState = createEmptyState();
  let historyStack = []; // snapshots before each move for clean Undo
  let humanSide = 0;     // 0 = X, 1 = O
  let thinkBudgetMs = 150;
  let workerReady = false;
  let aiThinking = false;
  let requestCounter = 0;
  let activeRequestId = 0;
  let lastEvalX = 0;
  let eloLogCache = null;

  const dom = {
    board: document.getElementById('uttt-board'),
    statusDot: document.getElementById('status-dot'),
    statusText: document.getElementById('status-text'),
    subHint: document.getElementById('sub-hint'),
    scoreX: document.getElementById('score-x'),
    scoreO: document.getElementById('score-o'),
    evalFillO: document.getElementById('eval-fill-o'),
    evalBarReadout: document.getElementById('eval-bar-readout'),
    engineBadge: document.getElementById('engine-badge'),
    engineBadgeText: document.getElementById('engine-badge-text'),
    telemetryState: document.getElementById('telemetry-state'),
    telEval: document.getElementById('tel-eval'),
    telEvalSub: document.getElementById('tel-eval-sub'),
    telDepth: document.getElementById('tel-depth'),
    telDepthSub: document.getElementById('tel-depth-sub'),
    telNps: document.getElementById('tel-nps'),
    telNodesSub: document.getElementById('tel-nodes-sub'),
    telTime: document.getElementById('tel-time'),
    telBudgetSub: document.getElementById('tel-budget-sub'),
    moveLog: document.getElementById('move-log'),
    moveCount: document.getElementById('move-count'),
    btnUndo: document.getElementById('btn-undo'),
    btnReset: document.getElementById('btn-reset'),
    btnSound: document.getElementById('btn-sound'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    overlay: document.getElementById('gameover-overlay'),
    overlayBadge: document.getElementById('gameover-badge'),
    overlayTitle: document.getElementById('gameover-title'),
    overlayReason: document.getElementById('gameover-reason'),
    btnOverlayRematch: document.getElementById('btn-overlay-rematch'),
    btnOverlayInspect: document.getElementById('btn-overlay-inspect'),
    btnStatsModal: document.getElementById('btn-stats-modal'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    statsModal: document.getElementById('stats-modal'),
    eloCanvas: document.getElementById('elo-canvas'),
    chartTooltip: document.getElementById('chart-tooltip'),
  };

  // Start Web Worker
  const worker = new Worker('js/engine_worker.js');

  worker.onmessage = (event) => {
    const msg = event.data || {};

    if (msg.type === 'ready') {
      workerReady = true;
      dom.engineBadge.className = `engine-badge ${msg.backend === 'wasm' ? 'badge-wasm' : 'badge-js'}`;
      dom.engineBadgeText.textContent = msg.label;
      if (gameState.winner === 0 && gameState.turn !== humanSide && !aiThinking) {
        triggerAiTurn();
      }
      return;
    }

    if (msg.type === 'eval_result') {
      if (msg.id === activeRequestId && !aiThinking) {
        updateEvalDisplay(msg.evalX);
      }
      return;
    }

    if (msg.type === 'move') {
      // Ignore stale responses if user reset or undid while engine was thinking
      if (msg.id !== activeRequestId) return;
      aiThinking = false;
      dom.telemetryState.textContent = 'READY';
      dom.telemetryState.classList.remove('thinking');

      if (msg.error) {
        renderBoard();
        return;
      }

      updateTelemetry(msg);
      executeMove(msg.sub, msg.cell, { evalX: msg.evalX, isAi: true });
    }
  };

  worker.onerror = (err) => {
    console.error('Worker error:', err);
    dom.engineBadge.className = 'engine-badge badge-loading';
    dom.engineBadgeText.textContent = 'Worker Error';
  };

  // ============================================================
  // BOARD DOM CONSTRUCTION & RENDERING
  // ============================================================
  const subEls = [];
  const cellEls = new Array(81);

  function buildBoardDom() {
    dom.board.innerHTML = '';
    for (let s = 0; s < 9; s++) {
      const subEl = document.createElement('div');
      subEl.className = 'sub-board';
      subEl.dataset.sub = String(s);

      for (let c = 0; c < 9; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        const row = Math.floor(s / 3) * 3 + Math.floor(c / 3);
        const col = (s % 3) * 3 + (c % 3);
        btn.dataset.sub = String(s);
        btn.dataset.cell = String(c);
        btn.setAttribute('aria-label', `Row ${row + 1}, Column ${col + 1}`);
        btn.addEventListener('click', () => handleHumanCellClick(s, c));
        subEl.appendChild(btn);
        cellEls[s * 9 + c] = btn;
      }

      dom.board.appendChild(subEl);
      subEls.push(subEl);
    }
  }

  function renderBoard(placedIdx = -1) {
    const st = gameState;
    const isHumanTurn = st.winner === 0 && st.turn === humanSide && !aiThinking;
    const ghostChar = st.turn === 0 ? 'X' : 'O';

    let xSubs = 0;
    let oSubs = 0;

    for (let s = 0; s < 9; s++) {
      const subEl = subEls[s];
      const m = st.macro[s];
      if (m === 1) xSubs++;
      else if (m === 2) oSubs++;

      const isActiveSub = st.winner === 0 && m === 0 && (st.activeSub === -1 || st.activeSub === s);
      subEl.classList.toggle('active-sub', isActiveSub);
      subEl.classList.toggle('turn-o', isActiveSub && st.turn === 1);
      subEl.classList.toggle('won-x', m === 1);
      subEl.classList.toggle('won-o', m === 2);
      subEl.classList.toggle('drawn', m === 3);
      subEl.classList.toggle('macro-win-line', !!(st.winLine && st.winLine.includes(s)));

      // Manage sub-board winner overlay
      let ov = subEl.querySelector('.sub-overlay');
      if (m !== 0) {
        if (!ov) {
          ov = document.createElement('div');
          ov.className = 'sub-overlay';
          subEl.appendChild(ov);
        }
        if (m === 1) {
          ov.className = 'sub-overlay ov-x';
          ov.textContent = 'X';
        } else if (m === 2) {
          ov.className = 'sub-overlay ov-o';
          ov.textContent = 'O';
        } else {
          ov.className = 'sub-overlay ov-draw';
          ov.textContent = '—';
        }
      } else if (ov) {
        ov.remove();
      }

      for (let c = 0; c < 9; c++) {
        const idx = s * 9 + c;
        const btn = cellEls[idx];
        const v = st.cells[idx];
        const legal = isHumanTurn && isLegalMove(st, s, c);

        btn.textContent = v === 1 ? 'X' : (v === 2 ? 'O' : '');
        btn.classList.toggle('mark-x', v === 1);
        btn.classList.toggle('mark-o', v === 2);
        btn.classList.toggle('legal', legal);
        btn.classList.toggle('hover-o', legal && st.turn === 1);
        btn.classList.toggle('last-move', !!(st.lastMove && st.lastMove.sub === s && st.lastMove.cell === c));
        btn.classList.toggle('just-placed', idx === placedIdx);
        btn.disabled = !legal;
        if (legal) btn.dataset.ghost = ghostChar;
        else btn.removeAttribute('data-ghost');
      }
    }

    dom.scoreX.textContent = String(xSubs);
    dom.scoreO.textContent = String(oSubs);
    dom.btnUndo.disabled = historyStack.length === 0;

    // Status bar text
    if (st.winner !== 0) {
      dom.statusDot.className = 'status-dot dot-end';
      if (st.winner === 3) {
        dom.statusText.textContent = 'Match Drawn';
      } else {
        const winnerChar = st.winner === 1 ? 'X' : 'O';
        const isHumanWinner = (st.winner === 1 && humanSide === 0) || (st.winner === 2 && humanSide === 1);
        dom.statusText.textContent = isHumanWinner
          ? `You Win (${winnerChar})!`
          : `Champion v3 Wins (${winnerChar})`;
      }
      dom.subHint.textContent = `${st.moves.length} total plies`;
    } else if (aiThinking) {
      dom.statusDot.className = 'status-dot dot-think';
      dom.statusText.textContent = `Champion v3 (${st.turn === 0 ? 'X' : 'O'}) thinking...`;
      dom.subHint.textContent = st.activeSub === -1
        ? 'Free Choice — Evaluating all open boards'
        : `Forced: ${SUB_NAMES[st.activeSub]} sub-board`;
    } else {
      dom.statusDot.className = `status-dot ${st.turn === 0 ? 'dot-x' : 'dot-o'}`;
      dom.statusText.textContent = `Your Turn (${st.turn === 0 ? 'X' : 'O'})`;
      dom.subHint.textContent = st.activeSub === -1
        ? 'Free Choice — Any Open Sub-Board'
        : `Forced: ${SUB_NAMES[st.activeSub]} Sub-Board`;
    }

    renderMoveLog();
  }

  function renderMoveLog() {
    const moves = gameState.moves;
    dom.moveCount.textContent = `${moves.length} ${moves.length === 1 ? 'ply' : 'plies'}`;
    if (moves.length === 0) {
      dom.moveLog.innerHTML = '<div class="move-log-empty">Click any highlighted square to start the match.</div>';
      return;
    }

    const html = [];
    for (let i = moves.length - 1; i >= 0; i--) {
      const m = moves[i];
      const sideCls = m.side === 0 ? 'move-side-x' : 'move-side-o';
      const sideChr = m.side === 0 ? 'X' : 'O';
      const tag = m.isAi ? 'AI' : 'YOU';
      const evalTxt = m.evalX !== null ? formatEvalShort(m.evalX) : '';
      html.push(
        `<div class="move-row">` +
          `<div class="move-row-left">` +
            `<span class="move-ply">#${m.ply}</span>` +
            `<span class="${sideCls}">${sideChr}</span>` +
            `<span>(${m.row},${m.col}) · ${SUB_NAMES[m.sub]}</span>` +
          `</div>` +
          `<span class="move-eval-pill">${tag}${evalTxt ? ' · ' + evalTxt : ''}</span>` +
        `</div>`
      );
    }
    dom.moveLog.innerHTML = html.join('');
  }

  // ============================================================
  // EVALUATION BAR & TELEMETRY FORMATTING
  // ============================================================
  function formatEvalShort(evalX) {
    if (evalX > 19000) return 'X WIN';
    if (evalX < -19000) return 'O WIN';
    const v = evalX / 10000;
    return `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
  }

  function updateEvalDisplay(evalX) {
    lastEvalX = evalX;
    let xPct;
    if (evalX > 19000) {
      xPct = 98;
    } else if (evalX < -19000) {
      xPct = 2;
    } else {
      // Smooth mapping from NNUE score [-10000, +10000] -> [4%, 96%]
      const norm = Math.max(-1, Math.min(1, evalX / 10000));
      xPct = 50 + norm * 45;
    }
    const oPct = 100 - xPct;
    dom.evalFillO.style.height = `${oPct.toFixed(1)}%`;

    if (evalX > 19000) {
      dom.evalBarReadout.textContent = '+M';
      dom.telEval.textContent = 'X Forced Win';
      dom.telEvalSub.textContent = `Mate score (${evalX})`;
    } else if (evalX < -19000) {
      dom.evalBarReadout.textContent = '-M';
      dom.telEval.textContent = 'O Forced Win';
      dom.telEvalSub.textContent = `Mate score (${evalX})`;
    } else {
      const ratio = evalX / 10000;
      const sign = ratio >= 0 ? '+' : '';
      dom.evalBarReadout.textContent = `${sign}${ratio.toFixed(2)}`;
      dom.telEval.textContent = `${sign}${(ratio * 100).toFixed(1)}%`;
      if (Math.abs(evalX) < 350) dom.telEvalSub.textContent = 'Balanced position';
      else if (evalX > 0) dom.telEvalSub.textContent = `Advantage X (S=${evalX})`;
      else dom.telEvalSub.textContent = `Advantage O (S=${evalX})`;
    }
  }

  function updateTelemetry(res) {
    updateEvalDisplay(res.evalX);
    dom.telDepth.textContent = `Depth ${res.depth}`;
    dom.telDepthSub.textContent = res.nodes <= 1 ? 'Forced single legal move' : 'Completed iterative depth';

    const sec = Math.max(0.0005, res.timeMs / 1000);
    const nps = Math.round(res.nodes / sec);
    dom.telNps.textContent = nps >= 1_000_000
      ? `${(nps / 1_000_000).toFixed(2)}M n/s`
      : nps >= 1000
        ? `${(nps / 1000).toFixed(1)}k n/s`
        : `${nps} n/s`;
    dom.telNodesSub.textContent = `${res.nodes.toLocaleString()} nodes`;

    dom.telTime.textContent = res.timeMs < 10 ? `${res.timeMs.toFixed(1)} ms` : `${Math.round(res.timeMs)} ms`;
    dom.telBudgetSub.textContent = `Budget: ${thinkBudgetMs}ms`;
  }

  // ============================================================
  // GAME FLOW & CONTROLS
  // ============================================================
  function handleHumanCellClick(s, c) {
    if (aiThinking || gameState.winner !== 0 || gameState.turn !== humanSide) return;
    if (!isLegalMove(gameState, s, c)) return;
    executeMove(s, c, { isAi: false });
  }

  function executeMove(s, c, meta) {
    historyStack.push(cloneState(gameState));
    const { subWonNow } = applyMoveToState(gameState, s, c, meta);
    const placedIdx = s * 9 + c;

    if (gameState.winner !== 0) {
      const humanWon = (gameState.winner === 1 && humanSide === 0) || (gameState.winner === 2 && humanSide === 1);
      SoundFX.playGameWin(humanWon);
      if (gameState.winner === 1) updateEvalDisplay(20000);
      else if (gameState.winner === 2) updateEvalDisplay(-20000);
      else updateEvalDisplay(0);
      renderBoard(placedIdx);
      showGameOverOverlay();
      return;
    }

    if (subWonNow) SoundFX.playSubWin();
    else SoundFX.playMove(!meta.isAi);

    renderBoard(placedIdx);

    if (gameState.turn !== humanSide) {
      triggerAiTurn();
    } else if (workerReady && !meta.isAi) {
      // Optionally update static NNUE eval bar after human move
      const reqId = ++requestCounter;
      activeRequestId = reqId;
      worker.postMessage({
        type: 'eval',
        id: reqId,
        boardStr: stateToBoardStr(gameState),
        activeSub: gameState.activeSub,
        side: gameState.turn,
      });
    }
  }

  function triggerAiTurn() {
    if (!workerReady || gameState.winner !== 0) return;
    aiThinking = true;
    dom.telemetryState.textContent = 'SEARCHING';
    dom.telemetryState.classList.add('thinking');
    renderBoard();

    const reqId = ++requestCounter;
    activeRequestId = reqId;

    // Tiny frame yield so UI paints the "thinking" state at 60 FPS before worker crunch
    requestAnimationFrame(() => {
      if (reqId !== activeRequestId) return;
      worker.postMessage({
        type: 'search',
        id: reqId,
        boardStr: stateToBoardStr(gameState),
        activeSub: gameState.activeSub,
        side: gameState.turn,
        timeMs: thinkBudgetMs,
      });
    });
  }

  function showGameOverOverlay() {
    const st = gameState;
    if (st.winner === 3) {
      dom.overlayBadge.textContent = 'DRAW';
      dom.overlayTitle.textContent = 'Hard-Fought Draw';
    } else {
      const isHumanWinner = (st.winner === 1 && humanSide === 0) || (st.winner === 2 && humanSide === 1);
      const who = st.winner === 1 ? 'X' : 'O';
      dom.overlayBadge.textContent = isHumanWinner ? 'VICTORY' : 'ENGINE VICTORY';
      dom.overlayTitle.textContent = isHumanWinner ? `You Beat Champion v3 (${who})!` : `Champion v3 Wins (${who})`;
    }
    dom.overlayReason.textContent = st.winReason;
    dom.overlay.classList.remove('hidden');
  }

  function resetGame() {
    activeRequestId = ++requestCounter;
    aiThinking = false;
    gameState = createEmptyState();
    historyStack = [];
    dom.overlay.classList.add('hidden');
    dom.telemetryState.textContent = 'IDLE';
    dom.telemetryState.classList.remove('thinking');
    dom.telDepth.textContent = '—';
    dom.telDepthSub.textContent = 'Iterative deepening';
    dom.telNps.textContent = '—';
    dom.telNodesSub.textContent = '0 nodes';
    dom.telTime.textContent = '—';
    dom.telBudgetSub.textContent = `Budget: ${thinkBudgetMs}ms`;
    updateEvalDisplay(0);

    if (workerReady) {
      worker.postMessage({ type: 'reset', id: activeRequestId });
    }

    renderBoard();
    if (humanSide === 1 && workerReady) {
      triggerAiTurn();
    }
  }

  function undoMove() {
    if (historyStack.length === 0) return;
    activeRequestId = ++requestCounter;
    aiThinking = false;
    dom.overlay.classList.add('hidden');
    dom.telemetryState.textContent = 'READY';
    dom.telemetryState.classList.remove('thinking');

    // Step back until it's the human's turn again (typically 2 plies, or 1 if AI was thinking / last move was human)
    gameState = historyStack.pop();
    while (historyStack.length > 0 && gameState.turn !== humanSide) {
      gameState = historyStack.pop();
    }

    // If human plays O and we undid all the way to empty board, let AI open again cleanly
    renderBoard();
    if (gameState.turn !== humanSide && workerReady) {
      triggerAiTurn();
    }
  }

  // Bind control events
  document.querySelectorAll('[data-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSide = Number(btn.dataset.side);
      if (nextSide === humanSide) return;
      humanSide = nextSide;
      document.querySelectorAll('[data-side]').forEach((b) => b.classList.toggle('active', Number(b.dataset.side) === humanSide));
      resetGame();
    });
  });

  document.querySelectorAll('[data-budget]').forEach((btn) => {
    btn.addEventListener('click', () => {
      thinkBudgetMs = Number(btn.dataset.budget);
      document.querySelectorAll('[data-budget]').forEach((b) => b.classList.toggle('active', Number(b.dataset.budget) === thinkBudgetMs));
      dom.telBudgetSub.textContent = `Budget: ${thinkBudgetMs}ms`;
    });
  });

  dom.btnUndo.addEventListener('click', undoMove);
  dom.btnReset.addEventListener('click', resetGame);
  dom.btnOverlayRematch.addEventListener('click', resetGame);
  dom.btnOverlayInspect.addEventListener('click', () => dom.overlay.classList.add('hidden'));

  dom.btnSound.addEventListener('click', () => {
    const on = SoundFX.toggle();
    dom.iconSoundOn.classList.toggle('hidden', !on);
    dom.iconSoundOff.classList.toggle('hidden', on);
  });

  // ============================================================
  // INTERACTIVE "1-HOUR TO CODINGAME LEGEND LEAGUE" ELO CHART MODAL
  // ============================================================
  let chartPoints = [];
  let chartMeta = null;

  async function loadEloData() {
    if (eloLogCache) return eloLogCache;
    const resp = await fetch('data/elo_log.json');
    const raw = await resp.json();
    let offset = 0;
    let prevM = 0;
    let prevElo = 1000;
    eloLogCache = raw.map((d) => {
      if (d.mins < prevM) offset += prevM;
      prevM = d.mins;
      const promoted = d.elo > prevElo;
      prevElo = d.elo;
      return {
        ...d,
        gamesM: d.games / 1_000_000,
        cumMins: Number((offset + d.mins).toFixed(1)),
        promoted,
      };
    });
    return eloLogCache;
  }

  function computeTailSlope(data) {
    const tail = data.filter((d) => d.gen >= 4500);
    const n = tail.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const d of tail) {
      sx += d.gamesM;
      sy += d.elo;
      sxx += d.gamesM * d.gamesM;
      sxy += d.gamesM * d.elo;
    }
    return (n * sxy - sx * sy) / (n * sxx - sx * sx);
  }

  function renderEloChart(data, hoverIdx = -1) {
    const canvas = dom.eloCanvas;
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.parentElement.clientWidth || 860;
    const cssH = Math.min(370, Math.max(250, Math.round(cssW * 0.41)));

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.height = `${cssH}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = { left: 56, right: 24, top: 24, bottom: 38 };
    const x0 = pad.left;
    const y0 = pad.top;
    const x1 = cssW - pad.right;
    const y1 = cssH - pad.bottom;

    const xMin = 0;
    const xMax = 6.2;
    const yMin = 1200;
    const yMax = 3650;

    const mapX = (gx) => x0 + ((gx - xMin) / (xMax - xMin)) * (x1 - x0);
    const mapY = (gy) => y1 - ((gy - yMin) / (yMax - yMin)) * (y1 - y0);

    ctx.clearRect(0, 0, cssW, cssH);

    // Shaded compute-capped headroom zone
    const last = data[data.length - 1];
    const stopX = mapX(last.gamesM);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.fillRect(stopX, y0, x1 - stopX, y1 - y0);

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';

    for (let gy = 1200; gy <= 3600; gy += 400) {
      const py = mapY(gy);
      ctx.beginPath();
      ctx.moveTo(x0, py);
      ctx.lineTo(x1, py);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(gy.toLocaleString(), x0 - 8, py + 4);
    }

    for (let gx = 0; gx <= 6; gx += 1) {
      const px = mapX(gx);
      ctx.beginPath();
      ctx.moveTo(px, y0);
      ctx.lineTo(px, y1);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(`${gx}.0M`, px, y1 + 18);
    }
    ctx.setLineDash([]);

    // Axis title
    ctx.fillStyle = '#64748b';
    ctx.font = '11px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Cumulative 2-Ply Self-Play Games (Millions)', (x0 + x1) / 2, cssH - 4);

    // Axes frame
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Vertical stop marker
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(stopX, y0);
    ctx.lineTo(stopX, y1);
    ctx.stroke();

    // Projected unexhausted trajectory
    const slope = computeTailSlope(data);
    const projEndX = 6.1;
    const projEndY = last.elo + slope * (projEndX - last.gamesM);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(stopX, mapY(last.elo));
    ctx.lineTo(mapX(projEndX), mapY(Math.min(yMax, projEndY)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Headroom label
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 11px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Compute-capped', stopX + 8, y0 + 20);
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('+14 Elo/min', stopX + 8, y0 + 36);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10.5px "Inter", sans-serif';
    ctx.fillText('No plateau', stopX + 8, y0 + 52);

    // Gradient fill under observed curve
    const grad = ctx.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, 'rgba(34, 211, 238, 0.30)');
    grad.addColorStop(1, 'rgba(34, 211, 238, 0.01)');
    ctx.beginPath();
    ctx.moveTo(mapX(data[0].gamesM), y1);
    chartPoints = data.map((d) => {
      const px = mapX(d.gamesM);
      const py = mapY(d.elo);
      ctx.lineTo(px, py);
      return { px, py, d };
    });
    ctx.lineTo(mapX(last.gamesM), y1);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Observed Elo curve
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    chartPoints.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(pt.px, pt.py);
      else ctx.lineTo(pt.px, pt.py);
    });
    ctx.stroke();

    // Promotion markers
    for (const pt of chartPoints) {
      if (!pt.d.promoted) continue;
      ctx.beginPath();
      ctx.arc(pt.px, pt.py, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#34d399';
      ctx.fill();
    }

    // Highlight v3 Legend point (Gen 9400)
    const v3Pt = chartPoints.find((p) => p.d.gen === 9400) || chartPoints[chartPoints.length - 1];
    ctx.beginPath();
    ctx.arc(v3Pt.px, v3Pt.py, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#10b981';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Hover crosshair
    if (hoverIdx >= 0 && hoverIdx < chartPoints.length) {
      const hp = chartPoints[hoverIdx];
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hp.px, y0);
      ctx.lineTo(hp.px, y1);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(hp.px, hp.py, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = hp.d.promoted ? '#34d399' : '#22d3ee';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#070b12';
      ctx.stroke();
    }

    chartMeta = { cssW, cssH, x0, x1 };
  }

  async function openStatsModal() {
    dom.statsModal.classList.remove('hidden');
    try {
      const data = await loadEloData();
      renderEloChart(data);
    } catch (err) {
      console.error('Failed to load elo_log.json:', err);
    }
  }

  function closeStatsModal() {
    dom.statsModal.classList.add('hidden');
    dom.chartTooltip.classList.add('hidden');
  }

  dom.btnStatsModal.addEventListener('click', openStatsModal);
  dom.btnCloseModal.addEventListener('click', closeStatsModal);
  dom.statsModal.addEventListener('click', (e) => {
    if (e.target === dom.statsModal) closeStatsModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dom.statsModal.classList.contains('hidden')) closeStatsModal();
  });
  window.addEventListener('resize', () => {
    if (!dom.statsModal.classList.contains('hidden') && eloLogCache) {
      renderEloChart(eloLogCache);
    }
  });

  dom.eloCanvas.addEventListener('mousemove', (e) => {
    if (!eloLogCache || !chartPoints.length || !chartMeta) return;
    const rect = dom.eloCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < chartPoints.length; i++) {
      const dist = Math.abs(chartPoints[i].px - mx);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    renderEloChart(eloLogCache, bestIdx);
    const pt = chartPoints[bestIdx];
    const d = pt.d;
    dom.chartTooltip.innerHTML =
      `<div><strong>Gen ${d.gen.toLocaleString()}</strong>${d.promoted ? ' · <span style="color:#34d399">PROMOTED</span>' : ''}</div>` +
      `<div>Elo: <strong style="color:#22d3ee">${d.elo.toFixed(1)}</strong></div>` +
      `<div>Games: ${(d.games / 1_000_000).toFixed(2)}M (${d.games.toLocaleString()})</div>` +
      `<div>Arena WR: ${d.wr_vs_champ.toFixed(1)}% vs Champ</div>`;
    dom.chartTooltip.classList.remove('hidden');

    const tipW = dom.chartTooltip.offsetWidth || 190;
    let tx = pt.px + 14;
    if (tx + tipW > chartMeta.cssW - 8) tx = pt.px - tipW - 14;
    const ty = Math.max(8, Math.min(chartMeta.cssH - 92, pt.py - 36));
    dom.chartTooltip.style.left = `${tx}px`;
    dom.chartTooltip.style.top = `${ty}px`;
  });

  dom.eloCanvas.addEventListener('mouseleave', () => {
    if (eloLogCache) renderEloChart(eloLogCache, -1);
    dom.chartTooltip.classList.add('hidden');
  });

  // ============================================================
  // BOOT
  // ============================================================
  buildBoardDom();
  updateEvalDisplay(0);
  renderBoard();
})();
