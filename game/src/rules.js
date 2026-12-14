// Ember Banner Tactics — pure battle rules. No DOM, no timers: the browser UI, the
// enemy AI, the screenshot staging and the headless simulation all drive the exact
// same functions, so a staged scene is always a state real play can reach.
import { BOARD_W, BOARD_H, TERRAIN, CLASSES, MISSIONS, HERO_NAMES, FOE_NAMES, SCORE } from './config.js';

export const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Deterministic RNG (mulberry32) whose state lives inside the battle, so a seed
// always replays the same battle — screenshots and sims are reproducible.
export function nextRandom(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let unitSeq = 0;
function makeUnit(cls, x, y, foeIndex) {
  const c = CLASSES[cls];
  return {
    id: 'u' + (++unitSeq), cls, side: c.side, x, y,
    name: c.side === 'hero' ? HERO_NAMES[cls] : (c.boss ? 'Vharok' : FOE_NAMES[foeIndex % FOE_NAMES.length]),
    hp: c.hp, maxHp: c.hp, acted: false, moved: false,
    cd: 0, burn: 0, guard: 0, evadeBonus: 0, atkBonus: 0, dashLeft: 0,
  };
}

export function createBattle(missionIndex, seed = 1) {
  const mission = MISSIONS[missionIndex];
  unitSeq = 0;
  const units = [];
  for (const [cls, x, y] of mission.heroes) units.push(makeUnit(cls, x, y, 0));
  mission.foes.forEach(([cls, x, y], i) => units.push(makeUnit(cls, x, y, i)));
  const state = {
    missionIndex, mission, units, turn: 1, phase: 'player',
    rng: (seed * 2654435761) >>> 0, seed,
    log: [mission.intro, 'Your move — click a hero, then a blue tile.'],
    kills: 0, heroDeaths: 0, score: 0, finalScore: 0, stars: 0, over: false,
  };
  return state;
}

export const stats = (unit) => CLASSES[unit.cls];
export const terrainAt = (state, x, y) => TERRAIN[state.mission.map[y][x]];
export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
export const alive = (state, side) => state.units.filter((u) => u.hp > 0 && (!side || u.side === side));
export const foesOf = (state, unit) => alive(state, unit.side === 'hero' ? 'foe' : 'hero');
export const alliesOf = (state, unit) => alive(state, unit.side).filter((u) => u.id !== unit.id);

export function log(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

// Effective weapon band from a tile: high ground stretches ranged weapons by 1.
export function rangeBand(state, unit, x = unit.x, y = unit.y) {
  const c = stats(unit);
  const sight = c.maxR >= 2 ? terrainAt(state, x, y).sight : 0;
  return { min: c.minR, max: c.maxR + sight };
}
export const inRangeBand = (state, unit, from, target) => {
  const band = rangeBand(state, unit, from.x, from.y);
  const d = dist(from, target);
  return d >= band.min && d <= band.max;
};

// Dijkstra over terrain costs. Allies can be passed through, enemies block, and no
// unit may stop on an occupied tile. Returns Map key -> {x, y, cost, path}.
export function reachable(state, unit, budget = null) {
  const limit = budget ?? (unit.dashLeft > 0 ? unit.dashLeft : stats(unit).mov);
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  const best = new Map([[key(unit.x, unit.y), start]]);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const terr = terrainAt(state, x, y);
      if (!terr.pass) continue;
      const occupant = unitAt(state, x, y);
      if (occupant && occupant.side !== unit.side) continue; // enemies block the path
      const cost = cur.cost + terr.cost;
      if (cost > limit) continue;
      const prev = best.get(key(x, y));
      if (prev && prev.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      queue.push(node);
    }
  }
  for (const [k, node] of best) {
    const occupant = unitAt(state, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k); // may pass allies, not stop on them
  }
  return best;
}

// Every tile this unit could attack from its current tile (for the red overlay),
// plus the enemies actually standing in that band.
export function attackTiles(state, unit, from = unit) {
  const band = rangeBand(state, unit, from.x, from.y);
  const tiles = [];
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
    const d = Math.abs(x - from.x) + Math.abs(y - from.y);
    if (d >= band.min && d <= band.max) tiles.push({ x, y });
  }
  return tiles;
}
export const targetsFrom = (state, unit, from = unit) =>
  foesOf(state, unit).filter((foe) => inRangeBand(state, unit, from, foe));

