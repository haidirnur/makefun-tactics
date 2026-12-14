// Ember Banner Tactics — the planner that drives the enemy force (and, in the
// headless simulation, a stand-in hero party). It scores every reachable tile ×
// every target with the real forecast, so cover, flanks, counters and kill shots
// all shape its choices; abilities fire when they beat a plain attack.
import {
  stats, terrainAt, unitAt, foesOf, alliesOf, reachable, targetsFrom, forecast,
  applyMove, applyAttack, applyAbility, applyWait, abilityTiles, abilityArea, dist, key,
} from './rules.js';

// How much a class is worth removing first: healers and glass cannons top the list.
const PRIORITY = { cleric: 46, pyre: 42, ashcaller: 42, archer: 38, hexbow: 38, scout: 30, skirmisher: 30, lancer: 28, vanguard: 16, brute: 16, warlord: 60 };

// Expected incoming pain on a tile next phase — the planner avoids suicide spots
// unless the trade is worth it.
function dangerAt(state, unit, tile) {
  let danger = 0;
  for (const foe of foesOf(state, unit)) {
    const reach = stats(foe).mov + stats(foe).maxR;
    if (dist(foe, tile) <= reach) danger += Math.max(0, stats(foe).atk - stats(unit).def) * 0.55;
  }
  const terr = terrainAt(state, tile.x, tile.y);
  return danger - terr.def * 2.2 - terr.evade * 0.12 + (terr.burn ? 14 : 0);
}

function attackValue(state, unit, tile, target) {
  const ghost = { ...unit, x: tile.x, y: tile.y };
  const f = forecast(state, ghost, target, tile);
  let value = (f.hit / 100) * (f.dmg + (f.crit / 100) * f.dmg * 0.7);
  value += PRIORITY[target.cls] * (f.dmg / target.maxHp);
  if (f.dmg >= target.hp) value += 90 + PRIORITY[target.cls]; // secure the kill
  if (f.counter) value -= (f.counter.hit / 100) * f.counter.dmg * 1.15;
  if (f.flanked) value += 7;
  return value;
}

function abilityValue(state, unit, tile) {
  const kind = stats(unit).ability.kind;
  if (kind === 'heal') {
    const target = unitAt(state, tile.x, tile.y);
    if (!target || target.side !== unit.side) return -Infinity;
    const missing = target.maxHp - target.hp;
    return missing >= 5 ? 26 + missing * 2.4 : -Infinity;
  }
  if (kind === 'guard') {
    const near = alliesOf(state, unit).filter((a) => dist(a, unit) === 1).length;
    const threatened = foesOf(state, unit).some((f) => dist(f, unit) <= stats(f).mov + 1);
    return threatened && near >= 1 ? 30 + near * 9 : -Infinity;
  }
  if (kind === 'nova' || kind === 'blast' || kind === 'volley') {
    const area = abilityArea(unit, tile);
    const caught = foesOf(state, unit).filter((f) => area.some((c) => c.x === f.x && c.y === f.y));
    if (!caught.length) return -Infinity;
    let value = 0;
    for (const foe of caught) {
      const f = forecast(state, unit, foe);
      value += (f.hit / 100) * f.dmg * 0.85 + (f.dmg >= foe.hp ? 70 : 0);
    }
    return caught.length >= 2 || value > 34 ? value : -Infinity;
  }
  return -Infinity; // dash is handled as a repositioning tool, not a scored action
}

// Best {tile, action} for one activation, or a march order toward the enemy.
export function planActivation(state, unit) {
  const reach = reachable(state, unit);
  let best = null;
  for (const node of reach.values()) {
    const tile = { x: node.x, y: node.y };
    const danger = dangerAt(state, unit, tile);
    for (const target of targetsFrom(state, unit, tile)) {
      const value = attackValue(state, unit, tile, target) - danger * 0.8 - node.cost * 0.4;
      if (!best || value > best.value) best = { value, tile, kind: 'attack', targetId: target.id };
    }
  }
  // Abilities are aimed from the current tile (after a plain move if already there).
  for (const tile of abilityTiles(state, unit)) {
    const value = abilityValue(state, unit, tile);
    if (value > -Infinity && (!best || value > best.value + 4)) {
      best = { value, tile: { x: unit.x, y: unit.y }, kind: 'ability', aim: tile };
    }
  }
  if (best && best.value > -6) return best;
  // No profitable shot: advance on the nearest foe, preferring cover on the way.
  const foes = foesOf(state, unit);
  if (!foes.length) return { kind: 'wait', tile: { x: unit.x, y: unit.y }, value: 0 };
  let march = null;
  for (const node of reach.values()) {
    const nearest = Math.min(...foes.map((f) => dist(node, f)));
    const terr = terrainAt(state, node.x, node.y);
    const value = -nearest * 10 + terr.def * 3 + terr.evade * 0.1 - (terr.burn ? 30 : 0);
    if (!march || value > march.value) march = { value, tile: { x: node.x, y: node.y }, kind: 'march' };
  }
  return march;
}

// Execute one full activation through the real rules; returns the event list the
// UI animates (or the simulation just counts).
export function actWithPlanner(state, unit) {
  const events = [];
  if (unit.hp <= 0 || unit.acted || state.over) return events;
  let plan = planActivation(state, unit);

  // A lancer/scout with no shot in reach spends its dash to close the gap, then
  // plans again with the extra movement — the charge the player also gets.
  const kind = stats(unit).ability.kind;
  if (plan.kind === 'march' && kind === 'dash' && unit.cd === 0) {
    const nearest = Math.min(...foesOf(state, unit).map((f) => dist(unit, f)));
    if (nearest <= stats(unit).mov + 4 + stats(unit).maxR) {
      events.push(...applyAbility(state, unit, { x: unit.x, y: unit.y }));
      const first = planActivation(state, unit);
      if (first.tile && (first.tile.x !== unit.x || first.tile.y !== unit.y)) {
        const path = applyMove(state, unit, first.tile);
        if (path) events.push({ type: 'move', unit: unit.id, path });
      }
      plan = planActivation(state, unit);
    }
  }

  if (plan.tile && (plan.tile.x !== unit.x || plan.tile.y !== unit.y)) {
    const path = applyMove(state, unit, plan.tile);
    if (path) events.push({ type: 'move', unit: unit.id, path });
  }
  if (state.over) return events;
  if (plan.kind === 'attack') {
    const target = state.units.find((u) => u.id === plan.targetId && u.hp > 0);
    if (target) events.push(...applyAttack(state, unit, target));
    else applyWait(state, unit);
  } else if (plan.kind === 'ability') {
    const before = unit.acted;
    events.push(...applyAbility(state, unit, plan.aim));
    if (!unit.acted && !before) applyWait(state, unit);
  } else {
    applyWait(state, unit);
  }
  return events;
}

// Whole enemy phase in one call (simulation / screenshot staging). The browser
// steps actWithPlanner unit by unit so the player can watch each activation.
export function runPhase(state, side) {
  const events = [];
  const order = state.units
    .filter((u) => u.hp > 0 && u.side === side)
    .sort((a, b) => stats(b).spd - stats(a).spd);
  for (const unit of order) {
    if (state.over) break;
    events.push(...actWithPlanner(state, unit));
  }
  return events;
}
export { key };
