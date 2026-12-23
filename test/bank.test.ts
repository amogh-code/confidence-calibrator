import assert from "node:assert/strict";
import { test } from "node:test";
import bankJson from "../src/bank/bank.json" with { type: "json" };
import { fair, flight, pair, type Table } from "../src/bank/questions.ts";
import { Rng } from "../src/engine/num.ts";

const bank = bankJson as unknown as Table[];

test("every table is in order, has no doubles, and has enough to ask about", () => {
  for (const t of bank) {
    assert.ok(t.items.length >= 20, t.id);
    assert.equal(new Set(t.items.map((i) => i[0])).size, t.items.length, t.id);
    for (const i of t.items) assert.ok(Number.isFinite(i[1]) && (i[3] === undefined || i[3] > i[1]), `${t.id} ${i[0]}`);
  }
});

test("known answers come out right", () => {
  const says = (table: string, a: string, b: string): string => {
    const q = pair(bank, table, a, b);
    return q.names[q.answer];
  };
  assert.equal(says("population", "Canada", "Kenya"), "Kenya");
  assert.equal(says("north", "New York", "Rome"), "Rome");
  assert.equal(says("delhi", "Kolkata", "Kabul"), "Kabul");
  assert.equal(says("founded", "Ford", "Nintendo"), "Nintendo");
  assert.equal(says("moon", "Mercury", "Titan"), "Titan");
  assert.equal(says("born", "Cleopatra", "Julius Caesar"), "Julius Caesar");
  assert.equal(says("river", "Ganges", "Danube"), "Danube");
  assert.equal(says("element", "Lead", "Gold"), "Lead");
  assert.equal(says("density", "Lead", "Gold"), "Gold");
  assert.equal(says("mountain", "K2", "Mount Everest"), "Mount Everest");
});

test("things too close to call are never compared", () => {
  const t = (id: string): Table => bank.find((q) => q.id === id)!;
  const it = (id: string, n: string) => t(id).items.find((i) => i[0] === n)!;
  assert.ok(!fair(t("river"), it("river", "Nile"), it("river", "Amazon River")));
  assert.ok(!fair(t("event"), it("event", "World War I"), it("event", "Russian Revolution")));
  assert.ok(!fair(t("founded"), it("founded", "Adidas"), it("founded", "Puma")));
});

test("a thousand random flights are fair, varied and never repeat a name", () => {
  let traps = 0;
  let left = 0;
  let n = 0;
  for (let s = 0; s < 1000; s++) {
    const f = flight(bank, 20, new Rng(s));
    assert.equal(f.length, 20);
    assert.ok(new Set(f.map((q) => q.topic)).size >= 8);
    const names = f.flatMap((q) => q.names.map((v) => `${q.table}:${v}`));
    assert.equal(new Set(names).size, names.length);
    for (const q of f) {
      n++;
      traps += +q.trap;
      left += +(q.answer === 0);
      assert.ok(q.values[0] !== q.values[1], `${q.ask} ${q.names} ${q.values}`);
    }
  }
  assert.ok(Math.abs(left / n - 0.5) < 0.02, `answers lean to one side: ${left / n}`);
  assert.ok(traps / n > 0.1 && traps / n < 0.45, `traps: ${traps / n}`);
});
