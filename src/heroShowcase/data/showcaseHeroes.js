import { MLBB_HEROES } from '../../data/heroCatalog.js';

const MODEL_MAP = {
  jefe_supremo: './models/heroes/guerrero.glb',
  cyborg_elf: './models/heroes/cyborg.glb',
  battle_fairy: './models/heroes/hada.glb',
  fire_dragon: './models/heroes/dragon.glb',
  zombie_santa: './models/heroes/santa_zombi.glb',
  carnivore_unicorn: './models/heroes/unicornio.glb',
  elf_krampus: './models/heroes/krampus.glb',
  zombie_reindeer: './models/heroes/reno_zombi.glb',
  elf_noel: './models/heroes/noel.glb',
};

/**
 * Hero Showcase roster built around `public/models/heroes/guerrero.glb` (Guerrero / Jefe Supremo)
 * plus every playable hero in our app, complete with 4 Mobile Legends attributes and 4 animated skill slots.
 */
export const SHOWCASE_HEROES = MLBB_HEROES.map((h) => {
  const isWarrior = h.id === 'jefe_supremo';
  return {
    id: h.id,
    slug: isWarrior ? 'guerrero' : h.id,
    name: isWarrior ? 'Guerrero Supremo' : h.name,
    title: h.title,
    role: h.role,
    specialty: h.specialty,
    modelUrl: MODEL_MAP[h.id] || './models/heroes/guerrero.glb',
    portraitUrl: h.portraitUrl,
    accentHex: h.accentHex,
    rimHex: h.rimHex,
    scale: h.scale ? Math.min(2.05, 1.85 * Math.min(1.1, h.scale)) : 1.9,
    ownershipType: h.ownershipType,
    attributes: {
      durabilidad: h.stats.durability,
      ofensiva: h.stats.offense,
      efectoHabilidad: h.stats.effects,
      dificultad: h.stats.difficulty,
    },
    abilities: [
      {
        slot: 'basic',
        keyHint: 'BÁS',
        clipName: 'Basic_Attack',
        name: 'Ataque Básico',
        icon: '⚔️',
        cooldown: 1.4,
        color: h.accentHex,
        isUltimate: false,
        desc: `Ejecuta un combo cuerpo a cuerpo o disparo principal de ${h.name} (${h.combat.basicDmg} daño base).`,
      },
      {
        slot: 's1',
        keyHint: 'HAB 1',
        clipName: 'Skill_01',
        name: h.skills.s1.name,
        icon: h.skills.s1.icon,
        cooldown: Math.min(6, h.skills.s1.cd),
        color: '#38bdf8',
        isUltimate: false,
        desc: h.skills.s1.desc,
      },
      {
        slot: 's2',
        keyHint: 'HAB 2',
        clipName: 'Skill_01',
        name: h.skills.s2.name,
        icon: h.skills.s2.icon,
        cooldown: Math.min(8, h.skills.s2.cd),
        color: '#c084fc',
        isUltimate: false,
        desc: h.skills.s2.desc,
      },
      {
        slot: 'ult',
        keyHint: 'ULT',
        clipName: 'Ultimate',
        name: h.skills.ult.name,
        icon: h.skills.ult.icon,
        cooldown: Math.min(12, h.skills.ult.cd),
        color: '#f97316',
        isUltimate: true,
        desc: h.skills.ult.desc,
      },
    ],
  };
});

export const SHOWCASE_HERO_MAP = Object.fromEntries(SHOWCASE_HEROES.map((h) => [h.id, h]));