// Combat forecast shown before committing: hit %, damage, crit %, and the counter.
// Positioning matters here — cover, guard, flanking and high ground all feed in.
export function forecast(state, attacker, defender, from = attacker) {
  const a = stats(attacker), d = stats(defender);
  const dTerr = terrainAt(state, defender.x, defender.y);
  const aTerr = terrainAt(state, from.x, from.y);
  const flanked = alliesOf(state, attacker).some((ally) => dist(ally, defender) === 1);
  const magic = a.shape === 'staff';
  const defTotal = Math.floor((d.def + dTerr.def + defender.guard) * (magic ? 0.5 : 1));
  const dmg = Math.max(1, a.atk + attacker.atkBonus + (flanked ? 2 : 0) - defTotal);
  const hit = clamp(88 + (a.spd - d.spd) * 2 + (flanked ? 12 : 0) + aTerr.sight * 6
    - dTerr.evade - defender.evadeBonus, 35, 99);
  const crit = clamp(a.crit + (flanked ? 8 : 0), 0, 60);
  let counter = null;
  if (defender.hp - dmg > 0 && inRangeBand(state, defender, defender, from)) {
    const back = forecastRaw(state, defender, attacker, defender, from);
    counter = { hit: back.hit, dmg: back.dmg, crit: back.crit };
  }
  return { hit, dmg, crit, flanked, cover: dTerr.name, counter, kills: dmg >= defender.hp };
}
function forecastRaw(state, attacker, defender, from, defenderTile) {
  const a = stats(attacker), d = stats(defender);
  const dTerr = terrainAt(state, defenderTile.x, defenderTile.y);
  const magic = a.shape === 'staff';
  const defTotal = Math.floor((d.def + dTerr.def + defender.guard) * (magic ? 0.5 : 1));
  return {
    dmg: Math.max(1, a.atk + attacker.atkBonus - defTotal),
    hit: clamp(88 + (a.spd - d.spd) * 2 - dTerr.evade - defender.evadeBonus, 35, 99),
    crit: a.crit,
  };
}
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function hurt(state, unit, amount, events, cause) {
  unit.hp = Math.max(0, unit.hp - amount);
  events.push({ type: 'damage', unit: unit.id, amount, cause });
  if (unit.hp <= 0) {
    events.push({ type: 'death', unit: unit.id });
    log(state, `${unit.name} the ${stats(unit).label} falls!`);
    if (unit.side === 'foe') {
      state.kills++;
      state.score += stats(unit).boss ? SCORE.bossKill : SCORE.kill;
    } else state.heroDeaths++;
  }
}

// One strike (no counter). Returns true if it connected.
function strike(state, attacker, defender, events, label) {
  const f = forecast(state, attacker, defender);
  const roll = nextRandom(state) * 100;
  if (roll > f.hit) {
    events.push({ type: 'miss', unit: defender.id, from: attacker.id });
    log(state, `${attacker.name} ${label} ${defender.name} — MISS (${f.hit}% in ${f.cover}).`);
    return false;
  }
  const crit = nextRandom(state) * 100 < f.crit;
  const dmg = crit ? Math.round(f.dmg * 1.7) : f.dmg;
  events.push({ type: crit ? 'crit' : 'hit', unit: defender.id, from: attacker.id, amount: dmg });
  log(state, `${attacker.name} ${label} ${defender.name} for ${dmg}${crit ? ' CRIT' : ''}${f.flanked ? ' (flanked!)' : ''}.`);
  hurt(state, defender, dmg, events, 'attack');
  return true;
}

