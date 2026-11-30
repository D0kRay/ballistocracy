import Phaser from 'phaser';
import { ALLY_LOOKS } from '../sim/allies';
import { makeCharacter, type CharSpec } from './characters';

// Freed allies and the jetpack: generated at boot like the rest of the art.

/** rag prisoner clothes plus a green headband, so allies read as "on our side" */
const ALLY_SPECS: CharSpec[] = [
  { skin: '#e0a878', hair: '#6a6a6a', head: 'bandana', accent: '#38d058', shirt: '#c8c0a8', sleeves: false, pants: '#6a6460', boots: '#3a3a3a', build: 0 },
  { skin: '#a86c44', hair: '#1a1210', head: 'bandana', accent: '#38d058', shirt: '#98a8b8', sleeves: false, pants: '#4a5668', boots: '#2a2a2e', build: 0 },
  { skin: '#f0b888', hair: '#c87828', head: 'bandana', accent: '#38d058', shirt: '#c8a070', sleeves: true, pants: '#5e4c3a', boots: '#2e2418', build: 0 },
];

const PAL: Record<string, string> = {
  k: '#120c10', d: '#454a54', m: '#8a94a4', l: '#d0d8e4', r: '#d83420', R: '#8a1c14', y: '#f8d030',
};

const PACK_SIDE = [
  '.kkkk...',
  'kllmmkk.',
  'klmmmdk.',
  'krrrrRkk',
  'kyrrrRdk',
  'klmmmdkk',
  'klmmmdk.',
  'klmmddk.',
  '.kkkkk..',
  '..kdk...',
  '.kmmmk..',
];
const PACK_BACK = [
  '.kkk....kkk.',
  'klmdk..klmdk',
  'klmdkkkklmdk',
  'krrRkddkrrRk',
  'krrRkddkrrRk',
  'klmdkkkklmdk',
  'klmdk..klmdk',
  'klmdk..klmdk',
  '.kkk....kkk.',
  '.kdk....kdk.',
  'kmmmk..kmmmk',
];
const FLAME: string[][] = [
  ['.oyyo.', 'oywwyo', 'oywwyo', '.oyyo.', '.oyyo.', '..oo..', '..o...', '......'],
  ['.oyyo.', 'oywwyo', '.ywwy.', '.oyyo.', '..yy..', '..oyo.', '..oo..', '...o..'],
];
const FLAME_PAL: Record<string, string> = { w: '#ffffe0', y: '#ffd830', o: '#f86010' };

function sheet(scene: Phaser.Scene, key: string, frames: string[][], pal: Record<string, string>): void {
  const w = frames[0][0].length;
  const h = frames[0].length;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w * frames.length, h)!;
  const ctx = tex.getContext();
  frames.forEach((rows, f) => {
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = pal[row[x]];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(f * w + x, y, 1, 1);
      }
    });
    tex.add(f, 0, f * w, 0, w, h);
  });
  tex.refresh();
}

export function makeGear(scene: Phaser.Scene): void {
  for (let i = 0; i < ALLY_LOOKS; i++) makeCharacter(scene, `ally${i}`, ALLY_SPECS[i]);
  sheet(scene, 'jetpack', [PACK_SIDE], PAL);
  sheet(scene, 'jetpack_back', [PACK_BACK], PAL);
  sheet(scene, 'jetflame', FLAME, FLAME_PAL);
}
