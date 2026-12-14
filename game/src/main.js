// Ember Banner Tactics — browser shell: screens, input (mouse + keyboard),
// animation of rule events, enemy-phase playback, progress saving and the
// ?shot= screenshot scenes. All battle logic lives in rules.js / ai.js.
import { MISSIONS } from './config.js';
import {
  createBattle, reachable, attackTiles, targetsFrom, forecast, applyMove,
  applyAttack, applyAbility, applyWait, abilityTiles, abilityArea,
  beginEnemyPhase, beginPlayerPhase, alive, sideDone, key, stats,
} from './rules.js';
import { actWithPlanner } from './ai.js';
import { drawBattle, drawMenu, tileAtPixel, tileCenter, PANEL_X, PANEL_W } from './render.js';
import { ensureAudio, cue, setMuted, isMuted } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotMode = params.has('shot');

const ui = {
  screen: 'menu',
  state: createBattle(0, 7), // menu backdrop battlefield
  selectedId: null,
  mode: 'select', // select | moved | dash | ability | inspect
  preMove: null,
  hover: null,
  cursor: { x: 1, y: 4 },
  confirmTargetId: null,
  aim: null,
  fx: [], floaters: [], tweens: [],
  banner: null,
  paused: false, help: false,
  enemyQueue: [], enemyTimer: 0, busy: false,
  savedResult: false,
  progress: loadProgress(),
};

function loadProgress() {
  try {
    const raw = localStorage.getItem('ember-banner-progress-v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.best)) return { unlocked: parsed.unlocked || 1, best: parsed.best };
    }
  } catch { /* private mode: play without saving */ }
  return { unlocked: 1, best: [null, null, null] };
}
function saveProgress() {
  try { localStorage.setItem('ember-banner-progress-v1', JSON.stringify(ui.progress)); } catch { /* ignore */ }
}

const selected = () => ui.state.units.find((u) => u.id === ui.selectedId && u.hp > 0) || null;
const unitById = (id) => ui.state.units.find((u) => u.id === id) || null;

function announce(text) { if (statusEl) statusEl.textContent = text; }
function showBanner(title, sub = '', life = 1500) {
  ui.banner = { title, sub, born: performance.now(), life };
}
function addFx(kind, tile, color, life = 520) {
  const c = tileCenter(tile.x, tile.y);
  ui.fx.push({ kind, x: c.x, y: c.y, color, born: performance.now(), life, seed: Math.random() * 6 });
}
function addFloater(tile, text, color, big = false) {
  const c = tileCenter(tile.x, tile.y);
  ui.floaters.push({ x: c.x, y: c.y - 34, text, color, big, born: performance.now(), life: 1150 });
}

// Translate rule events into particles, floating numbers and synth cues.
function playEvents(events) {
  for (const ev of events) {
    const unit = unitById(ev.unit);
    if (!unit) continue;
    const tile = { x: unit.x, y: unit.y };
    if (ev.type === 'move' && ev.path?.length > 1) {
      ui.tweens.push({ unitId: unit.id, path: ev.path, born: performance.now(), dur: 90 * ev.path.length });
      cue('move');
    } else if (ev.type === 'hit') {
      addFx('slash', tile, '#ffd98a'); addFloater(tile, `-${ev.amount}`, '#ffb0a0'); cue('hit');
    } else if (ev.type === 'crit') {
      addFx('burst', tile, '#ffb935', 650); addFloater(tile, `CRIT -${ev.amount}`, '#ffb935', true); cue('crit');
    } else if (ev.type === 'miss') {
      addFloater(tile, 'MISS', '#cfd8e6'); cue('miss');
    } else if (ev.type === 'damage' && ev.cause === 'burn') {
      addFx('burst', tile, '#ff8a3c', 600); addFloater(tile, `burn -${ev.amount}`, '#ff9a50');
    } else if (ev.type === 'damage' && ev.cause === 'lava') {
      addFx('burst', tile, '#ff6a30', 600); addFloater(tile, `lava -${ev.amount}`, '#ff9a50');
    } else if (ev.type === 'death') {
      addFx('burst', tile, unit.side === 'hero' ? '#7fd6a8' : '#ff8a70', 800); cue('death');
    } else if (ev.type === 'heal') {
      addFx('ring', tile, '#8fe08a'); addFloater(tile, `+${ev.amount}`, '#9fe08a'); cue('heal');
    } else if (ev.type === 'ability') {
      addFx('ring', tile, '#ffb935', 650); addFloater(tile, ev.name, '#ffd98a'); cue('ability');
    } else if (ev.type === 'guard') {
      addFx('ring', tile, '#7fb6e8'); cue('guard');
    }
  }
  checkBattleEnd();
}

