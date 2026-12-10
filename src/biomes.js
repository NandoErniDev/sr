import { hash2, world } from './state.js';

export const BIOMES = {
  grass: { ground: 0x7cc94b, tree: 'round' },
  desert: { ground: 0xe4b76e, tree: 'cactus' },
  city: { ground: 0x7cc94b, pad: true },
  field: { ground: 0x9dc45a, tree: 'round' },
};

export function biomeFor(cx, cz) {
  if (cx === -1 && cz === 0) return 'field';
  if (cx === 0 && cz === -1) return 'city';
  if (cx === -1 && cz === -1) return 'city';
  if (cx === 0 && cz === 0) return 'city';
  if (cx === -1 && cz === 0) return 'desert';
  if (cx === 0 && cz === 1) return 'city';
  const h = hash2(cx, cz, 61 + world.seed) % 100;
  if (h < 42) return 'grass';
  if (h < 73) return 'city';
  return 'desert';
}
