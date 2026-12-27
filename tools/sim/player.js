// Computer and simulated human players for the web engine (web.js).
// The computer plays instantly and can tuck pieces under overhangs; humans react after a delay, act at a limited
// rate while gravity keeps running, misjudge placements (noise), sometimes slip a column, and never tuck.
const COLS = 15, TOT = 28;

const PLAYERS = {
  bot:     { react: 0,    rate: 1e9, slip: 0,    noise: 0,    armory: true,  tuck: true },
  patient: { react: 0.9,  rate: 5,   slip: 0.02, noise: 0.1, armory: true,  tuck: false },
  average: { react: 0.6,  rate: 7,   slip: 0.04, noise: 0.25, armory: true,  tuck: false },
  hasty:   { react: 0.35, rate: 10,  slip: 0.05, noise: 0.4,  armory: false, tuck: false },
};

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// Occupancy snapshot of the engine grid (walls, guards, tables, candles all count as filled).
// A roped column (harpoons, boarding hooks) blocks pieces from top to bottom but counts as filled for clears.
function snapshot(G) {
  const occ = [], kind = [];
  const ch = G.chains && G.chains.size ? G.chains : null;
  for (let y = 0; y < TOT; y++) { occ.push(G.grid[y].map((c, x) => !!c || !!(ch && ch.has(x)))); kind.push(G.grid[y].map((c) => (c ? c.t : null))); }
  return { occ, kind };
}

function cells(m, x, y) { const out = []; for (let r = 0; r < m.length; r++) for (let c = 0; c < m[r].length; c++) if (m[r][c]) out.push([x + c, y - r]); return out; }
function hits(occ, m, x, y, gateRow) {
  for (const [gx, gy] of cells(m, x, y)) { if (gx < 0 || gx >= COLS || gy < 0 || gy >= TOT || occ[gy][gx] || gy >= gateRow) return true; }
  return false;
}

// Scores the board after placing m at (x, y). Higher is better.
function evaluate(snap, m, x, y, G) {
  const occ = snap.occ.map((r) => r.slice()), kind = snap.kind.map((r) => r.slice());
  for (const [gx, gy] of cells(m, x, y)) { occ[gy][gx] = true; kind[gy][gx] = 'piece'; }
  let cleared = 0, guards = 0, goalBits = 0;
  for (let yy = TOT - 1; yy >= 0; yy--) {
    if (occ[yy].every(Boolean)) {
      cleared++;
      for (const k of kind[yy]) { if (k === 'guard') guards++; if (k === 'beacon' || k === 'table') goalBits++; }
      occ.splice(yy, 1); kind.splice(yy, 1); occ.push(Array(COLS).fill(false)); kind.push(Array(COLS).fill(null));
    }
  }
  const h = [];
  let holes = 0, wells = 0;
  for (let cx = 0; cx < COLS; cx++) {
    let top = 0; for (let yy = TOT - 1; yy >= 0; yy--) if (occ[yy][cx]) { top = yy + 1; break; }
    h.push(top);
    for (let yy = 0; yy < top; yy++) if (!occ[yy][cx]) holes++;
  }
  let bump = 0; for (let cx = 1; cx < COLS; cx++) bump += Math.abs(h[cx] - h[cx - 1]);
  for (let cx = 0; cx < COLS; cx++) { const l = cx ? h[cx - 1] : 99, r = cx < COLS - 1 ? h[cx + 1] : 99; const d = Math.min(l, r) - h[cx]; if (d > 2) wells += d - 2; }
  const maxH = Math.max(...h), agg = h.reduce((a, b) => a + b, 0);
  const landing = Math.max(...cells(m, x, y).map((c) => c[1]));
  const danger = maxH > 15 ? (maxH - 15) * 40 : 0;
  return cleared * 8 + guards * 30 + goalBits * 20 - holes * 35 - agg * 0.5 - bump * 1.8 - wells * 3 - landing * 0.8 - danger;
}

// Every reachable resting place for matrix m: straight drops, plus tucks one column sideways when allowed.
function placements(snap, m0, rotMat, startX, startY, gateRow, tuck) {
  const out = [];
  let m = m0;
  for (let r = 0; r < 4; r++) {
    for (let x = -3; x < COLS; x++) {
      let y = Math.min(startY, TOT - 1);
      if (hits(snap.occ, m, x, y, gateRow)) continue;
      while (!hits(snap.occ, m, x, y - 1, gateRow)) y--;
      out.push({ r, x, y, m });
      if (tuck) for (const dx of [-1, 1]) {
        if (!hits(snap.occ, m, x + dx, y, gateRow)) {
          let ty = y; while (!hits(snap.occ, m, x + dx, ty - 1, gateRow)) ty--;
          if (ty < y) out.push({ r, x, y: ty, m, tuck: dx });
        }
      }
    }
    m = rotMat(m, 1);
  }
  return out;
}

