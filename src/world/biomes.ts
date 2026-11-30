export type BiomeId = 'jungle' | 'desert' | 'snow' | 'city' | 'industrial' | 'volcano';
export type FarShape = 'mountains' | 'dunes' | 'skyline' | 'factories' | 'peaks' | 'volcano';
export type NearShape = 'palms' | 'cacti' | 'pines' | 'rubble' | 'pipes' | 'rocks';
export type Structure = 'temple' | 'sandstone' | 'icestone' | 'concrete' | 'rust' | 'basalt';
export type Weather = 'none' | 'rain' | 'sand' | 'snow' | 'ash' | 'smog';

export interface Biome {
  id: BiomeId;
  name: string;
  skyTop: string;
  skyBottom: string;
  sun: string | null;
  cloud: string;
  far: string;
  farShape: FarShape;
  mid: string;
  near: string;
  nearShape: NearShape;
  dirt: string;
  dirtDark: string;
  top: string; // grass / sand / snow cap
  topDark: string;
  brick: string;
  brickDark: string;
  wood: string;
  metal: string;
  weather: Weather;
  liquid: string; // acid / lava pools
  rock: string; // natural rock strata
  structure: Structure; // look of BRICK blocks
  vines: string | null; // hanging growth under overhangs
}

export const BIOMES: readonly Biome[] = [
  {
    id: 'jungle', name: 'JUNGLE', skyTop: '#2680d8', skyBottom: '#6cc0f2', sun: null, cloud: '#a4dcfc',
    far: '#2f74b4', farShape: 'mountains', mid: '#1c568e', near: '#103a60', nearShape: 'palms',
    dirt: '#5c4020', dirtDark: '#2c1c0c', top: '#78d022', topDark: '#357c14',
    brick: '#7e7050', brickDark: '#453b26', wood: '#a06c34', metal: '#6a7480', weather: 'none', liquid: '#7cf04a', rock: '#6c5c40', structure: 'temple', vines: '#4c9c1c',
  },
  {
    id: 'desert', name: 'DESERT', skyTop: '#e07a30', skyBottom: '#f8d890', sun: '#fff8d0', cloud: '#f8e8c8',
    far: '#c08050', farShape: 'dunes', mid: '#b06a3a', near: '#6a3a1e', nearShape: 'cacti',
    dirt: '#c8964e', dirtDark: '#8a6030', top: '#f0d08a', topDark: '#c8a060',
    brick: '#b8885a', brickDark: '#7a5432', wood: '#8a5a2a', metal: '#7a7468', weather: 'sand', liquid: '#7cf04a', rock: '#a07850', structure: 'sandstone', vines: null,
  },
  {
    id: 'snow', name: 'ARCTIC', skyTop: '#5878b0', skyBottom: '#d8e4f0', sun: null, cloud: '#f0f4ff',
    far: '#9aaccc', farShape: 'peaks', mid: '#6a80a8', near: '#2a3a52', nearShape: 'pines',
    dirt: '#6e625a', dirtDark: '#463c38', top: '#f4f8ff', topDark: '#b8c8e0',
    brick: '#8890a0', brickDark: '#545a68', wood: '#7a5a3a', metal: '#7a8898', weather: 'snow', liquid: '#7ce0f0', rock: '#5a6070', structure: 'icestone', vines: '#d0e8ff',
  },
  {
    id: 'city', name: 'RUINED CITY', skyTop: '#2a1a48', skyBottom: '#d0607a', sun: '#ffd0a0', cloud: '#a06080',
    far: '#4a2a5a', farShape: 'skyline', mid: '#2e1c3c', near: '#140c1c', nearShape: 'rubble',
    dirt: '#5a5458', dirtDark: '#38343a', top: '#7a7478', topDark: '#5a5458',
    brick: '#9a4a3a', brickDark: '#5e2a22', wood: '#7a5a3a', metal: '#5a6470', weather: 'rain', liquid: '#7cf04a', rock: '#4a4a50', structure: 'concrete', vines: null,
  },
  {
    id: 'industrial', name: 'FACTORY', skyTop: '#5a4a2a', skyBottom: '#d8a050', sun: '#ffe080', cloud: '#a08a60',
    far: '#6a5a3a', farShape: 'factories', mid: '#4a3e28', near: '#221c14', nearShape: 'pipes',
    dirt: '#5e4e3a', dirtDark: '#3a3024', top: '#8a8c88', topDark: '#55585a',
    brick: '#7a6a5a', brickDark: '#4a3e34', wood: '#8a6a3a', metal: '#6e7478', weather: 'smog', liquid: '#b8f040', rock: '#4e463c', structure: 'rust', vines: null,
  },
  {
    id: 'volcano', name: 'VOLCANO', skyTop: '#1a0a0a', skyBottom: '#c03a1a', sun: null, cloud: '#5a2a20',
    far: '#4a1a14', farShape: 'volcano', mid: '#30100c', near: '#140606', nearShape: 'rocks',
    dirt: '#4a3a34', dirtDark: '#2a201c', top: '#6a4a3a', topDark: '#4a3028',
    brick: '#5a4a44', brickDark: '#362c28', wood: '#6a4a2a', metal: '#5a5458', weather: 'ash', liquid: '#ff7020', rock: '#2e2828', structure: 'basalt', vines: '#5a3a2a',
  },
];

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const c = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + [c(16), c(8), c(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** recolour the sky/background layers for dusk or night */
export function biomeAt(b: Biome, tod: 'day' | 'dusk' | 'night'): Biome {
  if (tod === 'dusk')
    return {
      ...b,
      // saturated orange-red sunset: each silhouette layer a step darker
      skyTop: mix(b.skyTop, '#c42404', 0.9), skyBottom: mix(b.skyBottom, '#ff9208', 0.92), sun: '#ffd050',
      cloud: mix(b.cloud, '#ff6410', 0.9), far: mix(b.far, '#d04408', 0.86), mid: mix(b.mid, '#9c2804', 0.86), near: mix(b.near, '#5c1604', 0.82),
    };
  if (tod === 'night' && b.id === 'volcano')
    return { ...b, skyTop: '#08040a', skyBottom: '#7a2010', sun: '#ffd0b0', cloud: '#4a1e1a', far: mix(b.far, '#200808', 0.3), mid: mix(b.mid, '#100404', 0.3) };
  if (tod === 'night')
    return {
      ...b,
      skyTop: mix(b.skyTop, '#060818', 0.8), skyBottom: mix(b.skyBottom, '#24345e', 0.75), sun: '#e8ecff',
      cloud: mix(b.cloud, '#3a4468', 0.75), far: mix(b.far, '#18203a', 0.6), mid: mix(b.mid, '#101628', 0.6), near: mix(b.near, '#080a14', 0.5),
    };
  return b;
}

export function biomeById(id: BiomeId): Biome {
  return BIOMES.find((b) => b.id === id) ?? BIOMES[0];
}
