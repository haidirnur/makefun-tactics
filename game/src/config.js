// Ember Banner Tactics — static design data: terrain, unit classes, abilities and the
// three hand-built missions. Pure data only; every rule that reads it lives in rules.js.

export const BOARD_W = 12;
export const BOARD_H = 9;

// Terrain legend used by the mission maps below.
// cost: movement points to enter. def: damage soaked while standing there.
// evade: hit-chance penalty for anyone shooting at a unit on this tile.
// sight: extra attack range granted to ranged units standing here (high ground).
export const TERRAIN = {
  '.': { name: 'Embergrass', cost: 1, def: 0, evade: 0, sight: 0, pass: true },
  '=': { name: 'Old Road', cost: 1, def: 0, evade: 0, sight: 0, pass: true },
  'T': { name: 'Thornwood', cost: 2, def: 2, evade: 18, sight: 0, pass: true },
  '^': { name: 'Cinder Hill', cost: 2, def: 1, evade: 8, sight: 1, pass: true },
  '#': { name: 'Banner Ruin', cost: 1, def: 3, evade: 10, sight: 0, pass: true, mend: 2 },
  '~': { name: 'Ashwater', cost: 99, def: 0, evade: 0, sight: 0, pass: false },
  'B': { name: 'Stone Bridge', cost: 1, def: 0, evade: 0, sight: 0, pass: true },
  '*': { name: 'Lava Crack', cost: 2, def: 0, evade: 0, sight: 0, pass: true, burn: 3 },
  'S': { name: 'Obsidian Wall', cost: 99, def: 0, evade: 0, sight: 0, pass: false },
};

// Every class: silhouette key (render.js), stats, weapon range band and one ability.
// ability.kind drives rules.js: guard | volley | blast | heal | dash | nova.
export const CLASSES = {
  vanguard: {
    label: 'Vanguard', side: 'hero', hp: 34, atk: 11, def: 5, spd: 5, mov: 4,
    minR: 1, maxR: 1, crit: 8, weapon: 'Ember Blade', shape: 'sword',
    ability: { name: 'Shieldwall', kind: 'guard', cd: 3, text: 'Self + adjacent allies gain +4 DEF until your next turn.' },
    blurb: 'Front-line wall. Holds bridges and ruins.',
  },
  lancer: {
    label: 'Lancer', side: 'hero', hp: 27, atk: 12, def: 3, spd: 7, mov: 5,
    minR: 1, maxR: 2, crit: 12, weapon: 'Banner Lance', shape: 'spear',
    ability: { name: 'Skylance Charge', kind: 'dash', cd: 3, text: 'Move again up to 3 tiles, then strike with +4 ATK this turn.' },
    blurb: 'Reach 2. Charges through gaps, strikes over allies.',
  },
  archer: {
    label: 'Ash Archer', side: 'hero', hp: 21, atk: 11, def: 2, spd: 8, mov: 4,
    minR: 2, maxR: 3, crit: 18, weapon: 'Yew Longbow', shape: 'bow',
    ability: { name: 'Arrow Rain', kind: 'volley', cd: 3, text: 'Rain arrows on a tile and its neighbours (range 3).' },
    blurb: 'Range 2–3, +1 from hills. Deadly, fragile up close.',
  },
  pyre: {
    label: 'Pyremancer', side: 'hero', hp: 20, atk: 13, def: 1, spd: 6, mov: 4,
    minR: 1, maxR: 2, crit: 10, weapon: 'Cinder Staff', shape: 'staff',
    ability: { name: 'Emberburst', kind: 'blast', cd: 3, text: 'Explode a 3×3 area (range 2); survivors burn.' },
    blurb: 'Splash fire that ignores half of DEF. Burns ground.',
  },
  cleric: {
    label: 'Dawn Cleric', side: 'hero', hp: 23, atk: 9, def: 2, spd: 6, mov: 4,
    minR: 1, maxR: 2, crit: 5, weapon: 'Sun Mace', shape: 'mace',
    ability: { name: 'Dawn Mend', kind: 'heal', cd: 2, text: 'Heal an ally in range 2 for 12 HP and cleanse burn.' },
    blurb: 'Keeps the banner standing. Smites at range 2.',
  },
  scout: {
    label: 'Thorn Scout', side: 'hero', hp: 24, atk: 10, def: 2, spd: 10, mov: 6,
    minR: 1, maxR: 1, crit: 25, weapon: 'Twin Thorns', shape: 'dagger',
    ability: { name: 'Smoke Step', kind: 'dash', cd: 2, text: 'Slip up to 4 tiles through enemies, +35 evade this turn.' },
    blurb: 'Fastest feet, sharpest crits. Flanks for bonus damage.',
  },
  brute: {
    label: 'Cinder Brute', side: 'foe', hp: 31, atk: 11, def: 4, spd: 4, mov: 4,
    minR: 1, maxR: 1, crit: 6, weapon: 'Slag Maul', shape: 'maul',
    ability: { name: 'Ground Slam', kind: 'blast', cd: 4, text: 'Slam the ground around itself.' },
    blurb: 'A wall of slag and spite.',
  },
  skirmisher: {
    label: 'Ash Skirmisher', side: 'foe', hp: 22, atk: 10, def: 2, spd: 9, mov: 6,
    minR: 1, maxR: 1, crit: 16, weapon: 'Hook Knives', shape: 'dagger',
    ability: { name: 'Smoke Step', kind: 'dash', cd: 3, text: 'Slip away after striking.' },
    blurb: 'Darts in, cuts, vanishes.',
  },
  hexbow: {
    label: 'Hexbow', side: 'foe', hp: 19, atk: 10, def: 1, spd: 7, mov: 4,
    minR: 2, maxR: 3, crit: 14, weapon: 'Hexwood Bow', shape: 'bow',
    ability: { name: 'Hex Rain', kind: 'volley', cd: 4, text: 'Rain cursed arrows.' },
    blurb: 'Picks heroes off from the treeline.',
  },
  ashcaller: {
    label: 'Ashcaller', side: 'foe', hp: 19, atk: 12, def: 1, spd: 6, mov: 4,
    minR: 1, maxR: 2, crit: 10, weapon: 'Ash Totem', shape: 'staff',
    ability: { name: 'Ashburst', kind: 'blast', cd: 4, text: 'Burst of burning ash.' },
    blurb: 'Calls the mountain down on you.',
  },
  warlord: {
    label: 'Cinder Warlord', side: 'foe', hp: 44, atk: 12, def: 4, spd: 6, mov: 4,
    minR: 1, maxR: 2, crit: 12, weapon: 'Thronebrand', shape: 'sword', boss: true,
    ability: { name: 'Cinder Nova', kind: 'nova', cd: 3, text: 'Ring of fire around the Warlord.' },
    blurb: 'The banner-burner. End him, end the war.',
  },
};