function checkBattleEnd() {
  const state = ui.state;
  if (!state.over || ui.savedResult) return;
  ui.savedResult = true;
  ui.enemyQueue = [];
  if (state.phase === 'won') {
    cue('win');
    const i = state.missionIndex;
    const best = ui.progress.best[i];
    if (!best || state.finalScore > best.score) {
      ui.progress.best[i] = { score: state.finalScore, stars: state.stars };
    }
    ui.progress.unlocked = Math.max(ui.progress.unlocked, Math.min(MISSIONS.length, i + 2));
    saveProgress();
    announce(`Victory! Score ${state.finalScore}, ${state.stars} stars.`);
  } else {
    cue('lose');
    announce('Defeat. Press R to retry the mission.');
  }
}

function startMission(index, seed = (Date.now() % 90000) + 11) {
  ui.state = createBattle(index, seed);
  ui.screen = 'battle';
  ui.selectedId = alive(ui.state, 'hero')[0]?.id || null;
  ui.mode = 'select';
  ui.preMove = null; ui.confirmTargetId = null; ui.aim = null;
  ui.fx = []; ui.floaters = []; ui.tweens = []; ui.enemyQueue = [];
  ui.busy = false; ui.savedResult = false; ui.paused = false;
  const hero = selected();
  if (hero) ui.cursor = { x: hero.x, y: hero.y };
  showBanner(ui.state.mission.name, ui.state.mission.objective, 2100);
  announce(`${ui.state.mission.name}. ${ui.state.mission.objective}`);
}

function selectHero(unit) {
  ui.selectedId = unit.id;
  ui.mode = unit.moved ? 'moved' : 'select';
  ui.confirmTargetId = null;
  ui.cursor = { x: unit.x, y: unit.y };
  cue('select');
  announce(`${unit.name} the ${stats(unit).label}, ${unit.hp} HP. Blue tiles are movement, red is attack range.`);
}

function afterHeroActed() {
  ui.confirmTargetId = null;
  ui.preMove = null;
  if (ui.state.over) return;
  const next = alive(ui.state, 'hero').find((h) => !h.acted);
  if (next) selectHero(next);
  else {
    ui.selectedId = null;
    window.setTimeout(() => { if (!ui.state.over && ui.state.phase === 'player') endPlayerTurn(); }, 650);
  }
}

function endPlayerTurn() {
  if (ui.state.over || ui.state.phase !== 'player' || ui.busy) return;
  ui.selectedId = null; ui.mode = 'inspect'; ui.confirmTargetId = null;
  playEvents(beginEnemyPhase(ui.state));
  showBanner('ENEMY PHASE', 'The cinder force advances…', 1250);
  cue('enemyTurn');
  ui.enemyQueue = alive(ui.state, 'foe').sort((a, b) => stats(b).spd - stats(a).spd).map((u) => u.id);
  ui.enemyTimer = performance.now() + 900;
  ui.busy = true;
}

