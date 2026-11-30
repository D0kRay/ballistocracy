export type BiomeId = 'jungle' | 'desert' | 'snow' | 'city' | 'industrial' | 'volcano';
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
  mid: string;
  near: string;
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
    far: '#2f74b4', mid: '#1c568e', near: '#103a60',
    dirt: '#5c4020', dirtDark: '#2c1c0c', top: '#78d022', topDark: '#357c14',
    brick: '#7e7050', brickDark: '#453b26', wood: '#a06c34', metal: '#6a7480', weather: 'none', liquid: '#7cf04a', rock: '#6c5c40', structure: 'temple', vines: '#4c9c1c',
  },
  {
    id: 'desert', name: 'DESERT', skyTop: '#168cc8', skyBottom: '#ffd478', sun: '#fff8cc', cloud: '#fff0d0',
    far: '#e4805a', mid: '#bc4c30', near: '#702018',
    dirt: '#c46c2c', dirtDark: '#6c2c10', top: '#ffd454', topDark: '#e08c24',
    brick: '#e0a054', brickDark: '#8c4c24', wood: '#8c5424', metal: '#7a7468', weather: 'sand', liquid: '#7cf04a', rock: '#b45830', structure: 'sandstone', vines: null,
  },
  {
    id: 'snow', name: 'ARCTIC', skyTop: '#123c98', skyBottom: '#9cdcff', sun: '#fff4e0', cloud: '#e4f4ff',
    far: '#6c98dc', mid: '#2c5ca4', near: '#12285c',
    dirt: '#425884', dirtDark: '#1a2444', top: '#ffffff', topDark: '#8cbcf4',
    brick: '#8cb4dc', brickDark: '#42608c', wood: '#8c5c34', metal: '#7a8898', weather: 'snow', liquid: '#7ce0f0', rock: '#4c6c9c', structure: 'icestone', vines: '#c8ecff',
  },
  {
    id: 'city', name: 'RUINED CITY', skyTop: '#22104c', skyBottom: '#ff687c', sun: '#ffe0a8', cloud: '#b84c8c',
    far: '#643080', mid: '#341854', near: '#140828',
    dirt: '#524c68', dirtDark: '#221e34', top: '#a49cbc', topDark: '#645c7c',
    brick: '#c45040', brickDark: '#6c2430', wood: '#8c5c3c', metal: '#5a6478', weather: 'rain', liquid: '#7cf04a', rock: '#48425c', structure: 'concrete', vines: null,
  },
  {
    id: 'industrial', name: 'FACTORY', skyTop: '#0a4454', skyBottom: '#f4ac38', sun: '#ffec90', cloud: '#d4b454',
    far: '#386c60', mid: '#1c4448', near: '#08201f',
    dirt: '#5c4434', dirtDark: '#261a18', top: '#a8b4bc', topDark: '#5c6870',
    brick: '#b46c3c', brickDark: '#5c3420', wood: '#9c7034', metal: '#6e7c84', weather: 'smog', liquid: '#b8f040', rock: '#485460', structure: 'rust', vines: null,
  },
  {
    id: 'volcano', name: 'VOLCANO', skyTop: '#1c0630', skyBottom: '#ff5414', sun: null, cloud: '#7c2440',
    far: '#681830', mid: '#34081c', near: '#16020e',
    dirt: '#3c2834', dirtDark: '#180a14', top: '#8c3c30', topDark: '#481820',
    brick: '#644454', brickDark: '#30202c', wood: '#7a4a2a', metal: '#5a5060', weather: 'ash', liquid: '#ff7020', rock: '#362434', structure: 'basalt', vines: '#5a3a2a',
  },
];

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const c = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + [c(16), c(8), c(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** sunset per biome: sky top, horizon, sun, cloud, then the far, mid and near silhouettes */
const DUSK: Record<BiomeId, [string, string, string, string, string, string, string]> = {
  jungle: ['#c02f1a', '#f69116', '#ffd050', '#f26924', '#bf4a1d', '#892c15', '#51180d'],
  desert: ['#7c1458', '#ff7c20', '#ffe060', '#ff5c48', '#c43848', '#7c1c3c', '#3c0c24'],
  snow: ['#2c1c70', '#ff94a0', '#ffe4c0', '#e46cb4', '#8c68c4', '#4c3c8c', '#1c1450'],
  city: ['#10082c', '#f43c8c', '#ffb0d0', '#8c2c8c', '#4c1c6c', '#240c48', '#0c041c'],
  industrial: ['#241438', '#f4642c', '#ffc060', '#a8482c', '#5c2c44', '#341a34', '#14081c'],
  volcano: ['#0c0224', '#e42c24', '#ffb060', '#5c1048', '#4c0c30', '#26041c', '#0e010c'],
};

/** recolour the sky/background layers for dusk or night */
export function biomeAt(b: Biome, tod: 'day' | 'dusk' | 'night'): Biome {
  if (tod === 'dusk') {
    const [skyTop, skyBottom, sun, cloud, far, mid, near] = DUSK[b.id];
    return { ...b, skyTop, skyBottom, sun, cloud, far, mid, near };
  }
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