function choosePlan(S, G, P, rand) {
  const p = G.piece, snap = snapshot(G);
  const gateRow = G.gate ? 25 - G.gate : TOT;
  let best = null;
  for (const c of placements(snap, p.m, S.rotMat, p.x, p.y, gateRow, P.tuck)) {
    let v = evaluate(snap, c.m, c.x, c.y, G);
    if (P.noise) v += (rand() + rand() + rand() - 1.5) * P.noise * 40;
    if (!best || v > best.v) best = { ...c, v };
  }
  return best;
}

// Plays one game; returns { won, reason, pieces, time }.
function play(S, modeId, diff, who, seed) {
  const P = PLAYERS[who], rand = rng(seed);
  S.window.Math.random = rand; // the engine's randomness, seeded per game
  S.setDifficulty(diff);
  S.newGame(modeId);
  const G = S.G; G.paused = false;
  const dt = 1 / 30;
  let cur = null, plan = null, wait = 0, steps = [], t = 0;
  while (G.state !== 'over' && t < 1500) {
    if (G.piece && G.piece !== cur && G.state === 'play') {
      cur = G.piece; plan = choosePlan(S, G, P, rand); wait = P.react; steps = [];
      if (plan) {
        const slip = P.slip && rand() < P.slip ? (rand() < 0.5 ? -1 : 1) : 0;
        plan.slip = slip;
        for (let i = 0; i < plan.r; i++) steps.push(['rot']);
        steps.push(['align', 0, slip]);
        if (plan.tuck) steps.push(['tuck', plan.tuck]);
        steps.push(['drop']);
      }
    }
    if (cur && G.piece === cur && G.state === 'play' && steps.length) {
      wait -= dt;
      while (wait <= 0 && steps.length && G.piece === cur) {
        const s = steps[0];
        if (s[0] === 'rot') { S.rotate(1); steps.shift(); }
        else if (s[0] === 'align') {
          // One column per action toward the target, re-measured each time (rotation kicks and wind move the piece).
          const dx = plan.x + s[2] - G.piece.x;
          if (dx === 0 || s[1]++ > 20) { steps.shift(); continue; }
          if (!S.move(Math.sign(dx), 0)) { steps.shift(); continue; }
        } else if (s[0] === 'tuck') {
          // Soft-drop to the tuck height, then slide in.
          while (G.piece.y > plan.y + 0 && S.move(0, -1)) { /* lower */ }
          S.move(s[1], 0); steps.shift();
        } else if (s[0] === 'drop') {
          if (plan.x + (plan.slip || 0) + (plan.tuck || 0) !== G.piece.x && !plan.tuck && !plan.realigned) { plan.realigned = true; steps.unshift(['align', 0, plan.slip || 0]); continue; }
          // Before dropping, choose the next Armory slot.
          if (P.armory && G.armory) S.choose(pickSlot(S, G, plan));
          else if (G.armory) S.choose(0);
          S.hardDrop(); steps.shift();
        }
        wait += 1 / P.rate;
      }
    }
    S.update(dt); t += dt;
  }
  const r = S.lastResult || {};
  return { won: !!r.won, reason: r.won ? 'won' : (G.lostReason || (t >= 1500 ? 'time' : 'stack')), pieces: G.locks, time: Math.round(G.time || t) };
}

// Greedy Armory choice: the slot whose piece rests best on the board after this placement.
function pickSlot(S, G, plan) {
  const snap = snapshot(G);
  for (const [gx, gy] of cells(plan.m, G.piece.x, plan.y)) if (gy >= 0 && gy < TOT && gx >= 0 && gx < COLS) snap.occ[gy][gx] = true;
  let bestI = 0, bestV = -Infinity;
  for (let i = 0; i < 2; i++) {
    const m = S.window.__matOf ? S.window.__matOf(G.armory[i]) : null; if (!m) return 0;
    for (const c of placements(snap, m, S.rotMat, 6, 24, TOT, false)) { const v = evaluate(snap, c.m, c.x, c.y, G); if (v > bestV) { bestV = v; bestI = i; } }
  }
  return bestI;
}

module.exports = { play, PLAYERS };
