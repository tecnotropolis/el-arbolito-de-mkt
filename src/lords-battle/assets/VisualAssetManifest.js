import { HERO_REGISTRY_MAP } from '../heroes/HeroRegistry.js';

/**
 * MÓDULO 1: VisualAssetManifest — Catálogo Oficial de Láminas Visuales de LORDS CHRISTMAS BATTLE
 * Conecta las 16 hojas A-Pose, láminas de armas PBR, láminas de ataques/VFX 3D y escenarios maestros
 * bajo `/assets/lords-battle/`, con generador SVG Dark Premium de respaldo automático (`onError`).
 */

export const ENVIRONMENT_ASSETS = {
  arenaValley: './assets/lords-battle/environments/arena_valle_basalto.jpg',
  showcasePedestal: './assets/lords-battle/environments/showcase_pedestal.jpg',
  arenaHudRef: './assets/lords-battle/environments/arena_live_hud_ref.jpg',
  showcaseUiRef: './assets/lords-battle/environments/showcase_ui_ref.jpg',
};

const WEAPON_SHEET_01_08 = './assets/lords-battle/weapons/weapons_01_08.jpg';
const WEAPON_SHEET_09_16 = './assets/lords-battle/weapons/weapons_09_16.jpg';

const WEAPON_MANIFEST = {
  '01_krampus_rex': { type: 'single', url: './assets/lords-battle/weapons/01_weapon_hookmace.jpg' },
  '02_magnus_cascanueces': { type: 'single', url: './assets/lords-battle/weapons/02_weapon_halberd.jpg' },
  '03_bjorn_escarcha': {
    type: 'dual',
    url: './assets/lords-battle/weapons/03a_weapon_shield.jpg',
    secondaryUrl: './assets/lords-battle/weapons/03b_weapon_mace.jpg',
  },
  '04_klaus_vanguardia': { type: 'single', url: './assets/lords-battle/weapons/04_weapon_greatsword.jpg' },
  '05_valkiria_noel': { type: 'single', url: './assets/lords-battle/weapons/05_weapon_lance.jpg' },
  '06_ragnar_reno_negro': { type: 'single', url: './assets/lords-battle/weapons/06_weapon_axe.jpg' },
  '07_nyx_carbon': { type: 'single', url: './assets/lords-battle/weapons/07_weapon_dagger.jpg' },
  '08_jack_cero': { type: 'single', url: './assets/lords-battle/weapons/08_weapon_scythe.jpg' },
  '09_kael_estrella_fugaz': { type: 'single', url: './assets/lords-battle/weapons/09_weapon_katana.jpg' },
  // Weapons 10..16 mapped with exact 4x2 CSS background-position coordinates on weapons_09_16.jpg!
  '10_seraphina_boreal': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '33.33% 0%', bgSize: '400% 200%' },
  '11_baltazar_arcano': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '66.66% 0%', bgSize: '400% 200%' },
  '12_ignis_chimenea': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '100% 0%', bgSize: '400% 200%' },
  '13_lyra_cascabel': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '0% 100%', bgSize: '400% 200%' },
  '14_orion_cazador': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '33.33% 100%', bgSize: '400% 200%' },
  '15_noelia_campana_oro': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '66.66% 100%', bgSize: '400% 200%' },
  '16_gizmo_taller': { type: 'sprite', sheet: WEAPON_SHEET_09_16, bgPos: '100% 100%', bgSize: '400% 200%' },
};

const ATTACK_MANIFEST = {
  '01_krampus_rex': { sheet: './assets/lords-battle/attacks/attacks_01_02.jpg', half: 'left' },
  '02_magnus_cascanueces': { sheet: './assets/lords-battle/attacks/attacks_01_02.jpg', half: 'right' },
  '03_bjorn_escarcha': { sheet: './assets/lords-battle/attacks/attacks_03_04.jpg', half: 'left' },
  '04_klaus_vanguardia': { sheet: './assets/lords-battle/attacks/attacks_03_04.jpg', half: 'right' },
  '05_valkiria_noel': { sheet: './assets/lords-battle/attacks/attacks_05_06.jpg', half: 'left' },
  '06_ragnar_reno_negro': { sheet: './assets/lords-battle/attacks/attacks_05_06.jpg', half: 'right' },
  '07_nyx_carbon': { sheet: './assets/lords-battle/attacks/attacks_07_08.jpg', half: 'left' },
  '08_jack_cero': { sheet: './assets/lords-battle/attacks/attacks_07_08.jpg', half: 'right' },
  '09_kael_estrella_fugaz': { sheet: './assets/lords-battle/attacks/attacks_09_10.jpg', half: 'left' },
  '10_seraphina_boreal': { sheet: './assets/lords-battle/attacks/attacks_09_10.jpg', half: 'right' },
  '11_baltazar_arcano': { sheet: './assets/lords-battle/attacks/attacks_11_12.jpg', half: 'left' },
  '12_ignis_chimenea': { sheet: './assets/lords-battle/attacks/attacks_11_12.jpg', half: 'right' },
  '13_lyra_cascabel': { sheet: './assets/lords-battle/attacks/attacks_13_14.jpg', half: 'left' },
  '14_orion_cazador': { sheet: './assets/lords-battle/attacks/attacks_13_14.jpg', half: 'right' },
  '15_noelia_campana_oro': { sheet: './assets/lords-battle/attacks/attacks_15_16.jpg', half: 'left' },
  '16_gizmo_taller': { sheet: './assets/lords-battle/attacks/attacks_15_16.jpg', half: 'right' },
};