export function applyMove(state, unit, tile) {
  const reach = reachable(state, unit);
  const node = reach.get(key(tile.x, tile.y));
  if (!node || unit.acted) return null;
  unit.x = tile.x; unit.y = tile.y;
  if (unit.dashLeft > 0) unit.dashLeft = 0; else unit.moved = true;
  return node.path;
}

export function applyAttack(state, unit, target) {
  const events = [];
  if (unit.acted || target.hp <= 0 || !inRangeBand(state, unit, unit, target)) return events;
  unit.acted = true;
  strike(state, unit, target, events, 'hits');
  // Counterattack: a surviving defender in its own range band strikes back once.
  if (target.hp > 0 && unit.hp > 0 && inRangeBand(state, target, target, unit)) {
    strike(state, target, unit, events, 'counters');
  }
  checkEnd(state);
  return events;
}

// Tiles an ability may be aimed at right now (empty when on cooldown).
export function abilityTiles(state, unit) {
  if (unit.cd > 0 || unit.acted) return [];
  const kind = stats(unit).ability.kind;
  if (kind === 'guard' || kind === 'dash' || kind === 'nova') return [{ x: unit.x, y: unit.y }];
  const range = kind === 'volley' ? 3 : 2;
  const tiles = [];
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= 1 && d <= range) tiles.push({ x, y });
  }
  return tiles;
}
export function abilityArea(unit, tile) {
  const kind = stats(unit).ability.kind;
  const cells = [{ x: tile.x, y: tile.y }];
  if (kind === 'volley' || kind === 'nova') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cells.push({ x: tile.x + dx, y: tile.y + dy });
  }
  if (kind === 'blast') {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) cells.push({ x: tile.x + dx, y: tile.y + dy });
    }
  }
  return cells.filter((c) => inBoard(c.x, c.y));
}

export function applyAbility(state, unit, tile) {
  const events = [];
  const ability = stats(unit).ability;
  if (unit.cd > 0 || unit.acted) return events;
  const legal = abilityTiles(state, unit).some((t) => t.x === tile.x && t.y === tile.y);
  if (!legal) return events;
  unit.cd = ability.cd;
  events.push({ type: 'ability', unit: unit.id, name: ability.name });
  log(state, `${unit.name} uses ${ability.name}!`);

  if (ability.kind === 'guard') {
    unit.acted = true;
    for (const ally of [unit, ...alliesOf(state, unit).filter((a) => dist(a, unit) === 1)]) {
      ally.guard = 4;
      events.push({ type: 'guard', unit: ally.id });
    }
  } else if (ability.kind === 'dash') {
    // Dash does not end the activation: it grants a second move, then the strike.
    unit.dashLeft = unit.cls === 'scout' || unit.cls === 'skirmisher' ? 4 : 3;
    if (unit.cls === 'lancer') unit.atkBonus += 4;
    if (unit.cls === 'scout' || unit.cls === 'skirmisher') unit.evadeBonus += 35;
    unit.moved = true;
  } else if (ability.kind === 'heal') {
    const target = unitAt(state, tile.x, tile.y);
    if (!target || target.side !== unit.side) { unit.cd = 0; return []; }
    unit.acted = true;
    const healed = Math.min(12, target.maxHp - target.hp);
    target.hp += healed; target.burn = 0;
    events.push({ type: 'heal', unit: target.id, amount: healed });
    log(state, `${target.name} mends ${healed} HP.`);
  } else { // volley | blast | nova — area damage, friendly fire off
    unit.acted = true;
    const area = abilityArea(unit, tile);
    const power = ability.kind === 'volley' ? 0.75 : 0.85;
    for (const foe of foesOf(state, unit)) {
      if (!area.some((c) => c.x === foe.x && c.y === foe.y)) continue;
      const f = forecast(state, unit, foe);
      if (nextRandom(state) * 100 > clamp(f.hit + 4, 40, 99)) {
        events.push({ type: 'miss', unit: foe.id, from: unit.id });
        log(state, `${foe.name} dodges the ${ability.name}.`);
        continue;
      }
      const dmg = Math.max(1, Math.round(f.dmg * power));
      events.push({ type: 'hit', unit: foe.id, from: unit.id, amount: dmg });
      hurt(state, foe, dmg, events, ability.name);
      if ((ability.kind === 'blast' || ability.kind === 'nova') && foe.hp > 0) foe.burn = 2;
    }
  }
  checkEnd(state);
  return events;
}

