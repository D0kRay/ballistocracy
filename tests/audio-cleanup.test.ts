import { afterAll, describe, expect, it, vi } from 'vitest';
import { Music, TRACKS } from '../src/audio/Music';
import { playSfx } from '../src/audio/Sfx';
import type { SfxName } from '../src/sim/types';

// A stand-in for WebAudio that only tracks which nodes are still wired up.

const param = () => ({
  value: 0,
  setValueAtTime() {},
  linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {},
  setTargetAtTime() {},
});

class FakeNode {
  connected = false;
  onended: (() => void) | null = null;
  gain = param();
  frequency = param();
  detune = param();
  Q = param();
  pan = param();
  delayTime = param();
  threshold = param();
  knee = param();
  ratio = param();
  attack = param();
  release = param();
  connect(to: unknown) {
    this.connected = true;
    return to;
  }
  disconnect() {
    this.connected = false;
  }
  start() {}
  stop() {}
}

class FakeContext {
  static nodes: FakeNode[] = [];
  sampleRate = 8000;
  currentTime = 1;
  state = 'running';
  destination = new FakeNode();
  private node = () => {
    const n = new FakeNode();
    FakeContext.nodes.push(n);
    return n;
  };
  createGain = this.node;
  createOscillator = this.node;
  createBufferSource = this.node;
  createBiquadFilter = this.node;
  createWaveShaper = this.node;
  createStereoPanner = this.node;
  createDynamicsCompressor = this.node;
  createDelay = this.node;
  createConvolver = this.node;
  createBuffer(_ch: number, len: number) {
    const d = new Float32Array(len);
    return { sampleRate: this.sampleRate, getChannelData: () => d };
  }
}

const endAll = (nodes: FakeNode[]) => nodes.forEach((n) => n.onended?.());

describe('finished sounds are disconnected', () => {
  afterAll(() => vi.unstubAllGlobals());

  for (const name of Object.keys(TRACKS)) {
    it(`music: ${name}`, () => {
      FakeContext.nodes = [];
      const c = new FakeContext();
      const m = new Music();
      m.start(c as unknown as BaseAudioContext, c.destination as unknown as AudioNode, 0, [name]);
      const bus = new Set(FakeContext.nodes);
      m.schedule(120);
      for (const g of (m as unknown as { sends: Map<string, FakeNode> }).sends.values()) bus.add(g);
      const voices = FakeContext.nodes.filter((n) => !bus.has(n));
      expect(voices.length).toBeGreaterThan(0);
      endAll(voices);
      expect(voices.filter((n) => n.connected).length).toBe(0);
    });
  }

  it('sound effects', () => {
    vi.stubGlobal('AudioContext', FakeContext);
    FakeContext.nodes = [];
    playSfx('beep'); // creates the context and its master gain
    const first = FakeContext.nodes.slice(0, 1);
    const names: SfxName[] = ['shoot', 'boom', 'bigboom', 'pickup', 'rescue', 'horn', 'door'];
    for (const n of names) playSfx(n);
    const voices = FakeContext.nodes.filter((n) => !first.includes(n));
    expect(voices.length).toBeGreaterThan(0);
    endAll(voices);
    expect(voices.filter((n) => n.connected).length).toBe(0);
  });
});
