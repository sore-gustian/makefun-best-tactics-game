// Emberfall Tactics — an original turn-based tactics game.
// Vanilla JS + canvas, no libraries, no network. Four heroes (knight,
// archer, mage, healer) fight three battles of rising difficulty on a
// grid with forest cover, hills and rivers. Mouse or keyboard.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const W = 1280, H = 720;
const COLS = 10, ROWS = 7, TILE = 74;
const BX = 36, BY = 108;                 // board origin
const PANEL_X = 800;

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rng() {                          // mulberry32, deterministic
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
const tileCX = x => BX + x * TILE + TILE / 2;
const tileCY = y => BY + y * TILE + TILE / 2;

// ---------------------------------------------------------------- data
// Terrain: . plain, F forest (cost 2, cover), H hill (cost 2, high ground),
// ~ water (impassable).
const TERRAIN = {
  '.': { name: 'Plain', cost: 1 },
  'F': { name: 'Forest', cost: 2, cover: 3 },
  'H': { name: 'Hill', cost: 2, high: 2 },
  '~': { name: 'River', cost: 99 },
};

const CLASSES = {
  knight: { name: 'Knight', hp: 36, move: 3, atk: 11, def: 4, minR: 1, maxR: 1, color: '#e8b64c', dark: '#8a5a1e',
    special: 'Bulwark', specialDesc: '+5 DEF until next turn', blurb: 'Armoured wall of the squad.' },
  archer: { name: 'Archer', hp: 23, move: 3, atk: 10, def: 1, minR: 2, maxR: 3, color: '#7ec850', dark: '#3d6b24',
    special: 'Volley', specialDesc: 'Rain arrows: 7 dmg, splash', blurb: 'Deadly at range, fragile up close.' },
  mage:   { name: 'Mage', hp: 21, move: 2, atk: 13, def: 0, minR: 1, maxR: 2, color: '#b07fe8', dark: '#5e3a8a',
    special: 'Fireball', specialDesc: '9 dmg to a 3x3 area', blurb: 'Glass cannon of ember and ash.' },
  healer: { name: 'Healer', hp: 24, move: 3, atk: 6, def: 1, minR: 1, maxR: 2, color: '#f2e3c6', dark: '#a8895a', heal: 12,
    special: 'Radiance', specialDesc: 'Heal nearby allies for 7', blurb: 'Keeps the squad standing.' },
  grunt:  { name: 'Ash Grunt', hp: 20, move: 3, atk: 8, def: 1, minR: 1, maxR: 1, color: '#c65a4a', dark: '#6e2a20' },
  brute:  { name: 'Ash Brute', hp: 34, move: 2, atk: 12, def: 3, minR: 1, maxR: 1, color: '#a83e32', dark: '#571d16' },
  stalker:{ name: 'Stalker', hp: 18, move: 3, atk: 9, def: 0, minR: 2, maxR: 3, color: '#d08a4a', dark: '#7a4a1e' },
  hexer:  { name: 'Hexer', hp: 17, move: 2, atk: 12, def: 0, minR: 1, maxR: 2, color: '#8a4ad0', dark: '#46206e' },
  warlord:{ name: 'Warlord Vex', hp: 52, move: 3, atk: 14, def: 4, minR: 1, maxR: 1, color: '#e03a2e', dark: '#6e140e', boss: true },
};

const BATTLES = [
  { name: 'Battle I — Ember Ford', objective: 'Defeat every ash raider',
    map: ['..........', '..F....F..', '..F..~~...', '.H...~~.F.', '.....~~...', '..F....H..', '..........'],
    heroes: [[1, 3], [0, 2], [0, 4], [1, 5]],
    foes: [['grunt', 8, 2], ['grunt', 8, 4], ['stalker', 9, 3], ['grunt', 7, 5]] },
  { name: 'Battle II — The Sunken Grove', objective: 'Break the grove ambush',
    map: ['.F......F.', '.F..HH..F.', '....HH....', '..F....F..', '.~~....~~.', '.~~.FF.~~.', '..........'],
    heroes: [[1, 6], [0, 5], [2, 6], [0, 6]],
    foes: [['brute', 8, 1], ['grunt', 6, 2], ['stalker', 9, 3], ['hexer', 8, 4], ['grunt', 5, 1], ['stalker', 4, 0]] },
  { name: 'Battle III — Vex at the Gate', objective: 'Slay Warlord Vex and his guard',
    map: ['....~~....', '.F..~~..F.', '.F..~~....', '..HH..HH..', '....~~....', '.F..~~..F.', '....~~....'],
    heroes: [[1, 3], [0, 2], [0, 4], [1, 5]],
    foes: [['warlord', 8, 3], ['brute', 7, 2], ['brute', 7, 4], ['hexer', 9, 1], ['stalker', 9, 5], ['grunt', 6, 3]] },
];

let uid = 1;
function makeUnit(cls, team, x, y, level = 1) {
  const c = CLASSES[cls];
  const hp = c.hp + (level - 1) * 4;
  return { id: uid++, cls, team, x, y, px: tileCX(x), py: tileCY(y), hp, maxHp: hp,
    atk: c.atk + (level - 1), def: c.def, move: c.move, minR: c.minR, maxR: c.maxR,
    acted: false, moved: false, cooldown: 0, guard: 0, level, flash: 0, lunge: 0, lungeDir: [0, 0], bob: rng() * 6.28 };
}

// ---------------------------------------------------------------- state
const G = {
  screen: 'title',        // title | battle | victory | defeat | campaign
  battle: 0, turn: 1, phase: 'player',   // player | enemy | anim
  units: [], terrain: [], selected: null, cursor: { x: 1, y: 3 },
  reachable: new Map(), targets: [], specialMode: false,
  particles: [], floaters: [], projectiles: [], log: [],
  banner: null, shake: 0, time: 0, anim: null, enemyQueue: [],
  kills: 0, heroesLost: 0, muted: false, hover: null, stars: 0,
};

function terrainAt(x, y) { return TERRAIN[G.terrain[y][x]]; }
function unitAt(x, y) { return G.units.find(u => u.hp > 0 && u.x === x && u.y === y); }
function living(team) { return G.units.filter(u => u.hp > 0 && u.team === team); }
function say(msg) { statusEl.textContent = msg; }
function addLog(msg) { G.log.unshift(msg); G.log = G.log.slice(0, 5); }

function startBattle(idx, heroLevels) {
  const b = BATTLES[idx];
  G.battle = idx; G.turn = 1; G.phase = 'player'; G.screen = 'battle';
  G.terrain = b.map.map(r => r.split(''));
  G.units = []; G.selected = null; G.targets = []; G.reachable.clear();
  G.particles = []; G.floaters = []; G.projectiles = []; G.log = [];
  const order = ['knight', 'archer', 'mage', 'healer'];
  order.forEach((cls, i) => {
    const lv = heroLevels ? heroLevels[i] : 1;
    G.units.push(makeUnit(cls, 'player', b.heroes[i][0], b.heroes[i][1], lv));
  });
  for (const [cls, x, y] of b.foes) G.units.push(makeUnit(cls, 'enemy', x, y, idx + 1));
  G.cursor = { x: b.heroes[0][0], y: b.heroes[0][1] };
  showBanner(b.name, b.objective);
  addLog(b.objective + '.');
  say(b.name + '. ' + b.objective);
}

function showBanner(title, sub) { G.banner = { title, sub: sub || '', t: 0 }; }

// ------------------------------------------------------------- movement
// Dijkstra over terrain costs; enemies block, allies can be passed through.
function computeReachable(u) {
  const seen = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, from: null }]]);
  const queue = [{ x: u.x, y: u.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const t = terrainAt(nx, ny);
      if (t.cost > 9) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.team !== u.team) continue;
      const cost = cur.cost + t.cost;
      if (cost > u.move) continue;
      const k = key(nx, ny);
      if (!seen.has(k) || cost < seen.get(k).cost) {
        seen.set(k, { x: nx, y: ny, cost, from: key(cur.x, cur.y) });
        queue.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Cannot stop on an occupied tile (other than own start).
  for (const [k, v] of [...seen]) {
    const occ = unitAt(v.x, v.y);
    if (occ && occ !== u) seen.delete(k);
  }
  return seen;
}

function pathTo(reach, x, y) {
  const path = []; let k = key(x, y);
  while (k) { const node = reach.get(k); if (!node) break; path.unshift({ x: node.x, y: node.y }); k = node.from; }
  return path;
}

// Attack range from a position; hills extend ranged reach by 1.
function rangeBand(u, x, y) {
  const high = terrainAt(x, y).high && u.maxR > 1 ? 1 : 0;
  return [u.minR, u.maxR + high];
}
function targetsFrom(u, x, y) {
  const [lo, hi] = rangeBand(u, x, y);
  const foes = living(u.team === 'player' ? 'enemy' : 'player')
    .filter(t => { const d = dist({ x, y }, t); return d >= lo && d <= hi; });
  if (u.cls === 'healer') {
    const allies = living('player').filter(t => t !== u && t.hp < t.maxHp && dist({ x, y }, t) <= 2);
    return foes.concat(allies.map(t => Object.assign(t, {})));
  }
  return foes;
}
function isHealTarget(u, t) { return u.cls === 'healer' && t.team === 'player'; }

// ---------------------------------------------------------------- audio
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur, type = 'sine', vol = 0.12, slide = 0, delay = 0) {
  if (G.muted || SHOT) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, vol = 0.1, freq = 800, delay = 0) {
  if (G.muted || SHOT) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination); src.start(t0);
}
const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  move: () => noise(0.12, 0.04, 400),
  sword: () => { noise(0.16, 0.14, 2400); tone(180, 0.12, 'square', 0.05, -90); },
  bow: () => { noise(0.1, 0.08, 3200); tone(900, 0.14, 'sine', 0.05, -500); },
  magic: () => { tone(320, 0.3, 'sawtooth', 0.06, 700); noise(0.3, 0.1, 900); },
  heal: () => { tone(880, 0.25, 'sine', 0.07); tone(1320, 0.35, 'sine', 0.06, 0, 0.09); },
  hurt: () => tone(140, 0.16, 'square', 0.08, -60),
  die: () => { tone(300, 0.5, 'triangle', 0.1, -240); noise(0.4, 0.08, 500); },
  turn: () => { tone(523, 0.14, 'triangle', 0.08); tone(784, 0.2, 'triangle', 0.08, 0, 0.11); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.09, 0, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.09, 0, i * 0.16)),
};