function stepEnemyPhase(now) {
  if (!ui.busy || ui.paused || now < ui.enemyTimer) return;
  if (ui.state.over) { ui.busy = false; return; }
  const nextId = ui.enemyQueue.shift();
  if (!nextId) {
    ui.busy = false;
    playEvents(beginPlayerPhase(ui.state));
    if (!ui.state.over) {
      showBanner('YOUR PHASE', `Turn ${ui.state.turn} — command the banner`, 1250);
      cue('turn');
      const hero = alive(ui.state, 'hero').find((h) => !h.acted);
      if (hero) selectHero(hero);
    }
    return;
  }
  const unit = unitById(nextId);
  if (unit && unit.hp > 0 && !unit.acted) {
    ui.selectedId = unit.id;
    ui.cursor = { x: unit.x, y: unit.y };
    playEvents(actWithPlanner(ui.state, unit));
  }
  ui.enemyTimer = now + 780;
}

function useAbility() {
  const hero = selected();
  if (!hero || hero.side !== 'hero' || hero.acted || ui.busy || ui.state.phase !== 'player') return;
  if (hero.cd > 0) { cue('deny'); announce(`${stats(hero).ability.name} is ready in ${hero.cd} turns.`); return; }
  const kind = stats(hero).ability.kind;
  if (kind === 'guard' || kind === 'nova') {
    playEvents(applyAbility(ui.state, hero, { x: hero.x, y: hero.y }));
    afterHeroActed();
  } else if (kind === 'dash') {
    playEvents(applyAbility(ui.state, hero, { x: hero.x, y: hero.y }));
    ui.mode = 'dash';
    ui.preMove = null;
    announce(`${stats(hero).ability.name}! Move again on the blue tiles, then strike.`);
  } else {
    ui.mode = 'ability';
    ui.aim = null;
    announce(`Aim ${stats(hero).ability.name} on a gold tile. Esc cancels.`);
    cue('select');
  }
}

function clickTile(tile) {
  const state = ui.state;
  if (state.over || ui.busy || ui.paused || state.phase !== 'player') return;
  const clicked = state.units.find((u) => u.hp > 0 && u.x === tile.x && u.y === tile.y) || null;
  const hero = selected();

  if (ui.mode === 'ability' && hero) {
    const legal = abilityTiles(state, hero).some((t) => t.x === tile.x && t.y === tile.y);
    if (legal) {
      const events = applyAbility(state, hero, tile);
      if (events.length) { playEvents(events); afterHeroActed(); return; }
    }
    cue('deny');
    return;
  }

  if (clicked && clicked.side === 'hero' && !clicked.acted && clicked.id !== ui.selectedId) {
    selectHero(clicked);
    return;
  }
  if (!hero || hero.side !== 'hero' || hero.acted) {
    if (clicked) { ui.selectedId = clicked.id; ui.mode = 'inspect'; }
    return;
  }

  // Attack: first click on an in-range foe arms the forecast, second strikes.
  if (clicked && clicked.side === 'foe' && targetsFrom(state, hero).some((t) => t.id === clicked.id)) {
    if (ui.confirmTargetId === clicked.id) {
      playEvents(applyAttack(state, hero, clicked));
      afterHeroActed();
    } else {
      ui.confirmTargetId = clicked.id;
      cue('select');
      const f = forecast(state, hero, clicked);
      announce(`Forecast: ${f.hit}% hit, ${f.dmg} damage. Click ${clicked.name} again to strike.`);
    }
    return;
  }

  // Move (normal or dash bonus move).
  if (ui.mode === 'select' || ui.mode === 'dash') {
    const reach = reachable(state, hero);
    const node = reach.get(key(tile.x, tile.y));
    if (node && node.cost > 0) {
      if (ui.mode === 'select') ui.preMove = { x: hero.x, y: hero.y };
      const path = applyMove(state, hero, tile);
      if (path) {
        ui.tweens.push({ unitId: hero.id, path, born: performance.now(), dur: 90 * path.length });
        cue('move');
        ui.mode = 'moved';
        ui.confirmTargetId = null;
        const targets = targetsFrom(state, hero);
        announce(targets.length
          ? `${hero.name} moved. ${targets.length} foe(s) in range — click one for the forecast.`
          : `${hero.name} moved. Use ★ ability, or Wait (Space).`);
        return;
      }
    }
  }
  if (clicked) { ui.selectedId = clicked.id; ui.mode = clicked.side === 'hero' && !clicked.acted ? 'select' : 'inspect'; }
  else cue('deny');
}

