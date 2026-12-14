// Ember Banner Tactics — screenshot staging (?shot=1..4). Each scene is reached
// by actually playing the battle with the real rules and planner — moves,
// attacks, counters, abilities and whole enemy phases — never by painting a
// mockup. The seed search only picks a deterministic replay that shows the
// intended moment (a forecast, an area ability, the Warlord, a real victory).
import {
  createBattle, beginEnemyPhase, beginPlayerPhase, alive, targetsFrom,
  abilityTiles, abilityArea, foesOf, stats, forecast,
} from './rules.js';
import { runPhase } from './ai.js';

function playRounds(state, rounds) {
  for (let i = 0; i < rounds && !state.over; i++) {
    runPhase(state, 'hero');
    if (state.over) break;
    beginEnemyPhase(state);
    runPhase(state, 'foe');
    if (state.over) break;
    beginPlayerPhase(state);
  }
  return state;
}

// Shot 1 (cover): mid-battle at Ember Ford, a hero selected with blue move
// tiles, the red attack band, a live damage forecast and the turn-order strip.
function shotBattle(seed) {
  for (let s = seed; s < seed + 60; s++) {
    const state = playRounds(createBattle(0, s), 1);
    if (state.over || alive(state, 'hero').length < 4 || alive(state, 'foe').length < 3) continue;
    const heroes = alive(state, 'hero')
      .filter((h) => targetsFrom(state, h).length > 0)
      .sort((a, b) => (b.cls === 'archer') - (a.cls === 'archer'));
    if (!heroes.length) continue;
    const hero = heroes[0];
    const target = targetsFrom(state, hero).sort((a, b) => a.hp - b.hp)[0];
    // The cover forecast should read as a good shot, not a smoke-cloud gamble.
    if (forecast(state, hero, target).hit < 65) continue;
    return { state, selectedId: hero.id, mode: 'select', hoverTargetId: target.id, cursor: { x: target.x, y: target.y } };
  }
  const state = playRounds(createBattle(0, seed), 1);
  const hero = alive(state, 'hero')[0];
  return { state, selectedId: hero?.id, mode: 'select' };
}

// Shot 2: Thornwood Ambush, Emberburst/Arrow Rain aimed so the orange area
// covers at least two foes standing in the trees.
function shotAmbush(seed) {
  for (let s = seed; s < seed + 400; s++) {
    const state = playRounds(createBattle(1, s), 2);
    if (state.over || alive(state, 'foe').length < 3 || alive(state, 'hero').length < 4) continue;
    for (const cls of ['pyre', 'archer']) {
      const hero = alive(state, 'hero').find((h) => h.cls === cls && h.cd === 0 && !h.acted && h.hp > 11);
      if (!hero) continue;
      let best = null;
      for (const tile of abilityTiles(state, hero)) {
        const area = abilityArea(hero, tile);
        const caught = foesOf(state, hero).filter((f) => area.some((c) => c.x === f.x && c.y === f.y));
        if (!best || caught.length > best.caught) best = { tile, caught: caught.length };
      }
      if (best && best.caught >= 2) {
        return { state, selectedId: hero.id, mode: 'ability', aim: best.tile, cursor: best.tile };
      }
    }
  }
  const state = playRounds(createBattle(1, seed), 1);
  const hero = alive(state, 'hero').find((h) => h.cls === 'pyre') || alive(state, 'hero')[0];
  return { state, selectedId: hero?.id, mode: 'select' };
}

// Shot 3: the Cinder Throne during the enemy phase — lava, the horned Warlord
// and his guard advancing under the ENEMY PHASE banner.
function shotThrone(seed) {
  for (let s = seed; s < seed + 160; s++) {
    const state = playRounds(createBattle(2, s), 1);
    if (state.over) continue;
    const warlord = state.units.find((u) => u.cls === 'warlord' && u.hp > 0);
    if (!warlord || warlord.hp < 26 || alive(state, 'hero').length < 5 || alive(state, 'foe').length < 4) continue;
    runPhase(state, 'hero');
    if (state.over) continue;
    beginEnemyPhase(state);
    return {
      state, selectedId: warlord.id, mode: 'inspect',
      banner: { title: 'ENEMY PHASE', sub: `${stats(warlord).label} Vharok commands the cinder guard` },
    };
  }
  const state = createBattle(2, seed);
  const warlord = state.units.find((u) => u.cls === 'warlord');
  return { state, selectedId: warlord?.id, mode: 'inspect' };
}

// Shot 4: a genuine victory — the planner commands the heroes against the
// enemy planner until the mission ends, then the real score/stars overlay.
function shotVictory(seed) {
  for (let s = seed; s < seed + 80; s++) {
    const state = createBattle(0, s);
    let guard = 0;
    while (!state.over && guard++ < 30) {
      runPhase(state, 'hero');
      if (state.over) break;
      beginEnemyPhase(state);
      runPhase(state, 'foe');
      if (state.over) break;
      beginPlayerPhase(state);
    }
    if (state.phase === 'won' && state.stars >= 2 && alive(state, 'hero').length >= 4) {
      return { state, selectedId: null, mode: 'inspect' };
    }
  }
  const state = playRounds(createBattle(0, seed), 3);
  return { state, selectedId: null, mode: 'inspect' };
}

export function stageShot(n, seed = 7) {
  if (n === 2) return shotAmbush(seed);
  if (n === 3) return shotThrone(seed);
  if (n === 4) return shotVictory(seed);
  return shotBattle(seed);
}