// --------------------------------------------------------------- effects
function burst(px, py, colors, n = 16, speed = 130, life = 0.55, size = 4, grav = 260) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = speed * (0.3 + rng() * 0.9);
    G.particles.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: life * (0.6 + rng() * 0.8), max: life, color: colors[ri(0, colors.length - 1)],
      size: size * (0.6 + rng() * 0.9), grav });
  }
}
function floater(px, py, text, color, big = false) {
  G.floaters.push({ x: px, y: py, text, color, t: 0, big });
}

// --------------------------------------------------------------- combat
function damageCalc(att, def) {
  let dmg = att.atk - (def.def + def.guard) + ri(-2, 2);
  if (terrainAt(att.x, att.y).high) dmg += 2;                 // high ground
  if (terrainAt(def.x, def.y).cover) dmg -= terrainAt(def.x, def.y).cover;
  const crit = rng() < 0.1;
  if (crit) dmg = Math.round(dmg * 1.6);
  return { dmg: Math.max(1, dmg), crit };
}

function applyDamage(att, def, amount, crit, label) {
  def.hp -= amount; def.flash = 0.25;
  floater(def.px, def.py - 44, (crit ? 'CRIT ' : '') + '-' + amount, crit ? '#ffd94a' : '#ff7a5c', crit);
  burst(def.px, def.py - 10, ['#ff9a5c', '#e84a30', '#ffd94a'], crit ? 26 : 15);
  addLog(`${CLASSES[att.cls].name} hits ${CLASSES[def.cls].name} for ${amount}${label || ''}.`);
  if (def.hp <= 0) {
    def.hp = 0;
    burst(def.px, def.py - 12, ['#ffffff', CLASSES[def.cls].color, '#888'], 34, 170, 0.8, 5);
    floater(def.px, def.py - 70, 'FALLEN', '#ffffff', true);
    addLog(CLASSES[def.cls].name + ' has fallen!');
    sfx.die(); G.shake = Math.max(G.shake, 5);
    if (def.team === 'enemy') G.kills++; else G.heroesLost++;
  } else sfx.hurt();
}

// Animated attack: lunge (melee) or projectile (ranged), then resolve.
function performAttack(att, def, done) {
  const ranged = dist(att, def) > 1;
  att.lungeDir = [Math.sign(def.x - att.x), Math.sign(def.y - att.y)];
  if (ranged) {
    if (att.cls === 'mage' || att.cls === 'hexer') sfx.magic(); else sfx.bow();
    G.projectiles.push({ x: att.px, y: att.py - 26, tx: def.px, ty: def.py - 18, t: 0,
      kind: (att.cls === 'mage' || att.cls === 'hexer') ? 'ember' : 'arrow',
      onHit: () => resolveHit(att, def, done) });
    G.anim = { kind: 'wait', t: 0.42, done: null };
  } else {
    att.lunge = 1; sfx.sword();
    G.anim = { kind: 'wait', t: 0.3, done: () => resolveHit(att, def, done) };
  }
}

function resolveHit(att, def, done) {
  const { dmg, crit } = damageCalc(att, def);
  applyDamage(att, def, dmg, crit);
  // Counterattack if the defender survives and the attacker is in its band.
  const [lo, hi] = rangeBand(def, def.x, def.y);
  const d = dist(att, def);
  if (def.hp > 0 && d >= lo && d <= hi && def.cls !== 'healer') {
    G.anim = { kind: 'wait', t: 0.38, done: () => {
      if (att.hp <= 0) { done && done(); return; }
      def.lungeDir = [Math.sign(att.x - def.x), Math.sign(att.y - def.y)];
      def.lunge = 1;
      const back = Math.max(1, Math.round(damageCalc(def, att).dmg * 0.55));
      applyDamage(def, att, back, false, ' (counter)');
      G.anim = { kind: 'wait', t: 0.35, done };
    } };
  } else {
    G.anim = { kind: 'wait', t: 0.4, done };
  }
}

function performHeal(healer, ally, done) {
  sfx.heal();
  const amount = Math.min(CLASSES.healer.heal, ally.maxHp - ally.hp);
  ally.hp += amount;
  floater(ally.px, ally.py - 44, '+' + amount, '#8fe88f', true);
  burst(ally.px, ally.py - 16, ['#aef0ae', '#ffffff', '#ffe9a8'], 20, 70, 0.8, 4, -140);
  addLog(`Healer restores ${amount} HP to ${CLASSES[ally.cls].name}.`);
  G.anim = { kind: 'wait', t: 0.5, done };
}

