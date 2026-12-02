// A tiny seeded random generator (mulberry32): the same seed always gives the
// same stream, so a screenshot staged with ?seed=1 renders the same frame
// every time. The live game seeds it from the URL or from Math.random once.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random number in [min, max) from a seeded stream. */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** Pick one entry of `list` from a seeded stream. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}