const fallbackCache = new Map();

/**
 * Generates an inline SVG Dark Premium portrait/crest fallback so NO hero image can ever appear broken.
 */
export function createHeroFallbackDataUri(heroId) {
  if (fallbackCache.has(heroId)) return fallbackCache.get(heroId);
  const spec = HERO_REGISTRY_MAP[heroId];
  const color = spec?.elementHex || '#D4AF37';
  const num = spec?.num || '01';
  const initials = (spec?.name || 'LC')
    .split(' ')
    .map((w) => w[0] || '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220">
    <defs>
      <radialGradient id="g" cx="50%" cy="32%" r="68%">
        <stop offset="0%" stop-color="${color}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#07090E" stop-opacity="1"/>
      </radialGradient>
    </defs>
    <rect width="180" height="220" fill="url(#g)"/>
    <circle cx="90" cy="86" r="44" fill="#121722" stroke="#D4AF37" stroke-width="2.5"/>
    <text x="90" y="98" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-weight="900" font-size="34">${initials}</text>
    <text x="90" y="168" text-anchor="middle" fill="#D4AF37" font-family="system-ui,sans-serif" font-weight="800" font-size="14">#${num}</text>
  </svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  fallbackCache.set(heroId, uri);
  return uri;
}

/**
 * Returns the complete visual asset bundle (A-Pose portrait, PBR weapon plate/sprite, 3D attack half-plate, fallback)
 * for any of the 16 official Lords Christmas Battle heroes.
 */
export function getHeroVisualAssets(heroId) {
  const id = HERO_REGISTRY_MAP[heroId] ? heroId : '01_krampus_rex';
  const weapon = WEAPON_MANIFEST[id] || { type: 'sprite', sheet: WEAPON_SHEET_01_08, bgPos: '0% 0%', bgSize: '400% 200%' };
  const attack = ATTACK_MANIFEST[id] || { sheet: './assets/lords-battle/attacks/attacks_01_02.jpg', half: 'left' };

  return {
    heroId: id,
    aposeUrl: `./assets/lords-battle/heroes/${id}_apose.jpg`,
    // Smart upper-bust framing (`50% 14%`), tuned slightly for Klaus's dynamic portrait (`50% 22%`)
    aposeObjectPosition: id === '04_klaus_vanguardia' ? '50% 22%' : '50% 14%',
    fallbackUrl: createHeroFallbackDataUri(id),
    weapon,
    attack: {
      sheet: attack.sheet,
      half: attack.half,
      bgPos: attack.half === 'left' ? '0% 50%' : '100% 50%',
      bgSize: '200% 100%',
    },
  };
}

const heroIntroCache = new Map();

/**
 * Zero-404 probe for optional 3D entrance cinematic (`/assets/lords-battle/intros/<heroId>_intro.webm|.mp4`).
 * Caches result in memory so switching heroes never causes redundant network requests or browser 404 warnings.
 */
export async function fetchHeroIntroUrl(heroId) {
  const id = HERO_REGISTRY_MAP[heroId] ? heroId : '01_krampus_rex';
  if (heroIntroCache.has(id)) return heroIntroCache.get(id);
  try {
    const res = await fetch(`./api/assets/hero-intro/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      heroIntroCache.set(id, null);
      return null;
    }
    const data = await res.json();
    const url = data?.ok && data.hasIntro && data.url ? data.url : null;
    heroIntroCache.set(id, url);
    return url;
  } catch {
    heroIntroCache.set(id, null);
    return null;
  }
}
