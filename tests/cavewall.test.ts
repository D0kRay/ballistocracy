import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/World';
import { blankLevel, levelFromFile } from '../src/world/levelFormat';
import { T } from '../src/world/tiles';

describe('dug-out ground', () => {
  it('leaves cave wall below the surface and sky above it', () => {
    const w = new World(levelFromFile(blankLevel(40)), [{ pid: 0, hero: 0, name: 'A' }], 3);
    const g = w.grid;
    const top = g.groundTopRow(10);
    for (let y = top; y < top + 5; y++) {
      g.set(10, y, T.DIRT);
      g.back[y * g.w + 10] = 0;
    }
    expect(g.groundTopRow(10)).toBe(top);
    for (let y = top; y < top + 5; y++) g.damage(10, y, 999);
    expect(g.getBack(10, top)).toBe(0);
    expect(g.getBack(10, top + 1)).toBe(0);
    expect(g.getBack(10, top + 2)).toBe(1);
    expect(g.getBack(10, top + 4)).toBe(1);
  });
});
