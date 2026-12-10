import { ranks, type Game } from "./rules";

export const PICKUP_NOTICE_MS = 5000;

// Compare only visible hands; live snapshots never reveal another player's cards.
export function cardName(card: number): string {
  const rank = ranks[card % 13] ?? "";
  const faces: Record<string, string> = { A: "Ace", J: "Jack", Q: "Queen", K: "King" };
  return `${faces[rank] ?? rank} of ${["clubs", "diamonds", "spades", "hearts"][Math.floor(card / 13)] ?? ""}`;
}

export function pickups(previous: Game, next: Game): { seat: number; card: number }[] {
  if (
    previous.code !== next.code ||
    previous.round !== next.round ||
    previous.phase !== "playing" ||
    next.phase !== "playing"
  ) return [];
  return next.players.flatMap((player) => {
    const old = previous.players.find((p) => p.seat === player.seat);
    if (old?.hand.length !== 4 || player.hand.length !== 4) return [];
    return player.hand.filter((card) => !old.hand.includes(card) && previous.center.includes(card))
      .map((card) => ({ seat: player.seat, card }));
  });
}