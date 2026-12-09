import { describe, it, expect } from "vitest";
import { makeDeck, createPractice, swap, fourOfAKind, call, deal, refresh } from "@/lib/game/rules";
describe("Kemps rules", () => {
  it("has 52 unique cards without jokers", () => {
    expect(new Set(makeDeck()).size).toBe(52);
    expect(makeDeck().every((c) => c >= 0 && c < 52)).toBe(true);
  });
  for (const n of [4, 6])
    it(`deals four private cards per player and four center cards for ${n} seats`, () => {
      const g = createPractice(n);
      expect(g.players).toHaveLength(n);
      expect(g.players.every((p) => p.hand.length === 4)).toBe(true);
      expect(g.center).toHaveLength(4);
      expect(new Set([...g.players.flatMap((p) => p.hand), ...g.center, ...g.deck]).size).toBe(52);
      expect(g.players[0]?.team).toBe(g.players[n / 2]?.team);
    });
  it("swaps one card and rejects a second claim on the original center card", () => {
    const g = createPractice();
    const cc = g.center[0];
    const hc = g.players[0]?.hand[0];
    const other = g.players[1]?.hand[0];
    if (cc === undefined || hc === undefined || other === undefined) throw Error("missing cards");
    const a = swap(g, 0, 0, 0, cc, hc);
    expect(a.players[0]?.hand[0]).toBe(cc);
    expect(a.center[0]).toBe(hc);
    expect(a.players[0]?.hand).toHaveLength(4);
    expect(swap(a, 1, 0, 0, cc, other)).toBe(a);
  });
  it("requires exactly four cards of one rank", () => {
    expect(fourOfAKind([6, 19, 32, 45])).toBe(true);
    expect(fourOfAKind([6, 19, 32, 44])).toBe(false);
    expect(fourOfAKind([6, 19, 32])).toBe(false);
  });
  it("awards +1 for valid partner Kemps", () => {
    const g = createPractice();
    const p = g.players[2];
    if (!p) throw Error("missing partner");
    p.hand = [6, 19, 32, 45];
    expect(call(g, 0, "kemps").scores[0]).toBe(1);
  });
  it("awards +1 for a counter catching an opponent", () => {
    const g = createPractice();
    const p = g.players[1];
    if (!p) throw Error("missing opponent");
    p.hand = [6, 19, 32, 45];
    expect(call(g, 0, "counter", 1).scores[0]).toBe(1);
    expect(call(g, 0, "counter", 2)).toBe(g);
  });
  it("deducts 1 for a false call", () => {
    const g = createPractice();
    const p = g.players[2];
    if (!p) throw Error("missing partner");
    p.hand = [0, 1, 2, 3];
    expect(call(g, 0, "kemps").scores[0]).toBe(-1);
    const opp = g.players[1];
    if (!opp) throw Error("missing opponent");
    opp.hand = [0, 1, 2, 3];
    expect(call(g, 0, "counter", 1).scores[0]).toBe(-1);
  });
  it("first team to 4 wins by default; configurable target works", () => {
    const g = createPractice();
    expect(g.target).toBe(4);
    const p = g.players[2];
    if (!p) throw Error("missing partner");
    p.hand = [6, 19, 32, 45];
    g.scores[0] = 3;
    expect(call(g, 0, "kemps").phase).toBe("finished");
    g.target = 6;
    expect(call(g, 0, "kemps").phase).toBe("summary");
  });
  it("refreshes four center cards and reshuffles discards when low", () => {
    let g = createPractice();
    for (let i = 0; i < 20; i++) g = refresh(g);
    expect(g.center).toHaveLength(4);
    expect(
      new Set([...g.players.flatMap((p) => p.hand), ...g.center, ...g.deck, ...g.discard]).size,
    ).toBe(52);
  });
  it("deals the next round with scores preserved", () => {
    const g = createPractice();
    g.scores = [2, 1];
    const next = deal(g);
    expect(next.round).toBe(2);
    expect(next.scores).toEqual([2, 1]);
  });
});
