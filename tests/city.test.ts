import assert from "node:assert/strict";
import test from "node:test";
import { drawCity } from "../src/city/draw.ts";
import { launch, moveCat, roofAt } from "../src/city/life.ts";
import { firstFrom, placeAt, planCity, step } from "../src/city/plan.ts";
import { namesIn } from "../src/editor/names.ts";
import { createGrid } from "../src/loading/grid.ts";
import type { Doc } from "../src/model.ts";

const doc = (name: string, source = ""): Doc => ({ id: name, name, source });
const functions = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `int f${i}(void) { return ${i}; }\n`,
  ).join("");
function town(files: Doc[], most = 10) {
  const names = files.flatMap((file) =>
    file.name.endsWith(".c")
      ? namesIn(file.source, false).map((name) => ({ ...name, doc: file }))
      : [],
  );
  return planCity(files, names, most);
}
const some = [
  doc("src/b.c", functions(12)),
  doc("main.c", functions(3)),
  doc("src/a.h"),
  doc("read me.txt", "hello\n"),
];

test("the city has a square for each folder and a house for each file", () => {
  const city = town(some);
  assert.deepEqual(
    city.squares.map(({ folder }) => folder),
    ["", "src"],
  );
  assert.deepEqual(
    city.buildings.map(({ file, kind }) => [file.name, kind]),
    [
      ["main.c", "tower"],
      ["read me.txt", "house"],
      ["src/a.h", "spire"],
      ["src/b.c", "tower"],
    ],
  );
  let end = 0;
  for (const { left, width } of city.buildings) {
    assert.ok(left >= end);
    end = left + width;
  }
});

test("every function has a window of its own, also in a crowded file", () => {
  for (const count of [0, 1, 7, 40, 300]) {
    const [house] = town([doc("a.c", functions(count))]).buildings;
    assert.equal(house.windows.size, count);
    assert.deepEqual(
      [...house.windows.values()].map(({ name }) => name),
      Array.from({ length: count }, (_, i) => `f${i}`),
    );
    assert.ok(house.floors <= 10);
    for (const place of house.windows.keys())
      assert.ok(place >= 0 && place < house.across * house.floors);
  }
});

test("a click finds the house and its window", () => {
  const city = town(some);
  const index = 3;
  const house = city.buildings[index];
  const window = [...house.windows.keys()][5];
  const x = house.left + 2 + (window % house.across) * 3;
  const up = house.height - 2 - Math.floor(window / house.across) * 2;
  assert.deepEqual(placeAt(city, x, up), { building: index, window });
  assert.deepEqual(placeAt(city, house.left, 0), { building: index });
  assert.equal(placeAt(city, house.left - 1, 0), undefined);
  assert.equal(placeAt(city, x, house.height + 9), undefined);
  assert.equal(firstFrom(city, city.width), city.buildings.length);
});

test("arrow keys lead along the street and through the windows", () => {
  const city = town(some);
  assert.deepEqual(step(city, { building: 0 }, "ArrowLeft"), { building: 0 });
  assert.deepEqual(step(city, { building: 0 }, "End"), { building: 3 });
  const lit = [...city.buildings[0].windows.keys()];
  let place = step(city, { building: 0 }, "ArrowDown");
  assert.deepEqual(place, { building: 0, window: lit[0] });
  place = step(city, step(city, place, "ArrowDown"), "ArrowDown");
  assert.deepEqual(place, { building: 0, window: lit[2] });
  assert.equal(step(city, place, "ArrowDown").window, undefined);
  assert.equal(step(city, { building: 0 }, "ArrowUp").window, lit[2]);
  // A house without any window.
  assert.equal(step(city, { building: 2 }, "ArrowDown").window, undefined);
});

test("the cat reaches the roof of another house", () => {
  const city = town(some);
  const cat = { x: 0, up: 0, way: 1, walking: false };
  const { left, width, height } = city.buildings[3];
  for (let i = 0; i < 300; i++) moveCat(cat, city, left + width / 2, 1 / 30);
  assert.equal(cat.walking, false);
  assert.equal(cat.up, height);
  assert.equal(roofAt(city, 1), 0);
});

test("only the visible part of a huge city is drawn", () => {
  const city = town(
    Array.from({ length: 3000 }, (_, i) => doc(`d${i % 40}/f${i}.txt`, "x")),
  );
  const grid = createGrid(200, 50, 1.9);
  const start = performance.now();
  for (let i = 0; i < 20; i++)
    drawCity(grid, city, {
      left: city.width / 2,
      time: i,
      selected: { building: 1500 },
      broken: new Set(["d1/f1.txt"]),
      cat: { x: 0, up: 0, way: 1, walking: true },
      fireworks: [launch(city.width / 2, 5, i)],
    });
  const each = (performance.now() - start) / 20;
  assert.ok(each < 20, `${each} ms for a picture`);
  assert.ok(grid.light.some((light) => light > 0.5));
});