// Special abilities (cooldown 3 turns).
function performSpecial(u, tx, ty, done) {
  u.cooldown = 3;
  if (u.cls === 'knight') {
    u.guard = 5; sfx.turn();
    floater(u.px, u.py - 48, 'BULWARK +5 DEF', '#ffd94a', true);
    burst(u.px, u.py - 14, ['#ffd94a', '#ffffff'], 22, 90, 0.7, 4, -80);
    addLog('Knight raises Bulwark.');
    G.anim = { kind: 'wait', t: 0.5, done };
  } else if (u.cls === 'healer') {
    sfx.heal();
    for (const ally of living('player')) {
      if (dist(u, ally) <= 2 && ally.hp < ally.maxHp) {
        const amount = Math.min(7, ally.maxHp - ally.hp);
        ally.hp += amount;
        floater(ally.px, ally.py - 44, '+' + amount, '#8fe88f');
        burst(ally.px, ally.py - 16, ['#aef0ae', '#ffffff'], 14, 60, 0.8, 4, -140);
      }
    }
    floater(u.px, u.py - 52, 'RADIANCE', '#ffe9a8', true);
    addLog('Healer casts Radiance.');
    G.anim = { kind: 'wait', t: 0.6, done };
  } else {
    // Archer Volley / Mage Fireball: area damage centred on the target tile.
    const power = u.cls === 'mage' ? 9 : 7;
    sfx.magic(); G.shake = Math.max(G.shake, 6);
    G.projectiles.push({ x: u.px, y: u.py - 30, tx: tileCX(tx), ty: tileCY(ty), t: 0, kind: 'ember',
      onHit: () => {
        burst(tileCX(tx), tileCY(ty), ['#ffb84a', '#ff6a30', '#ffe9a8', '#c63a20'], 46, 230, 0.75, 6);
        floater(tileCX(tx), tileCY(ty) - 52, CLASSES[u.cls].special.toUpperCase() + '!', '#ffb84a', true);
        for (const foe of living('enemy')) {
          if (Math.abs(foe.x - tx) <= 1 && Math.abs(foe.y - ty) <= 1) {
            const dmg = Math.max(1, power - foe.def + ri(-1, 1));
            applyDamage(u, foe, dmg, false, ' (' + CLASSES[u.cls].special + ')');
          }
        }
        G.anim = { kind: 'wait', t: 0.55, done };
      } });
    G.anim = { kind: 'wait', t: 0.45, done: null };
  }
}

// ----------------------------------------------------------- turn flow
function checkEnd() {
  if (G.screen !== 'battle') return true;
  if (living('enemy').length === 0) {
    const alive = living('player').length;
    G.stars = 1 + (alive >= 4 ? 1 : 0) + (G.turn <= 6 ? 1 : 0);
    G.screen = G.battle >= BATTLES.length - 1 ? 'campaign' : 'victory';
    sfx.win();
    for (let i = 0; i < 5; i++) burst(200 + i * 220, 180 + (i % 2) * 90, ['#ffd94a', '#7ec850', '#b07fe8', '#ffffff'], 30, 200, 1.1, 5);
    say('Victory in ' + G.turn + ' turns.');
    return true;
  }
  if (living('player').length === 0) {
    G.screen = 'defeat'; sfx.lose(); say('Defeat. The squad has fallen.');
    return true;
  }
  return false;
}

function finishUnitAction(u) {
  u.acted = true;
  if (G.selected === u) deselect();
  if (checkEnd()) return;
  if (G.phase === 'player' && living('player').every(p => p.acted)) endPlayerTurn();
}

function select(u) {
  G.selected = u; G.specialMode = false;
  G.reachable = u.moved ? new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, from: null }]]) : computeReachable(u);
  G.targets = targetsFrom(u, u.x, u.y);
  G.cursor = { x: u.x, y: u.y };
  sfx.select();
  say(CLASSES[u.cls].name + ' selected. Blue tiles: move. Red rings: attack.');
}
function deselect() {
  G.selected = null; G.targets = []; G.reachable.clear(); G.specialMode = false;
}

// Move along a path with animation, then refresh targets.
function moveUnit(u, path, done) {
  if (path.length <= 1) { done && done(); return; }
  sfx.move();
  G.anim = { kind: 'move', unit: u, path: path.slice(1), seg: 0, t: 0, done };
}

function playerActOnTile(x, y) {
  const u = G.selected;
  if (!u || G.phase !== 'player' || G.anim) return;
  // Special targeting: click a tile within range 3 (archer/mage).
  if (G.specialMode) {
    if (dist(u, { x, y }) <= 3 && dist(u, { x, y }) >= 1) {
      G.specialMode = false;
      performSpecial(u, x, y, () => finishUnitAction(u));
    } else { G.specialMode = false; }
    return;
  }
  const target = G.targets.find(t => t.x === x && t.y === y);
  if (target) {
    if (isHealTarget(u, target)) performHeal(u, target, () => finishUnitAction(u));
    else performAttack(u, target, () => finishUnitAction(u));
    return;
  }
  if (!u.moved && G.reachable.has(key(x, y)) && !(x === u.x && y === u.y)) {
    const path = pathTo(G.reachable, x, y);
    u.moved = true;
    deselectKeep(u);
    moveUnit(u, path, () => {
      u.x = x; u.y = y; u.px = tileCX(x); u.py = tileCY(y);
      if (!checkEnd()) select(u);   // now choose attack / wait
    });
    return;
  }
  if (x === u.x && y === u.y) { finishUnitAction(u); addLog(CLASSES[u.cls].name + ' waits.'); }
}
function deselectKeep(u) { G.targets = []; G.reachable.clear(); }

function endPlayerTurn() {
  if (G.phase !== 'player' || checkEnd()) return;
  deselect();
  G.phase = 'enemy';
  showBanner('Enemy Turn', 'The ash horde moves…');
  sfx.turn();
  G.enemyQueue = living('enemy').slice();
  G.anim = { kind: 'wait', t: 0.85, done: nextEnemy };
}

function startPlayerTurn() {
  G.turn++; G.phase = 'player';
  for (const p of living('player')) { p.acted = false; p.moved = false; p.guard = 0; if (p.cooldown > 0) p.cooldown--; }
  for (const e of living('enemy')) if (e.cooldown > 0) e.cooldown--;
  showBanner('Turn ' + G.turn, 'Your move, commander');
  sfx.turn();
  say('Turn ' + G.turn + '. Your move.');
}

// --------------------------------------------------------------- enemy AI
// Score every reachable tile: best attack from there (damage + kill bonus,
// prefer soft targets), minus danger from heroes who could hit back.
function enemyPlan(u) {
  const reach = computeReachable(u);
  const heroes = living('player');
  let best = null;
  for (const tile of reach.values()) {
    const [lo, hi] = rangeBand(u, tile.x, tile.y);
    let score = -Math.min(...heroes.map(h => dist(tile, h))) * 2.2;
    if (terrainAt(tile.x, tile.y).cover) score += 3;
    if (terrainAt(tile.x, tile.y).high) score += 2;
    let target = null;
    for (const h of heroes) {
      const d = dist(tile, h);
      if (d < lo || d > hi) continue;
      let dmg = Math.max(1, u.atk - (h.def + h.guard));
      if (terrainAt(tile.x, tile.y).high) dmg += 2;
      if (terrainAt(h.x, h.y).cover) dmg -= 3;
      let s = dmg * 3 + (dmg >= h.hp ? 60 : 0) + (h.cls === 'healer' ? 8 : 0) + (h.cls === 'mage' ? 5 : 0);
      // Danger: heroes in range of this tile next turn.
      for (const h2 of heroes) if (dist(tile, h2) <= h2.move + h2.maxR) s -= 2;
      if (!target || s > target.score) target = { unit: h, score: s };
    }
    if (target) score += 100 + target.score;
    score += rng() * 1.5;
    if (!best || score > best.score) best = { tile, target: target && target.unit, score };
  }
  return { reach, best };
}