function undoMove() {
  const hero = selected();
  if (!hero || !ui.preMove || hero.acted) return;
  hero.x = ui.preMove.x; hero.y = ui.preMove.y; hero.moved = false;
  ui.preMove = null;
  ui.mode = 'select';
  ui.confirmTargetId = null;
  cue('select');
  announce(`${hero.name} steps back. Choose another tile.`);
}

// ---- buttons (single source of truth for draw + hit test) ----
function panelButtons() {
  const hero = selected();
  const canAct = hero && hero.side === 'hero' && !hero.acted && ui.state.phase === 'player' && !ui.busy && !ui.state.over;
  const x = PANEL_X + 18, w = (PANEL_W - 48) / 2;
  const ability = hero && hero.side === 'hero' ? stats(hero).ability : null;
  return [
    { id: 'ability', x, y: 448, w, h: 44, enabled: !!canAct && hero.cd === 0,
      label: ability ? `★ ${ability.name}${hero.cd > 0 ? ` (${hero.cd})` : ''} [Q]` : '★ Ability [Q]' },
    { id: 'wait', x: x + w + 12, y: 448, w, h: 44, enabled: !!canAct, label: 'Wait [Space]' },
    { id: 'undo', x, y: 500, w, h: 44, enabled: !!canAct && !!ui.preMove, label: '↩ Undo move' },
    { id: 'end', x: x + w + 12, y: 500, w, h: 44, enabled: ui.state.phase === 'player' && !ui.busy && !ui.state.over,
      label: 'End Turn [E] ▶', primary: true },
  ];
}
function endButtons() {
  if (!ui.state.over) return [];
  const cx = 16 + 12 * 68 / 2;
  const won = ui.state.phase === 'won';
  const hasNext = won && ui.state.missionIndex < MISSIONS.length - 1;
  const buttons = [];
  if (hasNext) buttons.push({ id: 'next', x: cx - 250, y: 458, w: 160, h: 48, label: 'Next Mission ▶', primary: true });
  buttons.push({ id: 'retry', x: cx - (hasNext ? 78 : 168), y: 458, w: 150, h: 48, label: '↻ Retry [R]' });
  buttons.push({ id: 'menu', x: cx + (hasNext ? 84 : 6), y: 458, w: 150, h: 48, label: 'Missions' });
  return buttons;
}
function missionCards() {
  return MISSIONS.map((m, i) => ({
    x: 120 + i * 355, y: 238, w: 330, h: 322, index: i,
    unlocked: i < ui.progress.unlocked,
  }));
}
const hit = (btn, px, py) => px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h;

function pressButton(id) {
  ensureAudio();
  if (id === 'ability') useAbility();
  else if (id === 'wait') {
    const hero = selected();
    if (hero && !hero.acted) { applyWait(ui.state, hero); cue('select'); afterHeroActed(); }
  } else if (id === 'undo') undoMove();
  else if (id === 'end') endPlayerTurn();
  else if (id === 'next') startMission(ui.state.missionIndex + 1);
  else if (id === 'retry') startMission(ui.state.missionIndex);
  else if (id === 'menu') {
    ui.screen = 'menu';
    ui.state = createBattle(0, 7);
    ui.selectedId = null;
  }
}

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
  };
}

