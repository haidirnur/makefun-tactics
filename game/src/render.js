// Ember Banner Tactics — canvas renderer. Everything is drawn with vector shapes
// (no image files): terrain tiles with readable cover/high-ground/water/lava,
// unit silhouettes that differ by class, range overlays that never hide the
// board, and a side panel carrying the forecast, buttons and battle log.
import { BOARD_W, BOARD_H, CLASSES, MISSIONS } from './config.js';
import { stats, terrainAt, turnOrder, key } from './rules.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TILE = 68;
export const BOARD_X = 16;
export const BOARD_Y = 88;
export const PANEL_X = 848;
export const PANEL_W = 416;

export const tileCenter = (x, y) => ({ x: BOARD_X + x * TILE + TILE / 2, y: BOARD_Y + y * TILE + TILE / 2 });
export function tileAtPixel(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H ? { x, y } : null;
}

const INK = '#f3e9d2';
const DIM = '#b8ab90';
const GOLD = '#ffb935';
const HERO = '#3f8f6f';
const HERO_DARK = '#1f4d3a';
const FOE = '#b23a2e';
const FOE_DARK = '#5e1d16';

// Deterministic per-tile speckle so the board looks hand-scattered but stable.
function speckle(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  const words = String(text).split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      lines++;
      if (lines >= maxLines) return y + lines * lineH;
      line = word;
    } else line = trial;
  }
  if (line && lines < maxLines) { ctx.fillText(line, x, y + lines * lineH); lines++; }
  return y + lines * lineH;
}

const TERRAIN_FILL = {
  '.': ['#4a5d3a', '#425434'], '=': ['#8a7350', '#7d6847'], 'T': ['#2e4a30', '#28422b'],
  '^': ['#6e5a44', '#63503c'], '#': ['#5d5a52', '#524f47'], '~': ['#2c5a6e', '#275263'],
  'B': ['#7a6a55', '#6e5f4c'], '*': ['#3a2320', '#33201c'], 'S': ['#2b2b33', '#24242c'],
};

