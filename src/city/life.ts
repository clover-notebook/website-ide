import { noiseAt } from "../loading/math.ts";
import type { Cat, Firework } from "./draw.ts";
import { firstFrom, type City } from "./plan.ts";

// What happens in the street while nobody touches it, and the cat, which walks
// over the roofs to the house that is selected.

/** How high the cat stands here. It jumps over a gap between two houses. */
export function roofAt(city: City, x: number) {
  const { buildings } = city;
  const index = firstFrom(city, x);
  const building = buildings[index];
  if (building && x >= building.left) return building.height;
  const before = buildings[index - 1];
  const gap =
    before && building ? building.left - before.left - before.width : Infinity;
  return gap < 6 ? Math.max(before.height, building.height) : 0;
}

export function moveCat(cat: Cat, city: City, goal: number, seconds: number) {
  const far = goal - cat.x;
  cat.walking = Math.abs(far) > 0.5;
  if (cat.walking) {
    cat.way = Math.sign(far);
    // Runs when the way is long, so nobody has to wait for it.
    const pace = Math.min(140, 14 + Math.abs(far) * 1.4);
    cat.x += cat.way * Math.min(Math.abs(far), pace * seconds);
  }
  const roof = roofAt(city, cat.x);
  cat.up += (roof - cat.up) * (1 - Math.exp(-seconds * 11));
  if (Math.abs(roof - cat.up) < 0.05) cat.up = roof;
}

export const lifetime = 2;
export const launch = (x: number, row: number, time: number): Firework => ({
  x,
  row,
  start: time,
  seed: Math.floor(noiseAt(Math.floor(time * 1000)) * 1000),
});