canvas.addEventListener('pointermove', (event) => {
  const pos = canvasPos(event);
  ui.hover = tileAtPixel(pos.x, pos.y);
  if (ui.hover) ui.cursor = ui.hover;
});
canvas.addEventListener('pointerdown', (event) => {
  ensureAudio();
  const pos = canvasPos(event);
  if (ui.help) { ui.help = false; return; }
  if (ui.screen === 'menu') {
    for (const card of missionCards()) {
      if (hit(card, pos.x, pos.y)) {
        if (card.unlocked) startMission(card.index);
        else cue('deny');
        return;
      }
    }
    return;
  }
  if (ui.paused) { ui.paused = false; return; }
  for (const btn of [...endButtons(), ...panelButtons()]) {
    if (btn.enabled !== false && hit(btn, pos.x, pos.y)) { pressButton(btn.id); return; }
  }
  const tile = tileAtPixel(pos.x, pos.y);
  if (tile) { ui.cursor = tile; clickTile(tile); }
});

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) event.preventDefault();
  ensureAudio();
  if (k === 'm') { setMuted(!isMuted()); announce(`Sound ${isMuted() ? 'off' : 'on'}.`); return; }
  if (k === 'h') { ui.help = !ui.help; return; }
  if (ui.help && (k === 'escape')) { ui.help = false; return; }
  if (ui.screen === 'menu') {
    if (['1', '2', '3'].includes(k)) {
      const i = Number(k) - 1;
      if (i < ui.progress.unlocked) startMission(i);
    }
    return;
  }
  if (k === 'p') { ui.paused = !ui.paused; return; }
  if (k === 'r') { startMission(ui.state.missionIndex); return; }
  if (ui.paused) { if (k === 'escape') ui.paused = false; return; }
  if (k === 'escape') {
    if (ui.mode === 'ability') { ui.mode = selected()?.moved ? 'moved' : 'select'; }
    else if (ui.confirmTargetId) ui.confirmTargetId = null;
    else ui.paused = true;
    return;
  }
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    ui.cursor = {
      x: Math.max(0, Math.min(11, ui.cursor.x + moves[k][0])),
      y: Math.max(0, Math.min(8, ui.cursor.y + moves[k][1])),
    };
    ui.hover = ui.cursor;
    return;
  }
  if (k === 'enter') { clickTile(ui.cursor); return; }
  if (k === 'tab') {
    event.preventDefault();
    const heroes = alive(ui.state, 'hero').filter((h) => !h.acted);
    if (heroes.length) {
      const idx = heroes.findIndex((h) => h.id === ui.selectedId);
      selectHero(heroes[(idx + 1) % heroes.length]);
    }
    return;
  }
  if (k === 'e') endPlayerTurn();
  else if (k === 'q') useAbility();
  else if (k === ' ') pressButton('wait');
  else if (k === 'u') undoMove();
});