function drawTile(ctx, state, x, y, time) {
  const glyph = state.mission.map[y][x];
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const [a, b] = TERRAIN_FILL[glyph];
  const grad = ctx.createLinearGradient(px, py, px, py + TILE);
  grad.addColorStop(0, a); grad.addColorStop(1, b);
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, TILE, TILE);
  // checkerboard breathing room so the grid reads at a glance when shrunk
  ctx.fillStyle = (x + y) % 2 === 0 ? 'rgba(255,255,240,0.045)' : 'rgba(0,0,0,0.055)';
  ctx.fillRect(px, py, TILE, TILE);
  // scattered ground detail
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(px + 8 + speckle(x, y, i) * 52, py + 8 + speckle(y, x, i + 9) * 52,
      2 + speckle(x, y, i + 20) * 4, 1.5 + speckle(x, y, i + 30) * 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (glyph === '=') { // road ruts
    ctx.strokeStyle = 'rgba(60,44,26,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + TILE / 2 - 11, py); ctx.lineTo(px + TILE / 2 - 11, py + TILE);
    ctx.moveTo(px + TILE / 2 + 11, py); ctx.lineTo(px + TILE / 2 + 11, py + TILE); ctx.stroke();
  }
  if (glyph === 'T') { // thornwood: three canopy blobs + trunks
    for (const [ox, oy, r] of [[20, 24, 15], [46, 18, 13], [34, 42, 16]]) {
      ctx.fillStyle = '#1d3524';
      ctx.beginPath(); ctx.arc(px + ox, py + oy + 8, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#35603c';
      ctx.beginPath(); ctx.arc(px + ox - 3, py + oy + 3, r * 0.72, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4c7d4a';
      ctx.beginPath(); ctx.arc(px + ox - 6, py + oy - 1, r * 0.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (glyph === '^') { // cinder hill: contour arcs + peak
    ctx.strokeStyle = 'rgba(240,210,160,0.5)'; ctx.lineWidth = 2.5;
    for (const r of [26, 18, 10]) {
      ctx.beginPath(); ctx.arc(px + 34, py + 44, r, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    }
    ctx.fillStyle = '#8a6f4d';
    ctx.beginPath(); ctx.moveTo(px + 34, py + 12); ctx.lineTo(px + 48, py + 40); ctx.lineTo(px + 20, py + 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath(); ctx.moveTo(px + 34, py + 12); ctx.lineTo(px + 40, py + 24); ctx.lineTo(px + 28, py + 24);
    ctx.closePath(); ctx.fill();
  }
  if (glyph === '~') { // ashwater: drifting wave strokes
    ctx.strokeStyle = 'rgba(170,220,235,0.65)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 18;
      const off = Math.sin(time / 700 + x * 1.7 + i * 2.1) * 5;
      ctx.beginPath();
      ctx.moveTo(px + 10 + off, wy); ctx.quadraticCurveTo(px + 24 + off, wy - 6, px + 38 + off, wy);
      ctx.quadraticCurveTo(px + 48 + off, wy + 5, px + 58 + off, wy);
      ctx.stroke();
    }
  }
  if (glyph === 'B') { // stone bridge planks over water
    ctx.fillStyle = '#2c5a6e'; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#8a7355'; ctx.fillRect(px, py + 8, TILE, TILE - 16);
    ctx.strokeStyle = 'rgba(50,38,22,0.7)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(px + i * 17, py + 8); ctx.lineTo(px + i * 17, py + TILE - 8); ctx.stroke();
    }
    ctx.fillStyle = '#6e5a40'; ctx.fillRect(px, py + 4, TILE, 6); ctx.fillRect(px, py + TILE - 10, TILE, 6);
  }
  if (glyph === '*') { // lava crack: glowing fissures
    const glow = 0.65 + Math.sin(time / 380 + x * 2.3 + y) * 0.3;
    ctx.strokeStyle = `rgba(255,${Math.round(110 + glow * 60)},40,${0.75 + glow * 0.25})`;
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 52); ctx.lineTo(px + 26, py + 34); ctx.lineTo(px + 34, py + 44);
    ctx.lineTo(px + 52, py + 18); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,80,0.9)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(px + 14, py + 58); ctx.lineTo(px + 34, py + 40); ctx.lineTo(px + 58, py + 30); ctx.stroke();
  }
  if (glyph === '#') { // banner ruin: broken pillars + pennant
    ctx.fillStyle = '#9a9484';
    ctx.fillRect(px + 10, py + 22, 11, 34); ctx.fillRect(px + 47, py + 16, 11, 40);
    ctx.fillStyle = '#7c7666';
    ctx.fillRect(px + 8, py + 18, 15, 6); ctx.fillRect(px + 45, py + 12, 15, 6);
    ctx.fillRect(px + 8, py + 54, 52, 6);
    ctx.strokeStyle = '#4a4234'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(px + 34, py + 56); ctx.lineTo(px + 34, py + 10); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(px + 34, py + 10); ctx.lineTo(px + 52, py + 15); ctx.lineTo(px + 34, py + 21);
    ctx.closePath(); ctx.fill();
  }
  if (glyph === 'S') { // obsidian wall
    ctx.fillStyle = '#3d3d4a';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 62); ctx.lineTo(px + 18, py + 14); ctx.lineTo(px + 36, py + 30);
    ctx.lineTo(px + 48, py + 8); ctx.lineTo(px + 62, py + 62); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(190,200,230,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 18, py + 14); ctx.lineTo(px + 30, py + 48); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(12,14,10,0.45)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawWeapon(ctx, shape, cx, cy, flip, boss) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(flip, 1);
  ctx.lineCap = 'round';
  const steel = '#d9dee6', wood = '#7a5a38';
  if (shape === 'sword') {
    ctx.strokeStyle = steel; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(10, 4); ctx.lineTo(26, -20); ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(6, -2); ctx.lineTo(15, 6); ctx.stroke();
    if (boss) { ctx.strokeStyle = 'rgba(255,140,50,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(14, -2); ctx.lineTo(26, -20); ctx.stroke(); }
  } else if (shape === 'spear') {
    ctx.strokeStyle = wood; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(22, -26); ctx.stroke();
    ctx.fillStyle = steel;
    ctx.beginPath(); ctx.moveTo(22, -34); ctx.lineTo(27, -22); ctx.lineTo(18, -21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(20, -20); ctx.lineTo(30, -14); ctx.lineTo(19, -11); ctx.closePath(); ctx.fill();
  } else if (shape === 'bow') {
    ctx.strokeStyle = wood; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(14, -2, 20, -Math.PI * 0.42, Math.PI * 0.42); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,235,220,0.9)'; ctx.lineWidth = 1.6;
    const bx = 14 + 20 * Math.cos(Math.PI * 0.42), by = 20 * Math.sin(Math.PI * 0.42);
    ctx.beginPath(); ctx.moveTo(bx, -2 - by); ctx.lineTo(bx, -2 + by); ctx.stroke();
    ctx.strokeStyle = steel; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(2, -2); ctx.lineTo(30, -2); ctx.stroke();
  } else if (shape === 'staff') {
    ctx.strokeStyle = wood; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(12, 18); ctx.lineTo(18, -24); ctx.stroke();
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath(); ctx.arc(18, -28, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(18, -28, 3, 0, Math.PI * 2); ctx.fill();
  } else if (shape === 'mace') {
    ctx.strokeStyle = wood; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(10, 8); ctx.lineTo(22, -12); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(24, -16, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      ctx.beginPath(); ctx.moveTo(24, -16);
      ctx.lineTo(24 + Math.cos(a) * 11, -16 + Math.sin(a) * 11); ctx.stroke();
    }
  } else if (shape === 'dagger') {
    ctx.strokeStyle = steel; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(10, 2); ctx.lineTo(24, -10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(-24, -4); ctx.stroke();
  } else if (shape === 'maul') {
    ctx.strokeStyle = wood; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(8, 12); ctx.lineTo(24, -14); ctx.stroke();
    ctx.fillStyle = '#5a4a42';
    roundRect(ctx, 14, -30, 20, 15, 3); ctx.fill();
    ctx.fillStyle = '#ff8a3c'; ctx.fillRect(14, -24, 20, 3);
  }
  ctx.restore();
}

// One unit: team ring, cloak body in class colour, headgear, weapon, HP bar,
// status pips (guard shield, burn flame, cooldown) and a name plate.
function drawUnit(ctx, unit, pos, view, time) {
  const c = stats(unit);
  const hero = unit.side === 'hero';
  const cx = pos.x, cy = pos.y + 4;
  const scale = c.boss ? 1.22 : 1;
  const dimmed = unit.acted && view.state.phase !== 'won';
  ctx.save();
  if (dimmed) ctx.globalAlpha = 0.55;
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24 * scale, 20 * scale, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = hero ? '#7fd6a8' : '#ff8a70';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy + 23 * scale, 21 * scale, 8, 0, 0, Math.PI * 2); ctx.stroke();
  if (view.selectedId === unit.id) {
    const pulse = 3 + Math.sin(time / 180) * 2;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(cx, cy + 23, 25 + pulse, 10 + pulse * 0.4, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // cloak
  const cloak = hero ? HERO : FOE, cloakDark = hero ? HERO_DARK : FOE_DARK;
  const grad = ctx.createLinearGradient(cx, cy - 18, cx, cy + 24);
  grad.addColorStop(0, cloak); grad.addColorStop(1, cloakDark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 15 * scale, cy + 24 * scale);
  ctx.quadraticCurveTo(cx - 17 * scale, cy - 6, cx - 8 * scale, cy - 14 * scale);
  ctx.lineTo(cx + 8 * scale, cy - 14 * scale);
  ctx.quadraticCurveTo(cx + 17 * scale, cy - 6, cx + 15 * scale, cy + 24 * scale);
  ctx.closePath(); ctx.fill();
  // belt + class trim
  ctx.fillStyle = GOLD; ctx.fillRect(cx - 11 * scale, cy + 8 * scale, 22 * scale, 3.5);
  // head
  ctx.fillStyle = hero ? '#e8b98d' : '#c98a6d';
  ctx.beginPath(); ctx.arc(cx, cy - 20 * scale, 9.5 * scale, 0, Math.PI * 2); ctx.fill();
  // headgear by class family
  ctx.fillStyle = cloakDark;
  if (c.shape === 'sword' || c.shape === 'spear' || c.shape === 'maul') { // helm
    ctx.beginPath(); ctx.arc(cx, cy - 21 * scale, 10.5 * scale, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(cx - 10.5 * scale, cy - 22 * scale, 21 * scale, 3.5);
    if (c.boss) { // horned crown
      ctx.strokeStyle = '#2b2b33'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 9, cy - 28); ctx.quadraticCurveTo(cx - 18, cy - 36, cx - 15, cy - 44); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 9, cy - 28); ctx.quadraticCurveTo(cx + 18, cy - 36, cx + 15, cy - 44); ctx.stroke();
    }
  } else { // hood
    ctx.beginPath();
    ctx.moveTo(cx - 12 * scale, cy - 12 * scale);
    ctx.quadraticCurveTo(cx, cy - 38 * scale, cx + 12 * scale, cy - 12 * scale);
    ctx.quadraticCurveTo(cx, cy - 20 * scale, cx - 12 * scale, cy - 12 * scale);
    ctx.fill();
  }
  // eyes
  ctx.fillStyle = '#241a12';
  ctx.fillRect(cx - 4.5, cy - 21 * scale, 2.6, 2.6);
  ctx.fillRect(cx + 2, cy - 21 * scale, 2.6, 2.6);
  drawWeapon(ctx, c.shape, cx, cy, hero ? 1 : -1, c.boss);
  if (unit.cls === 'vanguard') { // tower shield
    ctx.fillStyle = '#8a94a4';
    roundRect(ctx, cx - 26, cy - 12, 15, 30, 4); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - 18.5, cy - 8); ctx.lineTo(cx - 18.5, cy + 14); ctx.stroke();
  }
  ctx.restore();

  // HP bar + name plate (never dimmed: readability first)
  const bw = 46, bx = cx - bw / 2, by = cy - 42 * scale;
  ctx.fillStyle = 'rgba(10,10,12,0.78)';
  roundRect(ctx, bx - 2, by - 2, bw + 4, 9, 3); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#69c24a' : frac > 0.25 ? '#e8b93c' : '#e0523c';
  if (frac > 0) { roundRect(ctx, bx, by, bw * frac, 5, 2); ctx.fill(); }
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,10,12,0.72)';
  const label = `${unit.name} ${unit.hp}`;
  const tw = ctx.measureText(label).width + 10;
  roundRect(ctx, cx - tw / 2, cy + 26, tw, 15, 4); ctx.fill();
  ctx.fillStyle = hero ? '#d8f2e2' : '#ffd9cf';
  ctx.fillText(label, cx, cy + 37.5);
  // status pips
  let pipX = cx + 24;
  if (unit.guard > 0) {
    ctx.fillStyle = '#7fb6e8';
    ctx.beginPath(); ctx.moveTo(pipX, cy - 34); ctx.lineTo(pipX + 9, cy - 31);
    ctx.lineTo(pipX + 9, cy - 22); ctx.lineTo(pipX + 4.5, cy - 18); ctx.lineTo(pipX, cy - 22);
    ctx.closePath(); ctx.fill();
    pipX += 13;
  }
  if (unit.burn > 0) {
    ctx.fillStyle = '#ff8a3c';
    ctx.beginPath(); ctx.arc(pipX + 4, cy - 26, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(pipX + 4, cy - 27, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  if (unit.acted && view.state.phase === 'player' && hero) {
    ctx.fillStyle = GOLD; ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText('✓', cx - 25, cy - 26);
  }
}

function drawOverlays(ctx, view, time) {
  const { state } = view;
  // attack band first (red edge), then movement (blue fill + cost), then ability area
  if (view.attackSet) {
    for (const t of view.attackSet) {
      const px = BOARD_X + t.x * TILE, py = BOARD_Y + t.y * TILE;
      ctx.fillStyle = 'rgba(224,60,44,0.16)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,96,72,0.75)'; ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }
  }
  if (view.reach) {
    for (const node of view.reach.values()) {
      if (node.cost === 0) continue;
      const px = BOARD_X + node.x * TILE, py = BOARD_Y + node.y * TILE;
      ctx.fillStyle = 'rgba(64,140,255,0.34)';
      roundRect(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(150,200,255,0.9)'; ctx.lineWidth = 2;
      roundRect(ctx, px + 4, py + 4, TILE - 8, TILE - 8, 8); ctx.stroke();
      ctx.fillStyle = '#eaf3ff'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(node.cost), px + TILE / 2, py + TILE - 9);
    }
  }
  if (view.abilitySet) {
    for (const t of view.abilitySet) {
      const px = BOARD_X + t.x * TILE, py = BOARD_Y + t.y * TILE;
      ctx.fillStyle = 'rgba(255,185,53,0.34)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,217,138,0.85)'; ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }
  }
  if (view.areaSet) {
    for (const t of view.areaSet) {
      const px = BOARD_X + t.x * TILE, py = BOARD_Y + t.y * TILE;
      ctx.fillStyle = 'rgba(255,140,40,0.5)';
      roundRect(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 8); ctx.fill();
      ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2.5;
      roundRect(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 8); ctx.stroke();
    }
  }
  if (view.path && view.path.length > 1) { // path preview with arrow head
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    view.path.forEach((p, i) => {
      const c = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const end = tileCenter(view.path[view.path.length - 1].x, view.path[view.path.length - 1].y);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(end.x, end.y, 6, 0, Math.PI * 2); ctx.fill();
  }
  if (view.cursor) {
    const px = BOARD_X + view.cursor.x * TILE, py = BOARD_Y + view.cursor.y * TILE;
    ctx.strokeStyle = view.cursorValid ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    const L = 14;
    for (const [ox, oy, dx, dy] of [[0, 0, 1, 1], [TILE, 0, -1, 1], [0, TILE, 1, -1], [TILE, TILE, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(px + ox + dx * L, py + oy);
      ctx.lineTo(px + ox, py + oy);
      ctx.lineTo(px + ox, py + oy + dy * L);
      ctx.stroke();
    }
  }
  if (view.hoverTargetId) {
    const target = state.units.find((u) => u.id === view.hoverTargetId);
    if (target) {
      const c = tileCenter(target.x, target.y);
      ctx.strokeStyle = '#ff5040'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(c.x, c.y, 30 + Math.sin(time / 140) * 2.5, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

function drawFx(ctx, view, time) {
  for (const fx of view.fx) {
    const age = (time - fx.born) / fx.life;
    if (age < 0 || age > 1) continue;
    ctx.save();
    ctx.globalAlpha = 1 - age;
    if (fx.kind === 'slash') {
      ctx.strokeStyle = fx.color; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx.x - 22 + age * 14, fx.y - 26);
      ctx.lineTo(fx.x + 8 + age * 14, fx.y + 20);
      ctx.stroke();
    } else if (fx.kind === 'burst') {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + fx.seed;
        const r = 8 + age * 38;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(fx.x + Math.cos(a) * r, fx.y + Math.sin(a) * r * 0.8, 4.5 * (1 - age) + 1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'ring') {
      ctx.strokeStyle = fx.color; ctx.lineWidth = 4 * (1 - age) + 1;
      ctx.beginPath(); ctx.ellipse(fx.x, fx.y + 18, 14 + age * 30, 6 + age * 12, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  for (const fl of view.floaters) {
    const age = (time - fl.born) / fl.life;
    if (age < 0 || age > 1) continue;
    ctx.save();
    ctx.globalAlpha = age < 0.75 ? 1 : 1 - (age - 0.75) * 4;
    ctx.font = `900 ${fl.big ? 30 : 22}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(12,10,8,0.9)';
    const y = fl.y - age * 46;
    ctx.strokeText(fl.text, fl.x, y);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, y);
    ctx.restore();
  }
}

// Top bar: title, turn/phase/score, and the TURN ORDER strip (heroes then foes
// by speed; acted units dim, the active side is lit).
function drawTopBar(ctx, view) {
  const { state } = view;
  ctx.fillStyle = '#171a21';
  ctx.fillRect(0, 0, VIEW_W, 76);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 76, VIEW_W, 3);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK; ctx.font = '900 25px Georgia, serif';
  ctx.fillText('EMBER BANNER', 18, 34);
  ctx.fillStyle = GOLD; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('T A C T I C S', 19, 55);
  const phaseText = state.phase === 'player' ? 'YOUR PHASE'
    : state.phase === 'enemy' ? 'ENEMY PHASE' : state.phase === 'won' ? 'VICTORY' : 'DEFEAT';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillStyle = state.phase === 'player' ? '#7fd6a8' : state.phase === 'enemy' ? '#ff8a70' : GOLD;
  ctx.fillText(`${phaseText} · Turn ${state.turn}/${state.mission.turnLimit}`, 232, 34);
  ctx.fillStyle = DIM; ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(`Score ${state.over ? state.finalScore : state.score} · Foes left ${state.units.filter((u) => u.side === 'foe' && u.hp > 0).length}`, 232, 57);
  // turn order strip
  const order = turnOrder(state);
  const chipW = 54, startX = VIEW_W - 16 - order.length * (chipW + 5);
  ctx.fillStyle = DIM; ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('TURN ORDER →', startX - 10, 30);
  ctx.fillText('speed order, ✓ = acted', startX - 10, 48);
  order.forEach((unit, i) => {
    const x = startX + i * (chipW + 5), y = 10;
    const hero = unit.side === 'hero';
    const activeSide = (state.phase === 'player' && hero) || (state.phase === 'enemy' && !hero);
    ctx.save();
    if (unit.acted) ctx.globalAlpha = 0.42;
    ctx.fillStyle = hero ? '#1f4d3a' : '#5e1d16';
    roundRect(ctx, x, y, chipW, 56, 8); ctx.fill();
    ctx.strokeStyle = view.selectedId === unit.id ? GOLD : activeSide ? (hero ? '#7fd6a8' : '#ff8a70') : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = view.selectedId === unit.id ? 3 : 1.8;
    roundRect(ctx, x, y, chipW, 56, 8); ctx.stroke();
    ctx.fillStyle = INK; ctx.font = '900 17px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(CLASSES[unit.cls].label.split(' ').map((w) => w[0]).join(''), x + chipW / 2, y + 24);
    ctx.font = '700 11px system-ui, sans-serif'; ctx.fillStyle = DIM;
    ctx.fillText(unit.name.slice(0, 7), x + chipW / 2, y + 40);
    ctx.fillStyle = unit.hp / unit.maxHp > 0.35 ? '#9fe08a' : '#ff9a80';
    ctx.fillText(`${unit.hp} HP${unit.acted ? ' ✓' : ''}`, x + chipW / 2, y + 53);
    ctx.restore();
  });
}

function drawPanel(ctx, view) {
  const { state } = view;
  ctx.fillStyle = '#1d2029';
  roundRect(ctx, PANEL_X, BOARD_Y, PANEL_W, BOARD_H * TILE, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,185,53,0.35)'; ctx.lineWidth = 1.6;
  roundRect(ctx, PANEL_X, BOARD_Y, PANEL_W, BOARD_H * TILE, 12); ctx.stroke();
  const x = PANEL_X + 18, w = PANEL_W - 36;
  let y = BOARD_Y + 30;
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD; ctx.font = '900 19px Georgia, serif';
  ctx.fillText(state.mission.name, x, y); y += 22;
  ctx.fillStyle = DIM; ctx.font = '600 13.5px system-ui, sans-serif';
  y = wrap(ctx, state.mission.objective, x, y, w, 17, 2) + 6;

  // Selected / hovered unit card
  const unit = view.cardUnit;
  ctx.fillStyle = '#262a36';
  roundRect(ctx, x - 6, y, w + 12, 118, 10); ctx.fill();
  if (unit) {
    const c = stats(unit);
    ctx.fillStyle = unit.side === 'hero' ? '#7fd6a8' : '#ff8a70';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.fillText(`${unit.name} · ${c.label}`, x + 4, y + 27);
    ctx.fillStyle = INK; ctx.font = '700 14.5px system-ui, sans-serif';
    const terr = terrainAt(state, unit.x, unit.y);
    ctx.fillText(`HP ${unit.hp}/${unit.maxHp}   ATK ${c.atk + unit.atkBonus}   DEF ${c.def + terr.def + unit.guard}   SPD ${c.spd}`, x + 4, y + 51);
    ctx.fillText(`MOV ${c.mov}   RNG ${c.minR}–${c.maxR}${terr.sight && c.maxR >= 2 ? '+1 hill' : ''}   CRIT ${c.crit}%   on ${terr.name}`, x + 4, y + 72);
    ctx.fillStyle = GOLD; ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(`★ ${c.ability.name}${unit.cd > 0 ? ` (ready in ${unit.cd})` : ' — ready'}`, x + 4, y + 94);
    ctx.fillStyle = DIM; ctx.font = '600 12.5px system-ui, sans-serif';
    wrap(ctx, c.ability.text, x + 4, y + 111, w - 4, 15, 1);
  } else {
    ctx.fillStyle = DIM; ctx.font = '600 15px system-ui, sans-serif';
    wrap(ctx, 'Click a hero to see move + attack range. Blue = move (cost shown), red = attack band.', x + 4, y + 30, w - 8, 20, 3);
    wrap(ctx, 'Forest/ruin = cover. Hill = +1 range. Flank for +dmg. Check the forecast before you strike!', x + 4, y + 92, w - 8, 20, 2);
  }
  y += 130;

  // Forecast box
  if (view.forecast) {
    const f = view.forecast;
    ctx.fillStyle = '#3a2a1c';
    roundRect(ctx, x - 6, y, w + 12, 74, 10); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6;
    roundRect(ctx, x - 6, y, w + 12, 74, 10); ctx.stroke();
    ctx.fillStyle = GOLD; ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText(`⚔ ${f.attacker} → ${f.defender}${f.flanked ? '  · FLANKED!' : ''}`, x + 4, y + 24);
    ctx.fillStyle = INK; ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText(`${f.hit}% hit · ${f.dmg} dmg · ${f.crit}% crit${f.kills ? ' · LETHAL' : ''}`, x + 4, y + 48);
    ctx.fillStyle = DIM; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(f.counter
      ? `Counter: ${f.counter.hit}% for ${f.counter.dmg} dmg — click again to strike`
      : 'No counter possible — click again to strike', x + 4, y + 67);
    y += 86;
  } else if (view.hint) {
    ctx.fillStyle = '#262a36';
    roundRect(ctx, x - 6, y, w + 12, 46, 10); ctx.fill();
    ctx.fillStyle = INK; ctx.font = '700 14.5px system-ui, sans-serif';
    wrap(ctx, view.hint, x + 4, y + 20, w - 8, 18, 2);
    y += 58;
  }

  // Buttons (rects owned by main.js so hit-testing matches pixels exactly)
  for (const btn of view.buttons) {
    ctx.save();
    if (!btn.enabled) ctx.globalAlpha = 0.38;
    ctx.fillStyle = btn.primary ? '#8a5a14' : '#2e3342';
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.fill();
    ctx.strokeStyle = btn.primary ? GOLD : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `800 ${btn.label.length > 19 ? 13 : 15}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 5.5);
    ctx.restore();
  }
  ctx.textAlign = 'left';

  // Battle log
  const logY = BOARD_Y + BOARD_H * TILE - 132;
  ctx.fillStyle = DIM; ctx.font = '800 11.5px system-ui, sans-serif';
  ctx.fillText('BATTLE LOG', x, logY);
  ctx.font = '600 13px system-ui, sans-serif';
  const lines = state.log.slice(-6);
  lines.forEach((line, i) => {
    ctx.fillStyle = i === lines.length - 1 ? INK : DIM;
    const text = line.length > 56 ? line.slice(0, 55) + '…' : line;
    ctx.fillText(text, x, logY + 20 + i * 17);
  });
}

function drawBanner(ctx, view, time) {
  if (!view.banner) return;
  const age = (time - view.banner.born) / view.banner.life;
  if (age < 0 || age > 1) return;
  const alpha = age < 0.15 ? age / 0.15 : age > 0.8 ? (1 - age) / 0.2 : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  // Banner rides the top of the board so it never hides the units it announces.
  const by = BOARD_Y + 10;
  ctx.fillStyle = 'rgba(14,15,20,0.85)';
  ctx.fillRect(BOARD_X, by, BOARD_W * TILE, 84);
  ctx.fillStyle = GOLD; ctx.fillRect(BOARD_X, by, BOARD_W * TILE, 3);
  ctx.fillRect(BOARD_X, by + 81, BOARD_W * TILE, 3);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK; ctx.font = '900 38px Georgia, serif';
  ctx.fillText(view.banner.title, BOARD_X + BOARD_W * TILE / 2, by + 44);
  if (view.banner.sub) {
    ctx.fillStyle = DIM; ctx.font = '700 15.5px system-ui, sans-serif';
    ctx.fillText(view.banner.sub, BOARD_X + BOARD_W * TILE / 2, by + 69);
  }
  ctx.restore();
}

function drawEndOverlay(ctx, view) {
  const { state } = view;
  if (!state.over) return;
  ctx.fillStyle = 'rgba(10,11,15,0.62)';
  ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W * TILE, BOARD_H * TILE);
  const cx = BOARD_X + BOARD_W * TILE / 2;
  ctx.fillStyle = '#1d2029';
  roundRect(ctx, cx - 270, 196, 540, 330, 16); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4;
  roundRect(ctx, cx - 270, 196, 540, 330, 16); ctx.stroke();
  ctx.textAlign = 'center';
  const won = state.phase === 'won';
  ctx.fillStyle = won ? GOLD : '#ff8a70';
  ctx.font = '900 52px Georgia, serif';
  ctx.fillText(won ? 'VICTORY' : 'DEFEAT', cx, 268);
  if (won) {
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillStyle = GOLD;
    ctx.fillText('★'.repeat(state.stars) + '☆'.repeat(3 - state.stars), cx, 316);
  }
  ctx.fillStyle = INK; ctx.font = '700 16.5px system-ui, sans-serif';
  const heroesLeft = state.units.filter((u) => u.side === 'hero' && u.hp > 0).length;
  ctx.fillText(`${state.turn} turns · ${state.kills} foes felled · ${heroesLeft} heroes standing`, cx, 356);
  ctx.font = '900 30px system-ui, sans-serif'; ctx.fillStyle = GOLD;
  ctx.fillText(`SCORE ${state.finalScore}`, cx, 402);
  ctx.fillStyle = DIM; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(won
    ? (state.missionIndex < MISSIONS.length - 1 ? 'The banner advances. Next mission unlocked!' : 'The Cinder Throne is yours. The ember war is over.')
    : 'The ember dims… but banners can be raised again.', cx, 436);
  for (const btn of view.endButtons || []) {
    ctx.fillStyle = btn.primary ? '#8a5a14' : '#2e3342';
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.fill();
    ctx.strokeStyle = btn.primary ? GOLD : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.8;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 9); ctx.stroke();
    ctx.fillStyle = INK; ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 6);
  }
}

export function drawBattle(ctx, view, time) {
  const { state } = view;
  ctx.fillStyle = '#101218';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) drawTile(ctx, state, x, y, time);
  drawOverlays(ctx, view, time);
  const sorted = [...state.units].filter((u) => u.hp > 0).sort((a, b) => a.y - b.y);
  for (const unit of sorted) {
    const pos = view.unitPos?.get(unit.id) || tileCenter(unit.x, unit.y);
    drawUnit(ctx, unit, pos, view, time);
  }
  drawFx(ctx, view, time);
  ctx.strokeStyle = 'rgba(255,185,53,0.5)'; ctx.lineWidth = 2.5;
  ctx.strokeRect(BOARD_X - 1, BOARD_Y - 1, BOARD_W * TILE + 2, BOARD_H * TILE + 2);
  drawTopBar(ctx, view);
  drawPanel(ctx, view);
  drawBanner(ctx, view, time);
  drawEndOverlay(ctx, view);
  if (view.paused) drawPause(ctx, view);
  if (view.help) drawHelp(ctx);
}

function drawPause(ctx, view) {
  ctx.fillStyle = 'rgba(10,11,15,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = INK; ctx.font = '900 48px Georgia, serif';
  ctx.fillText('PAUSED', VIEW_W / 2, 300);
  ctx.fillStyle = DIM; ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(`Sound ${view.muted ? 'OFF' : 'ON'} · Press P or Esc to resume · M mute · R restart · H help`, VIEW_W / 2, 340);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(10,11,15,0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#1d2029';
  roundRect(ctx, 290, 70, 700, 580, 16); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
  roundRect(ctx, 290, 70, 700, 580, 16); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD; ctx.font = '900 30px Georgia, serif';
  ctx.fillText('How to command the banner', 330, 122);
  const rows = [
    ['Mouse', 'Click hero → blue tile to move → red foe to see forecast → click foe again to strike.'],
    ['Ability ★', 'Button or Q: Shieldwall, Arrow Rain, Emberburst, Dawn Mend, charges & smoke steps.'],
    ['Keys', 'Arrows/WASD cursor · Enter confirm · Tab next hero · E end turn · Esc cancel/pause.'],
    ['Terrain', 'Thornwood +2 DEF/+18 evade · Hill +1 range · Ruin +3 DEF & mends · Lava burns 3/turn.'],
    ['Flanking', 'Attack a foe another hero stands beside: +12 hit, +2 dmg, +8 crit.'],
    ['Counters', 'A surviving defender in range strikes back. Archers cannot counter up close.'],
    ['Win', 'Fell every foe before the turn limit. Stars: win + beat par + no hero falls.'],
    ['Sound', 'M mutes the synth cues and ember drone. R restarts the mission.'],
  ];
  let y = 168;
  for (const [k, v] of rows) {
    ctx.fillStyle = GOLD; ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(k, 330, y);
    ctx.fillStyle = INK; ctx.font = '600 15.5px system-ui, sans-serif';
    y = wrap(ctx, v, 440, y, 510, 20, 2) + 14;
  }
  ctx.fillStyle = DIM; ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Press H or Esc to close', VIEW_W / 2, 622);
}

// Title / mission-select screen over a dimmed Ember Ford.
export function drawMenu(ctx, view, time) {
  const { state } = view;
  ctx.fillStyle = '#101218';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) drawTile(ctx, state, x, y, time);
  for (const unit of state.units.filter((u) => u.hp > 0)) {
    drawUnit(ctx, unit, tileCenter(unit.x, unit.y), { ...view, selectedId: null }, time);
  }
  // Ember motes drift over the whole backdrop so no corner sits empty.
  for (let i = 0; i < 90; i++) {
    const ex = speckle(i, 7, 3) * VIEW_W;
    const ey = (speckle(7, i, 5) * VIEW_H + time / (26 + (i % 5) * 9)) % VIEW_H;
    ctx.fillStyle = `rgba(255,${150 + (i % 4) * 24},60,${0.25 + speckle(i, i, 1) * 0.5})`;
    ctx.beginPath(); ctx.arc(ex, VIEW_H - ey, 1.4 + speckle(i, 2, 8) * 2.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(10,11,16,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD; ctx.font = '900 64px Georgia, serif';
  ctx.fillText('EMBER BANNER', VIEW_W / 2, 128);
  ctx.fillStyle = INK; ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText('T A C T I C S', VIEW_W / 2, 164);
  ctx.fillStyle = DIM; ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Six heroes. Three battlefields. One banner that refuses to burn.', VIEW_W / 2, 198);
  view.missionCards.forEach((card, i) => {
    const m = MISSIONS[i];
    ctx.save();
    if (!card.unlocked) ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#1d2029';
    roundRect(ctx, card.x, card.y, card.w, card.h, 14); ctx.fill();
    ctx.strokeStyle = card.unlocked ? GOLD : 'rgba(255,255,255,0.2)'; ctx.lineWidth = 2.2;
    roundRect(ctx, card.x, card.y, card.w, card.h, 14); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = GOLD; ctx.font = '900 21px Georgia, serif';
    ctx.fillText(m.name, card.x + 22, card.y + 40);
    ctx.fillStyle = INK; ctx.font = '600 15px system-ui, sans-serif';
    wrap(ctx, m.intro, card.x + 22, card.y + 70, card.w - 44, 20, 3);
    const features = [
      'Ashwater + stone bridge choke-point.\nHills extend your archers. Ruins mend.',
      'Thornwood cover everywhere: +2 DEF,\n+18 evade. Wren the Scout joins you.',
      'Lava cracks burn 3 HP a turn.\nVharok the Cinder Warlord awaits.',
    ][i];
    ctx.fillStyle = GOLD; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('BATTLEFIELD', card.x + 22, card.y + 148);
    ctx.fillStyle = DIM; ctx.font = '600 14.5px system-ui, sans-serif';
    features.split('\n').forEach((line, li) => ctx.fillText(line, card.x + 22, card.y + 172 + li * 20));
    ctx.fillStyle = GOLD; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('OBJECTIVE', card.x + 22, card.y + 224);
    ctx.fillStyle = INK; ctx.font = '600 14.5px system-ui, sans-serif';
    wrap(ctx, m.objective, card.x + 22, card.y + 248, card.w - 44, 19, 2);
    ctx.fillStyle = DIM; ctx.font = '700 14px system-ui, sans-serif';
    const best = view.progress.best[i];
    ctx.fillText(card.unlocked
      ? `${m.heroes.length} heroes vs ${m.foes.length} foes · par ${m.par} turns${best ? ` · best ${best.score} ${'★'.repeat(best.stars)}` : ''}`
      : '🔒 Win the previous mission to unlock', card.x + 22, card.y + card.h - 24);
    ctx.restore();
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = DIM; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Mouse + keyboard · H for help · M mute · progress saves on this device', VIEW_W / 2, 682);
  if (view.help) drawHelp(ctx);
}
export { key };
