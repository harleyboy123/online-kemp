import { describe, expect, it } from "vitest";
import { resultSound } from "@/lib/game/sounds";

const correct = { caller: "Player", call: "kemps", valid: true, delta: 1, team: 0 };
describe("Kemps team sounds", () => {
  it("plays a bell for the scoring team", () => {
    expect(resultSound(correct, 0)).toBe("bell");
  });
  it("plays womp womp for the losing teams, including six-player matches", () => {
    expect(resultSound(correct, 1)).toBe("womp");
    expect(resultSound(correct, 2)).toBe("womp");
  });
  it("plays womp for the team making a false call, bell for their opponents", () => {
    const falseCall = { ...correct, valid: false, delta: -1 };
    expect(resultSound(falseCall, 0)).toBe("womp");
    expect(resultSound(falseCall, 1)).toBe("bell");
  });
  it("does not play team results for spectators or before a result", () => {
    expect(resultSound(correct, undefined)).toBeNull();
    expect(resultSound(null, 0)).toBeNull();
  });
});
