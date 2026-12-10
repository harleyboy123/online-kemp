import { describe, expect, it } from "vitest";
import { createPractice, deal, swap } from "@/lib/game/rules";
import { PICKUP_NOTICE_MS, pickups, cardName } from "@/lib/game/pickups";

describe("temporary pickup notices", () => {
  it("identifies the player who successfully picked up a center card", () => {
    const game = createPractice(4, 4, true);
    const center = game.center[0];
    const hand = game.players[1]?.hand[0];
    if (center === undefined || hand === undefined) throw new Error("Missing dealt cards");
    expect(pickups(game, swap(game, 1, 0, 0, center, hand))).toEqual([{ seat: 1, card: center }]);
  });
  it("does not report failed swaps or unchanged snapshots", () => {
    const game = createPractice(4, 4, true);
    expect(pickups(game, swap(game, 0, 0, 0, -1, -1))).toEqual([]);
  });
  it("does not replay pickups on joining a room or starting a round", () => {
    const game = createPractice(4, 4, true);
    expect(pickups(game, deal(game))).toEqual([]);
    expect(pickups(game, { ...game, code: "NEWROOM" })).toEqual([]);
  });
  it("keeps notices brief instead of retaining a history", () => {
    expect(PICKUP_NOTICE_MS).toBe(5000);
  });
  it("names the picked-up card, including 7 of hearts", () => {
    expect(cardName(45)).toBe("7 of hearts");
    expect(cardName(0)).toBe("Ace of clubs");
  });
});