function nextEnemy() {
  if (checkEnd()) return;
  const u = G.enemyQueue.shift();
  if (!u) { startPlayerTurn(); return; }
  if (u.hp <= 0) { nextEnemy(); return; }
  G.cursor = { x: u.x, y: u.y };
  const { reach, best } = enemyPlan(u);
  const path = pathTo(reach, best.tile.x, best.tile.y);
  moveUnit(u, path, () => {
    u.x = best.tile.x; u.y = best.tile.y; u.px = tileCX(u.x); u.py = tileCY(u.y);
    const target = best.target && best.target.hp > 0 ? best.target : null;
    if (target) {
      G.anim = { kind: 'wait', t: 0.25, done: () =>
        performAttack(u, target, () => { if (!checkEnd()) nextEnemy(); }) };
    } else {
      G.anim = { kind: 'wait', t: 0.22, done: () => { if (!checkEnd()) nextEnemy(); } };
    }
  });
}

// --------------------------------------------------------------- drawing
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
// Deterministic per-tile decoration hash.
function hash2(x, y) { let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2b1d16'); g.addColorStop(0.5, '#1d140f'); g.addColorStop(1, '#120c09');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Ember motes drifting up.
  for (let i = 0; i < 42; i++) {
    const x = (hash2(i, 7) * W + Math.sin(G.time * 0.4 + i) * 14) % W;
    const y = H - ((hash2(i, 13) * H + G.time * (9 + hash2(i, 3) * 16)) % H);
    ctx.globalAlpha = 0.16 + hash2(i, 5) * 0.3;
    ctx.fillStyle = '#ffb84a';
    ctx.beginPath(); ctx.arc(x, y, 1.4 + hash2(i, 9) * 2, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTile(x, y) {
  const px = BX + x * TILE, py = BY + y * TILE;
  const t = G.terrain[y][x];
  const alt = (x + y) % 2 === 0;
  if (t === '~') {
    ctx.fillStyle = alt ? '#2a5a7a' : '#26526f'; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(180,225,255,0.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 22 + Math.sin(G.time * 2 + x * 1.7 + i * 2.1) * 2.5;
      ctx.beginPath();
      ctx.moveTo(px + 8, wy);
      ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 8, wy);
      ctx.stroke();
    }
    return;
  }
  ctx.fillStyle = t === 'F' ? (alt ? '#33512e' : '#2e4a2a') : t === 'H' ? (alt ? '#7a6a44' : '#71613e') : (alt ? '#4a6b3a' : '#446335');
  ctx.fillRect(px, py, TILE, TILE);
  // Grass speckles / stones.
  for (let i = 0; i < 7; i++) {
    const sx = px + 6 + hash2(x * 9 + i, y * 7) * (TILE - 12);
    const sy = py + 6 + hash2(x * 5, y * 11 + i) * (TILE - 12);
    ctx.fillStyle = t === 'H' ? 'rgba(60,48,28,0.5)' : 'rgba(20,40,16,0.45)';
    ctx.fillRect(sx, sy, 3, 2);
  }
  if (t === 'H') {
    ctx.fillStyle = '#8a7a52';
    ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE - 14, 30, 13, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#9a8a62';
    ctx.beginPath(); ctx.ellipse(px + TILE / 2, py + TILE - 16, 21, 9, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.8)';
    text('▲', px + TILE - 11, py + 11, 13, 'rgba(255,240,200,0.85)', 'center');
  }
  if (t === 'F') {
    const trees = [[22, 46, 1], [48, 52, 1.15], [36, 30, 0.85]];
    for (const [tx, ty, s] of trees) {
      const cxp = px + tx, cyp = py + ty;
      ctx.fillStyle = '#4a3220'; ctx.fillRect(cxp - 2.5 * s, cyp - 6 * s, 5 * s, 9 * s);
      ctx.fillStyle = '#1f4423';
      for (let i = 0; i < 3; i++) {
        const wdt = (17 - i * 4) * s, yy = cyp - 6 * s - i * 10 * s;
        ctx.beginPath(); ctx.moveTo(cxp - wdt, yy); ctx.lineTo(cxp + wdt, yy); ctx.lineTo(cxp, yy - 15 * s); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(140,220,140,0.35)';
      ctx.beginPath(); ctx.arc(cxp - 4 * s, cyp - 26 * s, 3.4 * s, 0, 6.29); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawHighlights() {
  const u = G.selected;
  if (u && G.phase === 'player') {
    // Movement range (blue) — the heart of the tactics read.
    for (const tile of G.reachable.values()) {
      if (tile.x === u.x && tile.y === u.y) continue;
      const px = BX + tile.x * TILE, py = BY + tile.y * TILE;
      ctx.fillStyle = 'rgba(70,150,255,0.34)'; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(140,200,255,0.75)'; ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
    }
    // Attack range ring around the unit's band.
    const [lo, hi] = rangeBand(u, u.x, u.y);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const d = dist(u, { x, y });
      if (d < lo || d > hi) continue;
      const px = BX + x * TILE, py = BY + y * TILE;
      ctx.fillStyle = 'rgba(255,80,50,0.13)'; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
    }
    // Targets: pulsing red rings (green for heal).
    for (const t of G.targets) {
      const heal = isHealTarget(u, t);
      const pulse = 3 + Math.sin(G.time * 6) * 2;
      ctx.strokeStyle = heal ? '#8fe88f' : '#ff5040'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(t.px, t.py - 6, 27 + pulse, 0, 6.29); ctx.stroke();
      text(heal ? '+ HEAL' : 'ATTACK', t.px, t.py - 52, 13, heal ? '#8fe88f' : '#ff8a76', 'center');
    }
    if (G.specialMode) {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = dist(u, { x, y });
        if (d < 1 || d > 3) continue;
        const px = BX + x * TILE, py = BY + y * TILE;
        ctx.fillStyle = 'rgba(255,160,40,0.22)'; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      }
      text('Choose a target tile for ' + CLASSES[u.cls].special, BX + 370, BY - 18, 19, '#ffb84a', 'center');
    }
  }
  // Cursor.
  const cxp = BX + G.cursor.x * TILE, cyp = BY + G.cursor.y * TILE;
  ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 3;
  const c = 13, o = 4;
  for (const [sx, sy, dx, dy] of [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cxp + sx * TILE + dx * o, cyp + sy * TILE + dy * (o + c));
    ctx.lineTo(cxp + sx * TILE + dx * o, cyp + sy * TILE + dy * o);
    ctx.lineTo(cxp + sx * TILE + dx * (o + c), cyp + sy * TILE + dy * o);
    ctx.stroke();
  }
}

// A unit drawn from shapes: cloak/body, head, class gear. Team ring below.
function drawUnit(u) {
  if (u.hp <= 0) return;
  const c = CLASSES[u.cls];
  const bobY = Math.sin(G.time * 2.4 + u.bob) * 1.6;
  let px = u.px, py = u.py + bobY;
  if (u.lunge > 0) { px += u.lungeDir[0] * u.lunge * 20; py += u.lungeDir[1] * u.lunge * 14; }
  const boss = !!c.boss, s = boss ? 1.3 : 1;
  const dim = u.team === 'player' && u.acted && G.phase === 'player';

  // Team ring + shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(u.px, u.py + 24, 24 * s, 8, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = u.team === 'player' ? '#ffd94a' : '#ff5040';
  ctx.lineWidth = G.selected === u ? 4 : 2.5;
  ctx.beginPath(); ctx.ellipse(u.px, u.py + 24, 25 * s, 9, 0, 0, 6.29); ctx.stroke();
  if (G.selected === u) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(u.px, u.py + 24, 30 + Math.sin(G.time * 6) * 2, 11, 0, 0, 6.29); ctx.stroke();
  }

  ctx.save();
  ctx.translate(px, py); ctx.scale(s, s);
  if (dim) ctx.globalAlpha = 0.55;
  const flash = u.flash > 0;
  const body = flash ? '#ffffff' : c.color, dark = flash ? '#ffd0c0' : c.dark;

  // Cloak / robe.
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-15, 22); ctx.quadraticCurveTo(-17, -8, -8, -18);
  ctx.lineTo(8, -18); ctx.quadraticCurveTo(17, -8, 15, 22);
  ctx.quadraticCurveTo(0, 15, -15, 22); ctx.fill();
  // Torso.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-11, 20); ctx.quadraticCurveTo(-12, -6, -6, -16);
  ctx.lineTo(6, -16); ctx.quadraticCurveTo(12, -6, 11, 20);
  ctx.quadraticCurveTo(0, 14, -11, 20); ctx.fill();
  // Belt.
  ctx.fillStyle = 'rgba(40,24,12,0.85)'; ctx.fillRect(-10, 6, 20, 4);
  // Head.
  ctx.fillStyle = flash ? '#fff' : (u.team === 'enemy' ? '#c9a184' : '#f0c8a0');
  ctx.beginPath(); ctx.arc(0, -24, 9, 0, 6.29); ctx.fill();
  // Eyes.
  ctx.fillStyle = u.team === 'enemy' ? '#ff3a2a' : '#2a1a10';
  ctx.fillRect(-4.5, -25.5, 2.6, 2.6); ctx.fillRect(2, -25.5, 2.6, 2.6);

  if (u.cls === 'knight' || u.cls === 'brute' || u.cls === 'warlord' || u.cls === 'grunt') {
    // Helm + plume / horns.
    ctx.fillStyle = flash ? '#fff' : (u.team === 'player' ? '#cfd6de' : '#4a3a34');
    ctx.beginPath(); ctx.arc(0, -26, 10, Math.PI, 0); ctx.fill();
    ctx.fillRect(-10, -27, 20, 3);
    if (u.team === 'player') {
      ctx.fillStyle = '#e84a30';
      ctx.beginPath(); ctx.moveTo(-2, -36); ctx.quadraticCurveTo(12, -42, 14, -30); ctx.quadraticCurveTo(6, -33, 2, -32); ctx.fill();
    } else {
      ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = 3.4;
      for (const sd of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(sd * 8, -31);
        ctx.quadraticCurveTo(sd * 17, -36, sd * 16, -25); ctx.stroke();
      }
    }
    // Shield.
    ctx.fillStyle = flash ? '#fff' : dark;
    ctx.beginPath();
    ctx.moveTo(-21, -12); ctx.lineTo(-9, -12); ctx.lineTo(-9, 6);
    ctx.quadraticCurveTo(-15, 14, -21, 6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,233,168,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Sword / axe.
    ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(13, 2); ctx.lineTo(25, -22); ctx.stroke();
    ctx.strokeStyle = '#6a4a26'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(10, 6); ctx.lineTo(14, -1); ctx.stroke();
    if (u.guard > 0) {
      ctx.strokeStyle = 'rgba(255,217,74,0.9)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, -6, 27, 0, 6.29); ctx.stroke();
    }
  } else if (u.cls === 'archer' || u.cls === 'stalker') {
    // Hood.
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, -25, 11.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-11, -25); ctx.lineTo(0, -42); ctx.lineTo(11, -25); ctx.closePath(); ctx.fill();
    // Bow.
    ctx.strokeStyle = '#7a5228'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(15, -6, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.2;
    const bx = 15 + Math.cos(1.25) * 17, by = Math.sin(1.25) * 17;
    ctx.beginPath(); ctx.moveTo(bx, -6 - by); ctx.lineTo(bx, -6 + by); ctx.stroke();
    // Quiver.
    ctx.fillStyle = '#6a4a26'; ctx.save(); ctx.rotate(0.5); ctx.fillRect(-16, -18, 6, 18); ctx.restore();
  } else if (u.cls === 'mage' || u.cls === 'hexer') {
    // Pointed hat.
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-13, -29); ctx.lineTo(13, -29); ctx.lineTo(3, -52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = body; ctx.fillRect(-13, -31, 26, 4);
    // Staff + orb.
    ctx.strokeStyle = '#6a4a26'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(16, 18); ctx.lineTo(19, -30); ctx.stroke();
    const glow = 0.6 + Math.sin(G.time * 5 + u.bob) * 0.4;
    ctx.fillStyle = u.cls === 'mage' ? `rgba(255,150,60,${glow})` : `rgba(190,110,255,${glow})`;
    ctx.beginPath(); ctx.arc(19, -35, 7, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff2d8';
    ctx.beginPath(); ctx.arc(19, -35, 3, 0, 6.29); ctx.fill();
    // Beard / veil.
    ctx.fillStyle = u.cls === 'mage' ? '#e8e0d0' : '#3a2440';
    ctx.beginPath(); ctx.moveTo(-7, -19); ctx.lineTo(7, -19); ctx.lineTo(0, -4); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'healer') {
    // Circlet + cross emblem + staff.
    ctx.strokeStyle = '#ffd94a'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(0, -27, 9.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = '#e84a30';
    ctx.fillRect(-2, -12, 4, 13); ctx.fillRect(-6.5, -8, 13, 4);
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(16, 18); ctx.lineTo(18, -26); ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(16.5, -34, 3, 11); ctx.fillRect(12.5, -30, 11, 3);
  }
  ctx.restore();

  // Name + HP bar.
  const bw = boss ? 62 : 52, bx = u.px - bw / 2, by = u.py + 36;
  ctx.fillStyle = 'rgba(10,6,4,0.72)'; rr(bx - 2, by - 13, bw + 4, 22, 5); ctx.fill();
  text(CLASSES[u.cls].name, u.px, by - 6, boss ? 12 : 11, u.team === 'player' ? '#ffe9a8' : '#ffb0a0', 'center');
  ctx.fillStyle = '#3a1512'; ctx.fillRect(bx, by + 1, bw, 6);
  const frac = u.hp / u.maxHp;
  ctx.fillStyle = frac > 0.5 ? '#6fce4e' : frac > 0.25 ? '#ffb84a' : '#ff5040';
  ctx.fillRect(bx, by + 1, bw * frac, 6);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(bx, by + 1, bw, 6);
  text(u.hp + '', u.px, by + 4, 9, '#ffffff', 'center');
}

const buttons = [];
function button(id, x, y, w, h, label, opts = {}) {
  buttons.push({ id, x, y, w, h, disabled: !!opts.disabled });
  const hover = G.hover && G.hover.x >= x && G.hover.x <= x + w && G.hover.y >= y && G.hover.y <= y + h;
  ctx.fillStyle = opts.disabled ? '#3a322a' : hover ? (opts.color || '#a86a28') : (opts.color || '#7a4e1e');
  rr(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#554a3e' : '#ffd94a'; ctx.lineWidth = 1.8; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 18, opts.disabled ? '#998a76' : '#fff2d8', 'center');
}

function drawPanel() {
  const x = PANEL_X, w = W - PANEL_X - 28;
  ctx.fillStyle = 'rgba(26,18,12,0.92)'; rr(x, 92, w, 540, 14); ctx.fill();
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2; ctx.stroke();
  const b = BATTLES[G.battle];
  text(b.name, x + 20, 122, 21, '#ffd94a');
  text('Turn ' + G.turn + '  ·  ' + (G.phase === 'player' ? 'Your phase' : 'Enemy phase'), x + 20, 150, 16, '#e8dcc4');
  text('Heroes ' + living('player').length + '   Enemies ' + living('enemy').length, x + 20, 174, 15, '#c9b896');

  // Squad / enemy roster with HP.
  let ry = 200;
  for (const u of G.units.filter(u => u.hp > 0)) {
    const c = CLASSES[u.cls];
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(x + 28, ry, 7, 0, 6.29); ctx.fill();
    text(c.name + (u.team === 'player' && u.acted ? '  (done)' : ''), x + 44, ry, 15,
      u.team === 'player' ? '#f2e3c6' : '#ffb0a0');
    const bw = 108, bx = x + w - bw - 18;
    ctx.fillStyle = '#3a1512'; ctx.fillRect(bx, ry - 5, bw, 10);
    ctx.fillStyle = u.hp / u.maxHp > 0.4 ? '#6fce4e' : '#ff5040';
    ctx.fillRect(bx, ry - 5, bw * (u.hp / u.maxHp), 10);
    text(u.hp + '/' + u.maxHp, bx + bw / 2, ry, 11, '#fff', 'center');
    ry += 21;
    if (ry > 420) break;
  }

  // Selected / cursor unit card.
  const focus = G.selected || unitAt(G.cursor.x, G.cursor.y);
  const cy = 442;
  ctx.fillStyle = 'rgba(255,233,168,0.07)'; rr(x + 14, cy, w - 28, 104, 10); ctx.fill();
  if (focus) {
    const c = CLASSES[focus.cls];
    text(c.name + '  Lv' + focus.level, x + 28, cy + 22, 19, '#ffe9a8');
    text(`HP ${focus.hp}/${focus.maxHp}   ATK ${focus.atk}   DEF ${focus.def + focus.guard}   MOV ${focus.move}   RNG ${focus.minR}-${focus.maxR}`,
      x + 28, cy + 48, 15, '#e8dcc4');
    const t = terrainAt(focus.x, focus.y);
    text('On: ' + t.name + (t.cover ? ' (cover -3 dmg)' : t.high ? ' (high ground +2)' : ''), x + 28, cy + 72, 14, '#c9b896');
    if (c.special) text('Special [F]: ' + c.special + ' — ' + c.specialDesc +
      (focus.cooldown > 0 ? `  (ready in ${focus.cooldown})` : '  (READY)'), x + 28, cy + 92, 13.5, focus.cooldown > 0 ? '#998a76' : '#ffb84a');
  } else {
    const t = terrainAt(G.cursor.x, G.cursor.y);
    text(t.name, x + 28, cy + 24, 19, '#ffe9a8');
    text(t.name === 'Forest' ? 'Costs 2 to enter. Cover: -3 damage taken.'
      : t.name === 'Hill' ? 'Costs 2. +2 damage, +1 ranged reach.'
      : t.name === 'River' ? 'Impassable. Archers shoot over it.'
      : 'Open ground. No bonus.', x + 28, cy + 52, 14.5, '#e8dcc4');
    text('Click a hero to command them.', x + 28, cy + 80, 14.5, '#c9b896');
  }

  // Action buttons.
  const u = G.selected;
  const canSpecial = u && G.phase === 'player' && u.cooldown === 0 && !G.anim;
  button('special', x + 14, 558, 196, 44, u ? 'Special: ' + CLASSES[u.cls].special : 'Special [F]', { disabled: !canSpecial, size: 16 });
  button('endturn', x + w - 210, 558, 196, 44, 'End Turn [E]', { disabled: G.phase !== 'player' || !!G.anim, color: '#8a3a24' });

  // Battle log.
  let ly = 622;
  for (const line of G.log.slice(0, 2)) { text(line, x + 20, ly, 13.5, '#a89474', 'left', 'normal'); ly += 0; break; }
}

function drawTopBar() {
  text('EMBERFALL TACTICS', 36, 40, 34, '#ffd94a');
  text('Four heroes. Three battles. One ember-lit ford.', 38, 72, 16, '#c9b896', 'left', 'normal');
  const b = BATTLES[G.battle];
  ctx.fillStyle = 'rgba(26,18,12,0.85)'; rr(560, 18, 216, 54, 10); ctx.fill();
  ctx.strokeStyle = '#8a6a3a'; ctx.stroke();
  text(G.phase === 'player' ? 'YOUR TURN' : 'ENEMY TURN', 668, 38, 19, G.phase === 'player' ? '#8fe88f' : '#ff8a76', 'center');
  text(b.objective, 668, 60, 12.5, '#c9b896', 'center', 'normal');
  text('[M] sound ' + (G.muted ? 'off' : 'on'), 1244, 36, 14, '#998a76', 'right', 'normal');
}

function drawHints() {
  ctx.fillStyle = 'rgba(18,12,8,0.9)'; rr(36, 646, 740, 52, 10); ctx.fill();
  ctx.strokeStyle = '#55402a'; ctx.stroke();
  text('Click hero → blue tiles move → red ring attacks.  [Tab] next hero  [F] special  [E] end turn  [Esc] cancel',
    406, 664, 15.5, '#e8dcc4', 'center', 'normal');
  text('Forest = cover · Hill = +damage & range · River blocks movement · Healers mend allies in range 2',
    406, 686, 13.5, '#a89474', 'center', 'normal');
}

function drawEffects() {
  for (const p of G.projectiles) {
    const t = p.t;
    const x = p.x + (p.tx - p.x) * t;
    const y = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * 46;
    if (p.kind === 'ember') {
      ctx.fillStyle = 'rgba(255,140,50,0.35)';
      ctx.beginPath(); ctx.arc(x, y, 15, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffb84a'; ctx.beginPath(); ctx.arc(x, y, 8, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#fff2d8'; ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 6.29); ctx.fill();
    } else {
      const ang = Math.atan2(p.ty - p.y - Math.cos(t * Math.PI) * 46, p.tx - p.x);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(11, 0); ctx.stroke();
      ctx.fillStyle = '#cfd6de';
      ctx.beginPath(); ctx.moveTo(11, -4); ctx.lineTo(18, 0); ctx.lineTo(11, 4); ctx.fill();
      ctx.fillStyle = '#e84a30'; ctx.fillRect(-15, -4, 5, 8);
      ctx.restore();
    }
  }
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of G.floaters) {
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    ctx.font = `bold ${f.big ? 27 : 21}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,10,4,0.85)';
    ctx.strokeText(f.text, f.x, f.y - f.t * 44);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - f.t * 44);
  }
  ctx.globalAlpha = 1;
}

function drawBanner() {
  if (!G.banner) return;
  const t = G.banner.t;
  const alpha = t < 0.25 ? t / 0.25 : t > 1.5 ? clamp((1.9 - t) / 0.4, 0, 1) : 1;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(16,10,6,0.82)'; ctx.fillRect(0, 292, W, 118);
  ctx.fillStyle = '#ffd94a'; ctx.fillRect(0, 292, W, 3); ctx.fillRect(0, 407, W, 3);
  text(G.banner.title, W / 2, 338, 44, '#ffe9a8', 'center');
  if (G.banner.sub) text(G.banner.sub, W / 2, 380, 20, '#e8dcc4', 'center', 'normal');
  ctx.globalAlpha = 1;
}

function drawBattle() {
  drawTopBar();
  // Board frame.
  ctx.fillStyle = '#241812'; rr(BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 20, 12); ctx.fill();
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.save();
  if (G.shake > 0) ctx.translate((rng() - 0.5) * G.shake, (rng() - 0.5) * G.shake);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y);
  drawHighlights();
  const sorted = G.units.filter(u => u.hp > 0).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(u);
  drawEffects();
  ctx.restore();
  drawPanel();
  drawHints();
  drawBanner();
}

function drawTitle() {
  // Backdrop: a staged battlefield behind the title.
  if (!G.units.length) startBattle(0);
  G.screen = 'title';
  drawBattle();
  ctx.fillStyle = 'rgba(14,9,6,0.78)'; ctx.fillRect(0, 0, W, H);
  text('EMBERFALL', W / 2, 168, 92, '#ffd94a', 'center');
  text('T A C T I C S', W / 2, 238, 54, '#ffe9a8', 'center');
  text('Four heroes hold the ford against the ash horde.', W / 2, 300, 22, '#e8dcc4', 'center', 'normal');
  text('Move on blue tiles · strike red rings · use forest, hills and specials', W / 2, 334, 18, '#c9b896', 'center', 'normal');
  const cards = [['knight', 'Bulwark'], ['archer', 'Volley'], ['mage', 'Fireball'], ['healer', 'Radiance']];
  cards.forEach(([cls], i) => {
    const c = CLASSES[cls], x = 268 + i * 196;
    ctx.fillStyle = 'rgba(36,24,16,0.95)'; rr(x - 84, 372, 168, 132, 12); ctx.fill();
    ctx.strokeStyle = c.color; ctx.lineWidth = 2; ctx.stroke();
    const fake = { cls, team: 'player', x: 0, y: 0, px: x, py: 424, hp: c.hp, maxHp: c.hp, acted: false, flash: 0, lunge: 0, lungeDir: [0, 0], bob: i, guard: 0 };
    drawUnit(fake);
    text(c.special, x, 492, 15, '#ffb84a', 'center');
  });
  button('start', W / 2 - 170, 540, 340, 62, 'BEGIN THE CAMPAIGN', { size: 22 });
  text('Mouse or keyboard · Tab cycles heroes · E ends turn · 3 battles', W / 2, 640, 16, '#a89474', 'center', 'normal');
}

function drawEndScreen() {
  drawBattle();
  ctx.fillStyle = 'rgba(14,9,6,0.8)'; ctx.fillRect(0, 0, W, H);
  const win = G.screen === 'victory' || G.screen === 'campaign';
  text(G.screen === 'campaign' ? 'THE FORD IS FREE' : win ? 'VICTORY' : 'DEFEAT', W / 2, 210, 76, win ? '#ffd94a' : '#ff8a76', 'center');
  if (win) {
    for (let i = 0; i < 3; i++) {
      text(i < G.stars ? '★' : '☆', W / 2 - 64 + i * 64, 292, 56, i < G.stars ? '#ffd94a' : '#66553e', 'center');
    }
    text(BATTLES[G.battle].name + ' won in ' + G.turn + ' turns · ' + living('player').length + ' heroes standing',
      W / 2, 352, 21, '#e8dcc4', 'center', 'normal');
  } else {
    text('The ash horde overruns the ford… this time.', W / 2, 300, 22, '#e8dcc4', 'center', 'normal');
  }
  text('Enemies felled: ' + G.kills + '   ·   Heroes lost: ' + G.heroesLost, W / 2, 398, 19, '#c9b896', 'center', 'normal');
  if (G.screen === 'victory') {
    text('Your heroes level up and march on.', W / 2, 440, 18, '#a89474', 'center', 'normal');
    button('next', W / 2 - 170, 482, 340, 60, 'NEXT BATTLE', { size: 22 });
  } else if (G.screen === 'campaign') {
    text('Warlord Vex is ash. The ember ford glows quiet again.', W / 2, 440, 18, '#a89474', 'center', 'normal');
    button('again', W / 2 - 170, 482, 340, 60, 'PLAY AGAIN', { size: 22 });
  } else {
    button('retry', W / 2 - 170, 482, 340, 60, 'RETRY BATTLE', { size: 22 });
  }
}

// ---------------------------------------------------------------- update
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  if (!SHOT) update(dt); else G.time += dt * 0.25;
  buttons.length = 0;
  drawBackground();
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'battle') drawBattle();
  else drawEndScreen();
  requestAnimationFrame(frame);
}

function update(dt) {
  G.time += dt;
  if (G.banner) { G.banner.t += dt; if (G.banner.t > 1.9) G.banner = null; }
  G.shake = Math.max(0, G.shake - dt * 22);
  for (const u of G.units) {
    u.flash = Math.max(0, u.flash - dt);
    u.lunge = Math.max(0, u.lunge - dt * 3.4);
  }
  G.particles = G.particles.filter(p => {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt;
    return p.life > 0;
  });
  G.floaters = G.floaters.filter(f => { f.t += dt; return f.t < 1.35; });
  for (const p of [...G.projectiles]) {
    p.t += dt * 2.6;
    if (p.kind === 'ember') burst(p.x + (p.tx - p.x) * p.t, p.y + (p.ty - p.y) * p.t - Math.sin(p.t * Math.PI) * 46,
      ['#ffb84a', '#ff6a30'], 2, 30, 0.3, 3, 60);
    if (p.t >= 1) { G.projectiles.splice(G.projectiles.indexOf(p), 1); p.onHit && p.onHit(); }
  }
  if (G.anim) {
    const a = G.anim;
    if (a.kind === 'wait') {
      a.t -= dt;
      if (a.t <= 0) { const done = a.done; G.anim = null; done && done(); }
    } else if (a.kind === 'move') {
      a.t += dt * 4.6;
      const u = a.unit;
      const from = a.seg === 0 ? { x: u.x, y: u.y } : a.path[a.seg - 1];
      const to = a.path[a.seg];
      if (!to) { const done = a.done; G.anim = null; done && done(); }
      else {
        const t = clamp(a.t, 0, 1);
        u.px = tileCX(from.x) + (tileCX(to.x) - tileCX(from.x)) * t;
        u.py = tileCY(from.y) + (tileCY(to.y) - tileCY(from.y)) * t - Math.sin(t * Math.PI) * 7;
        if (a.t >= 1) {
          a.seg++; a.t = 0;
          burst(u.px, u.py + 22, ['rgba(220,200,160,0.8)'], 4, 40, 0.35, 3, 40);
          if (a.seg >= a.path.length) { const done = a.done; G.anim = null; done && done(); }
        }
      }
    }
  }
}

// ----------------------------------------------------------------- input
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  const scale = Math.min(r.width / W, r.height / H);
  const ox = (r.width - W * scale) / 2, oy = (r.height - H * scale) / 2;
  return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale };
}
function tileFromPoint(p) {
  const x = Math.floor((p.x - BX) / TILE), y = Math.floor((p.y - BY) / TILE);
  return (x >= 0 && y >= 0 && x < COLS && y < ROWS) ? { x, y } : null;
}

function activateButton(id) {
  audio();
  if (id === 'start' || id === 'again') { G.kills = 0; G.heroesLost = 0; startBattle(0); }
  else if (id === 'next') {
    const levels = ['knight', 'archer', 'mage', 'healer'].map(cls => {
      const u = G.units.find(v => v.cls === cls); return (u ? u.level : 1) + 1;
    });
    startBattle(G.battle + 1, levels);
  }
  else if (id === 'retry') startBattle(G.battle);
  else if (id === 'endturn') endPlayerTurn();
  else if (id === 'special') useSpecial();
}

function useSpecial() {
  const u = G.selected;
  if (!u || G.phase !== 'player' || G.anim || u.cooldown > 0) return;
  if (u.cls === 'knight' || u.cls === 'healer') performSpecial(u, u.x, u.y, () => finishUnitAction(u));
  else { G.specialMode = !G.specialMode; say('Choose a tile for ' + CLASSES[u.cls].special + '.'); }
}

canvas.addEventListener('pointermove', e => {
  const p = toGame(e); G.hover = p;
  const t = tileFromPoint(p);
  if (t && G.screen === 'battle' && G.phase === 'player') G.cursor = t;
});
canvas.addEventListener('pointerdown', e => {
  audio();
  const p = toGame(e);
  for (const b of buttons) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      activateButton(b.id); return;
    }
  }
  if (G.screen !== 'battle' || G.phase !== 'player' || G.anim) return;
  const t = tileFromPoint(p);
  if (!t) return;
  G.cursor = t;
  const clicked = unitAt(t.x, t.y);
  if (G.selected) {
    // Clicking another ready hero switches selection (unless it's a target).
    if (clicked && clicked.team === 'player' && clicked !== G.selected && !clicked.acted &&
        !G.targets.includes(clicked) && !G.specialMode) { select(clicked); return; }
    playerActOnTile(t.x, t.y);
  } else if (clicked && clicked.team === 'player' && !clicked.acted) {
    select(clicked);
  }
});

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'm') { G.muted = !G.muted; return; }
  audio();
  if (G.screen === 'title' && (k === 'enter' || k === ' ')) { activateButton('start'); return; }
  if ((G.screen === 'victory' || G.screen === 'campaign' || G.screen === 'defeat') && (k === 'enter' || k === ' ')) {
    activateButton(G.screen === 'victory' ? 'next' : G.screen === 'campaign' ? 'again' : 'retry'); return;
  }
  if (G.screen !== 'battle') return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    G.cursor.x = clamp(G.cursor.x + moves[k][0], 0, COLS - 1);
    G.cursor.y = clamp(G.cursor.y + moves[k][1], 0, ROWS - 1);
    e.preventDefault(); return;
  }
  if (k === 'tab') {
    e.preventDefault();
    const ready = living('player').filter(u => !u.acted);
    if (ready.length) {
      const idx = G.selected ? ready.indexOf(G.selected) : -1;
      select(ready[(idx + 1) % ready.length]);
    }
    return;
  }
  if (G.phase !== 'player' || G.anim) return;
  if (k === 'e') endPlayerTurn();
  else if (k === 'f') useSpecial();
  else if (k === 'escape') deselect();
  else if (k === 'enter' || k === ' ') {
    e.preventDefault();
    const clicked = unitAt(G.cursor.x, G.cursor.y);
    if (G.selected) playerActOnTile(G.cursor.x, G.cursor.y);
    else if (clicked && clicked.team === 'player' && !clicked.acted) select(clicked);
  }
});

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  // Draw in logical 1280x720, letterboxed.
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------- deterministic shots
// ?shot=select|combat|enemy|victory stages a real mid-game moment so the
// screenshots show the core loop (ranges, combat, enemy phase, victory).
function stageShot() {
  startBattle(0);
  G.banner = null;
  const [knight, archer, mage, healer] = G.units;
  const foes = living('enemy');
  if (SHOT === 'select') {
    // Mid-battle: knight advanced, archer on the hill, foes closing in.
    Object.assign(knight, { x: 7, y: 3, px: tileCX(7), py: tileCY(3) });
    Object.assign(archer, { x: 4, y: 1, px: tileCX(4), py: tileCY(1) });
    Object.assign(mage, { x: 4, y: 4, px: tileCX(4), py: tileCY(4) });
    Object.assign(healer, { x: 3, y: 5, px: tileCX(3), py: tileCY(5), hp: 19 });
    Object.assign(foes[0], { x: 8, y: 3, px: tileCX(8), py: tileCY(3), hp: 13 });
    Object.assign(foes[1], { x: 8, y: 5, px: tileCX(8), py: tileCY(5) });
    Object.assign(foes[2], { x: 9, y: 2, px: tileCX(9), py: tileCY(2), hp: 15 });
    Object.assign(foes[3], { x: 7, y: 5, px: tileCX(7), py: tileCY(5) });
    G.turn = 3;
    addLog('Knight holds the far bank of the ford.');
    addLog('Blue: move. Red ring: attack.');
    select(knight);
    G.cursor = { x: 8, y: 3 };
  } else if (SHOT === 'combat') {
    Object.assign(knight, { x: 7, y: 3, px: tileCX(7), py: tileCY(3), hp: 29, guard: 5 });
    Object.assign(archer, { x: 4, y: 2, px: tileCX(4), py: tileCY(2) });
    Object.assign(mage, { x: 7, y: 4, px: tileCX(7), py: tileCY(4) });
    Object.assign(healer, { x: 4, y: 5, px: tileCX(4), py: tileCY(5) });
    Object.assign(foes[0], { x: 8, y: 3, px: tileCX(8), py: tileCY(3), hp: 8, flash: 0.2 });
    Object.assign(foes[1], { x: 8, y: 4, px: tileCX(8), py: tileCY(4), hp: 11, flash: 0.2 });
    Object.assign(foes[2], { x: 9, y: 2, px: tileCX(9), py: tileCY(2) });
    Object.assign(foes[3], { x: 8, y: 6, px: tileCX(8), py: tileCY(6) });
    G.turn = 4;
    knight.lunge = 0.9; knight.lungeDir = [1, 0];
    select(mage);
    // Frozen fireball impact over the two front raiders.
    burst(tileCX(8) + 10, tileCY(3) + 30, ['#ffb84a', '#ff6a30', '#ffe9a8', '#c63a20'], 52, 220, 0.9, 6);
    G.projectiles.push({ x: mage.px, y: mage.py - 30, tx: tileCX(8), ty: tileCY(4), t: 0.72, kind: 'ember', onHit: null });
    G.projectiles.push({ x: archer.px, y: archer.py - 20, tx: foes[2].px, ty: foes[2].py - 16, t: 0.55, kind: 'arrow', onHit: null });
    floater(foes[0].px, foes[0].py - 46, 'CRIT -12', '#ffd94a', true);
    floater(foes[1].px, foes[1].py - 46, '-9', '#ff7a5c', true);
    floater(mage.px, mage.py - 58, 'FIREBALL!', '#ffb84a', true);
    addLog('Mage casts Fireball for 9 (Fireball).');
    addLog('Knight hits Ash Grunt for 12.');
    for (const f of G.floaters) f.t = 0.18;
    for (const p of G.particles) p.life = p.max * 0.85;
  } else if (SHOT === 'enemy') {
    startBattle(1);
    G.banner = { title: 'Enemy Turn', sub: 'The ash horde moves…', t: 0.6 };
    G.phase = 'enemy'; G.turn = 2;
    const foes2 = living('enemy');
    Object.assign(foes2[0], { x: 2, y: 6, px: tileCX(2), py: tileCY(6) });
    Object.assign(foes2[1], { x: 4, y: 5, px: tileCX(4), py: tileCY(5) });
    G.units[0].hp = 28; G.units[0].flash = 0.2;
    foes2[0].lunge = 0.85; foes2[0].lungeDir = [-1, 0];
    burst(G.units[0].px + 18, G.units[0].py - 14, ['#ff9a5c', '#e84a30', '#ffd94a'], 24, 150, 0.7, 5);
    floater(G.units[0].px, G.units[0].py - 48, '-8', '#ff7a5c', true);
    for (const f of G.floaters) f.t = 0.15;
    for (const p of G.particles) p.life = p.max * 0.85;
    addLog('Ash Brute hits Knight for 8.');
  } else if (SHOT === 'victory') {
    G.turn = 5; G.kills = 4; G.stars = 3;
    for (const f of foes) f.hp = 0;
    knight.hp = 31; archer.hp = 23; mage.hp = 17; healer.hp = 24;
    Object.assign(knight, { x: 7, y: 3, px: tileCX(7), py: tileCY(3) });
    Object.assign(mage, { x: 7, y: 4, px: tileCX(7), py: tileCY(4) });
    G.screen = 'victory';
    burst(320, 200, ['#ffd94a', '#7ec850', '#b07fe8', '#ffffff'], 34, 200, 1.2, 5);
    burst(960, 240, ['#ffd94a', '#ff8a76', '#ffffff'], 34, 200, 1.2, 5);
    for (const p of G.particles) p.life = p.max * 0.8;
  } else if (SHOT === 'title') {
    G.screen = 'title';
  }
}

if (SHOT) stageShot();
requestAnimationFrame(frame);