// ---- view assembly + frame loop ----
function buildView(now) {
  const state = ui.state;
  const hero = selected();
  const view = {
    state, selectedId: ui.selectedId, cursor: ui.cursor, cursorValid: false,
    fx: ui.fx, floaters: ui.floaters, banner: ui.banner,
    paused: ui.paused, help: ui.help, muted: isMuted(),
    buttons: panelButtons(), endButtons: endButtons(),
    progress: ui.progress, missionCards: missionCards(),
    reach: null, attackSet: null, abilitySet: null, areaSet: null, path: null,
    forecast: null, hint: null, hoverTargetId: ui.confirmTargetId,
    cardUnit: null, unitPos: new Map(),
  };
  // movement tweens override the logical tile while a unit slides along its path
  ui.tweens = ui.tweens.filter((t) => now - t.born < t.dur);
  for (const tween of ui.tweens) {
    const t = Math.min(1, (now - tween.born) / tween.dur);
    const seg = t * (tween.path.length - 1);
    const i = Math.min(tween.path.length - 2, Math.floor(seg));
    const frac = seg - i;
    const a = tileCenter(tween.path[i].x, tween.path[i].y);
    const b = tileCenter(tween.path[i + 1].x, tween.path[i + 1].y);
    view.unitPos.set(tween.unitId, { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac });
  }
  ui.fx = ui.fx.filter((fx) => now - fx.born < fx.life);
  ui.floaters = ui.floaters.filter((fl) => now - fl.born < fl.life);

  const hoverUnit = ui.hover
    ? state.units.find((u) => u.hp > 0 && u.x === ui.hover.x && u.y === ui.hover.y)
    : null;
  view.cardUnit = hoverUnit || hero;

  if (hero && hero.side === 'hero' && !hero.acted && state.phase === 'player' && !state.over) {
    if (ui.mode === 'select' || ui.mode === 'dash') {
      view.reach = reachable(state, hero);
      if (ui.hover && view.reach.has(key(ui.hover.x, ui.hover.y))) {
        view.path = view.reach.get(key(ui.hover.x, ui.hover.y)).path;
        view.cursorValid = true;
      }
    }
    if (ui.mode === 'select' || ui.mode === 'moved' || ui.mode === 'dash') {
      view.attackSet = attackTiles(state, hero);
    }
    if (ui.mode === 'ability') {
      view.abilitySet = abilityTiles(state, hero);
      const aim = ui.hover && view.abilitySet.some((t) => t.x === ui.hover.x && t.y === ui.hover.y)
        ? ui.hover : ui.aim;
      if (aim) {
        view.areaSet = abilityArea(hero, aim);
        view.cursorValid = true;
      }
    }
    const focusId = (hoverUnit && hoverUnit.side === 'foe' && targetsFrom(state, hero).some((t) => t.id === hoverUnit.id))
      ? hoverUnit.id : ui.confirmTargetId;
    if (focusId && ui.mode !== 'ability') {
      const target = unitById(focusId);
      if (target && target.hp > 0) {
        view.forecast = { ...forecast(state, hero, target), attacker: hero.name, defender: target.name };
        view.hoverTargetId = target.id;
        view.cursorValid = true;
      }
    }
    if (!view.forecast) {
      view.hint = ui.mode === 'ability'
        ? `Aim ${stats(hero).ability.name}: gold tiles are legal, orange is the blast. Esc cancels.`
        : ui.mode === 'dash'
          ? `${hero.name} surges on! Blue tiles = bonus move, then strike a red foe.`
          : ui.mode === 'moved'
            ? `${hero.name} moved. Click a red foe for the forecast, ★ ability, or Wait.`
            : `${hero.name}: blue = move (number = cost), red = attack band. Hills extend range.`;
    }
  } else if (state.phase === 'enemy' && !state.over) {
    view.hint = 'Enemy phase — watch their ranges, then answer on your turn.';
  } else if (state.phase === 'player' && !state.over && sideDone(state, 'hero')) {
    view.hint = 'Every hero has acted. Ending the turn…';
  }
  return view;
}

function frame(now) {
  stepEnemyPhase(now);
  const view = buildView(now);
  if (ui.screen === 'menu') drawMenu(ctx, view, now);
  else drawBattle(ctx, view, now);
  requestAnimationFrame(frame);
}

// Screenshot scenes: stage a real played position, then render it statically.
if (shotMode) {
  const n = Number(params.get('shot')) || 1;
  const seed = Number(params.get('seed')) || 7;
  const staged = stageShot(n, seed);
  ui.state = staged.state;
  ui.screen = 'battle';
  ui.selectedId = staged.selectedId;
  ui.mode = staged.mode;
  ui.aim = staged.aim || null;
  ui.hover = staged.cursor || staged.aim || null;
  ui.cursor = staged.cursor || staged.aim || { x: 5, y: 4 };
  ui.confirmTargetId = staged.hoverTargetId || null;
  ui.savedResult = true; // never write progress from a staged scene
  // born well in the past so the banner is at full opacity in the still frame
  if (staged.banner) ui.banner = { ...staged.banner, born: performance.now() - 120000, life: 600000 };
  announce(`Screenshot scene ${n}: ${ui.state.mission.name}, turn ${ui.state.turn}.`);
}

requestAnimationFrame(frame);