// Roster order is also the turn-order strip order inside each phase.
export const HERO_NAMES = {
  vanguard: 'Bram', lancer: 'Sella', archer: 'Ivo',
  pyre: 'Mira', cleric: 'Tomas', scout: 'Wren',
};
export const FOE_NAMES = ['Ghor', 'Vex', 'Malk', 'Sistra', 'Odo', 'Rusk', 'Yara', 'Fen'];

// Three missions, 12×9 each. Rows are terrain glyphs; spawns are [class, x, y].
export const MISSIONS = [
  {
    id: 'ford', name: 'Mission 1 · Ember Ford', par: 6, turnLimit: 12,
    objective: 'Defeat every cinder raider. Hold the bridge, use the hills.',
    intro: 'Raiders burned the toll-house at dawn. Take the ford back.',
    map: [
      '....T...^...',
      '..T....~~.T.',
      '.....=.~~...',
      '.^...=.BB.T.',
      '....T=.~~...',
      '..#..=.~~.^.',
      '.....=.~~...',
      '.T...=.~~.T.',
      '....^...#...',
    ],
    heroes: [['vanguard', 1, 4], ['lancer', 2, 3], ['archer', 1, 6], ['pyre', 2, 5], ['cleric', 0, 4]],
    foes: [['brute', 9, 3], ['skirmisher', 10, 5], ['hexbow', 10, 2], ['ashcaller', 9, 6], ['skirmisher', 10, 4]],
  },
  {
    id: 'thornwood', name: 'Mission 2 · Thornwood Ambush', par: 7, turnLimit: 12,
    objective: 'Survive the ambush. Thornwood gives cover: +2 DEF, +18 evade.',
    intro: 'The wood went quiet. Too quiet. Wren smells ash on the wind.',
    map: [
      '.TT...TT..^.',
      'T..T.T..T...',
      '..#..TT..T.T',
      '.T...==...T.',
      '...T.==.T...',
      '.T...==..#..',
      '..T.T==.T.T.',
      '.^..T...T...',
      '...T..TT..T.',
    ],
    heroes: [['vanguard', 5, 7], ['lancer', 6, 8], ['archer', 4, 8], ['pyre', 6, 7], ['cleric', 5, 8], ['scout', 7, 7]],
    foes: [['skirmisher', 2, 2], ['hexbow', 9, 1], ['brute', 6, 1], ['ashcaller', 3, 0], ['skirmisher', 10, 4], ['hexbow', 1, 5]],
  },
  {
    id: 'throne', name: 'Mission 3 · The Cinder Throne', par: 8, turnLimit: 14,
    objective: 'Defeat the Cinder Warlord and his guard. Lava burns: 3 HP a turn.',
    intro: 'One banner left standing. Carry it up the mountain.',
    map: [
      'S...*..*...S',
      '..^.*##*....',
      '....*..*..^.',
      '.T...==...T.',
      '....*=..*...',
      '.^..=..=..^.',
      '....=**=....',
      '..T.=..=.T..',
      '....=..=....',
    ],
    heroes: [['vanguard', 4, 8], ['lancer', 7, 8], ['archer', 3, 7], ['pyre', 8, 7], ['cleric', 5, 8], ['scout', 6, 8]],
    foes: [['warlord', 6, 1], ['brute', 4, 2], ['brute', 8, 2], ['ashcaller', 5, 0], ['hexbow', 2, 3], ['hexbow', 10, 3], ['skirmisher', 6, 4]],
  },
];

export const SCORE = { kill: 150, bossKill: 500, turnBonus: 120, hpKept: 6, flawless: 400 };