export function applyWait(state, unit) {
  unit.acted = true;
  log(state, `${unit.name} holds position on ${terrainAt(state, unit.x, unit.y).name}.`);
}

// Phase-start upkeep for one side: burn, lava, ruin-mend, cooldowns, fresh flags.
function upkeep(state, side) {
  const events = [];
  for (const unit of alive(state, side)) {
    unit.acted = false; unit.moved = false; unit.dashLeft = 0;
    unit.guard = 0; unit.evadeBonus = 0; unit.atkBonus = 0;
    if (unit.cd > 0) unit.cd--;
    const terr = terrainAt(state, unit.x, unit.y);
    if (unit.burn > 0) {
      unit.burn--;
      log(state, `${unit.name} burns for 3.`);
      hurt(state, unit, 3, events, 'burn');
    }
    if (unit.hp > 0 && terr.burn) {
      log(state, `Lava scorches ${unit.name} for ${terr.burn}.`);
      hurt(state, unit, terr.burn, events, 'lava');
    }
    if (unit.hp > 0 && terr.mend && unit.hp < unit.maxHp) {
      const healed = Math.min(terr.mend, unit.maxHp - unit.hp);
      unit.hp += healed;
      events.push({ type: 'heal', unit: unit.id, amount: healed });
    }
  }
  return events;
}

export function beginEnemyPhase(state) {
  state.phase = 'enemy';
  log(state, `— Enemy phase, turn ${state.turn} —`);
  return upkeep(state, 'foe');
}
export function beginPlayerPhase(state) {
  state.turn++;
  state.phase = 'player';
  // A fresh round: last phase's acted marks clear so the turn-order strip
  // only ever dims units that have acted in the current round.
  for (const foe of alive(state, 'foe')) foe.acted = false;
  const events = upkeep(state, 'hero');
  if (state.turn > state.mission.turnLimit && !state.over) {
    state.over = true; state.phase = 'lost';
    log(state, 'The banner falls to the dark. Mission lost.');
  } else log(state, `— Your phase, turn ${state.turn} of ${state.mission.turnLimit} —`);
  checkEnd(state);
  return events;
}

export function checkEnd(state) {
  if (state.over) return state.phase;
  if (alive(state, 'foe').length === 0) {
    state.over = true; state.phase = 'won';
    const hpKept = alive(state, 'hero').reduce((sum, u) => sum + u.hp, 0);
    const turnBonus = Math.max(0, state.mission.turnLimit - state.turn) * SCORE.turnBonus;
    state.finalScore = state.score + turnBonus + hpKept * SCORE.hpKept
      + (state.heroDeaths === 0 ? SCORE.flawless : 0);
    state.stars = 1 + (state.turn <= state.mission.par ? 1 : 0) + (state.heroDeaths === 0 ? 1 : 0);
    log(state, `Victory in ${state.turn} turns! Score ${state.finalScore}.`);
  } else if (alive(state, 'hero').length === 0) {
    state.over = true; state.phase = 'lost';
    state.finalScore = state.score;
    log(state, 'Every hero has fallen. Mission lost.');
  }
  return state.phase;
}

// The visible turn order: heroes by speed, then foes by speed, acted units dimmed.
export function turnOrder(state) {
  const bySpeed = (a, b) => stats(b).spd - stats(a).spd;
  return [...alive(state, 'hero').sort(bySpeed), ...alive(state, 'foe').sort(bySpeed)];
}
export const sideDone = (state, side) => alive(state, side).every((u) => u.acted);
