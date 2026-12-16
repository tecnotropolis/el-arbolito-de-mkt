/**
 * Christmas Battle — Units, Defenses, and Daily Poop Garden economy catalog.
 * Super-affordable Heart (❤️) prices so every participant can build armies,
 * defend their territory, and enjoy epic multiplayer territory battles!
 */
export const GARDEN_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours
export const GARDEN_REWARD_HEARTS = 100;
export const TERRITORY_REPAIR_COST = 10;

export const BATTLE_UNITS = [
  {
    key: 'siege_troops',
    role: 'attack',
    domain: 'ground',
    icon: '⚔️',
    name: '10 Tropas de Asedio',
    shortName: 'Tropas de Asedio',
    packSize: 10,
    price: 15,
    atk: 4,
    hp: 3,
    badge: 'Tierra · 10 unidades',
    desc: 'Escuadrón terrestre de Cyborgs, Hadas y Renos de guerra para asaltar territorios enemigos. Pueden morir en combate.',
  },
  {
    key: 'poop_elves',
    role: 'attack',
    domain: 'ground',
    icon: '💩',
    name: '8 Duendes Lanzapopó',
    shortName: 'Duendes Lanzapopó',
    packSize: 8,
    price: 10,
    atk: 5,
    hp: 2,
    badge: 'Tierra · 8 unidades',
    desc: 'Duendes traviesos que catapultean bombas de popó navideño para sabotear defensas terrestres enemigas.',
  },
  {
    key: 'medieval_planes',
    role: 'attack',
    domain: 'air',
    icon: '✈️',
    name: '2 Aviones Medievales Lanzacohetes',
    shortName: 'Aviones Medievales',
    packSize: 2,
    price: 20,
    atk: 16,
    hp: 10,
    badge: 'Aire · 2 aviones',
    desc: 'Biplanos medievales que disparan ráfagas de cohetes desde el cielo. Esquivan muros pero las Antiaéreas pueden derribarlos.',
  },
  {
    key: 'fire_dragons',
    role: 'attack',
    domain: 'air',
    icon: '🐉',
    name: '1 Dragón Lanzallamas',
    shortName: 'Dragón Lanzallamas',
    packSize: 1,
    price: 15,
    atk: 26,
    hp: 18,
    badge: 'Aire · 1 dragón',
    desc: 'Dragón de combate que incinera territorios y defensas enemigas con fuego. Vulnerable a baterías Antiaéreas.',
  },
  {
    key: 'anti_air',
    role: 'defense',
    domain: 'air',
    icon: '🎯',
    name: '2 Defensas Antiaéreas',
    shortName: 'Defensas AA',
    packSize: 2,
    price: 15,
    def: 18,
    hp: 14,
    badge: 'Defensa Aire · 2 torres',
    desc: 'Baterías antiaéreas automáticas que derriban Aviones Medievales y Dragones Lanzallamas enemigos.',
  },
  {
    key: 'ground_defense',
    role: 'defense',
    domain: 'ground',
    icon: '🏰',
    name: '2 Defensas Terrestres',
    shortName: 'Defensas Tierra',
    packSize: 2,
    price: 15,
    def: 20,
    hp: 16,
    badge: 'Defensa Tierra · 2 fuertes',
    desc: 'Murallas y cañones terrestres que detienen y eliminan Tropas de Asedio y Duendes Lanzapopó.',
  },
];

export const BATTLE_UNIT_MAP = Object.fromEntries(BATTLE_UNITS.map((u) => [u.key, u]));

export const EMPTY_BATTLE_STATE = {
  territoryHp: 100,
  conqueredBy: null,
  army: {
    siege_troops: 0,
    poop_elves: 0,
    medieval_planes: 0,
    fire_dragons: 0,
  },
  defenses: {
    anti_air: 0,
    ground_defense: 0,
  },
  garden: {
    plantedAt: null,
    harvestCount: 0,
  },
  stats: {
    wins: 0,
    defensesWon: 0,
    losses: 0,
    enemiesDestroyed: 0,
  },
};
