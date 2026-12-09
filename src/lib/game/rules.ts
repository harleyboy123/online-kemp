export interface Player {
  name: string;
  seat: number;
  team: number;
  bot: boolean;
  online: boolean;
  hand: number[];
  count: number;
  seen?: number;
}
export interface Message {
  name: string;
  text: string;
  team: number;
  time: number;
}
export interface Game {
  code: string;
  host: boolean;
  me: number;
  capacity: number;
  target: number;
  phase: "lobby" | "playing" | "summary" | "finished";
  round: number;
  players: Player[];
  center: number[];
  scores: number[];
  passes: number[];
  messages: Message[];
  deckCount: number;
  lastSwap: number;
  summary?: { caller: string; call: string; valid: boolean; delta: number; team: number } | null;
}
export interface Practice extends Game {
  deck: number[];
  discard: number[];
}
export const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const suits = ["♣", "♦", "♠", "♥"];
export function fourOfAKind(hand: number[]) {
  const first = hand[0];
  return hand.length === 4 && first !== undefined && hand.every((card) => card % 13 === first % 13);
}
export function makeDeck() {
  return Array.from({ length: 52 }, (_, i) => i);
}
export function shuffle(cards: number[]) {
  const d = [...cards];
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = d[i];
    const b = d[j];
    if (a !== undefined && b !== undefined) {
      d[i] = b;
      d[j] = a;
    }
  }
  return d;
}
export function deal(g: Practice, stable = false): Practice {
  const opening = [6, 19, 38, 27, 0, 14, 28, 42, 3, 17, 31, 45, 8, 22, 36, 50, 32, 47, 11, 15];
  const d = stable
    ? [...opening, ...makeDeck().filter((c) => !opening.includes(c))]
    : shuffle(makeDeck());
  const players = g.players.map((p, i) => ({ ...p, hand: d.slice(i * 4, i * 4 + 4), count: 4 }));
  return {
    ...g,
    players,
    center: d.slice(g.capacity * 4, g.capacity * 4 + 4),
    deck: d.slice(g.capacity * 4 + 4),
    deckCount: 52 - g.capacity * 4 - 4,
    discard: [],
    phase: "playing",
    round: g.round + 1,
    passes: [],
    summary: null,
    lastSwap: stable ? 0 : Date.now() / 1000,
  };
}
export function createPractice(capacity = 4, target = 4, stable = false): Practice {
  return deal(
    {
      code: "PRACTICE",
      host: true,
      me: 0,
      capacity,
      target,
      phase: "lobby",
      round: 0,
      players: Array.from({ length: capacity }, (_, i) => ({
        name: ["You", "Milo", "Cleo", "Jules", "Remy", "Luna"][i] ?? "Bot",
        seat: i,
        team: i % (capacity / 2),
        bot: i !== 0,
        online: true,
        hand: [],
        count: 0,
      })),
      center: [],
      scores: Array(capacity / 2).fill(0),
      passes: [],
      messages: [
        {
          name: "Table",
          text: "A fresh deck. A little friendly deception.",
          team: -1,
          time: stable ? 0 : Date.now() / 1000,
        },
      ],
      deck: [],
      deckCount: 0,
      discard: [],
      lastSwap: 0,
    },
    stable,
  );
}
export function swap(
  g: Practice,
  seat: number,
  hi: number,
  ci: number,
  expected: number,
  expectedHand: number,
): Practice {
  if (g.phase !== "playing") return g;
  const p = g.players[seat];
  const center = g.center[ci];
  const hand = p?.hand[hi];
  if (
    !p ||
    center === undefined ||
    hand === undefined ||
    center !== expected ||
    hand !== expectedHand
  )
    return g;
  const players = g.players.map((x) => ({ ...x, hand: [...x.hand] }));
  const player = players[seat];
  if (!player) return g;
  player.hand[hi] = center;
  const cards = [...g.center];
  cards[ci] = hand;
  return { ...g, players, center: cards, passes: [], lastSwap: Date.now() / 1000 };
}
export function refresh(g: Practice): Practice {
  let deck = [...g.deck];
  let discard = [...g.discard, ...g.center];
  if (deck.length < 4) {
    deck = shuffle([...deck, ...discard]);
    discard = [];
  }
  return {
    ...g,
    center: deck.slice(0, 4),
    deck: deck.slice(4),
    deckCount: deck.length - 4,
    discard,
    passes: [],
    lastSwap: Date.now() / 1000,
  };
}
export function call(
  g: Practice,
  seat: number,
  kind: "kemps" | "counter",
  target?: number,
): Practice {
  if (g.phase !== "playing") return g;
  const team = seat % (g.capacity / 2);
  const other = kind === "kemps" ? (seat + g.capacity / 2) % g.capacity : target;
  if (
    other === undefined ||
    other < 0 ||
    other >= g.capacity ||
    (kind === "counter" && other % (g.capacity / 2) === team)
  )
    return g;
  const valid = fourOfAKind(g.players[other]?.hand ?? []);
  const scores = [...g.scores];
  scores[team] = (scores[team] ?? 0) + (valid ? 1 : -1);
  return {
    ...g,
    scores,
    phase: (scores[team] ?? 0) >= g.target ? "finished" : "summary",
    summary: {
      caller: g.players[seat]?.name ?? "Player",
      call: kind,
      valid,
      delta: valid ? 1 : -1,
      team,
    },
  };
}
export function botTick(g: Practice): Practice {
  if (g.phase !== "playing") return g;
  let next = g;
  for (const bot of g.players.filter((p) => p.bot)) {
    const hand = next.players[bot.seat]?.hand ?? [];
    const counts = new Map<number, number>();
    hand.forEach((c) => counts.set(c % 13, (counts.get(c % 13) ?? 0) + 1));
    const rank = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (rank === undefined) continue;
    const ci = next.center.findIndex((c) => c % 13 === rank);
    const hi = hand.findIndex((c) => c % 13 !== rank);
    const cc = next.center[ci];
    const hc = hand[hi];
    if (ci >= 0 && hi >= 0 && cc !== undefined && hc !== undefined)
      next = swap(next, bot.seat, hi, ci, cc, hc);
    if (
      fourOfAKind(next.players[bot.seat]?.hand ?? []) &&
      !next.messages.some(
        (m) => m.name === bot.name && m.text === "😉" && Date.now() / 1000 - m.time < 7,
      )
    ) {
      next = {
        ...next,
        messages: [
          ...next.messages.slice(-59),
          { name: bot.name, text: "😉", team: -1, time: Date.now() / 1000 },
        ],
      };
    }
    const partner = next.players[(bot.seat + g.capacity / 2) % g.capacity];
    if (partner && fourOfAKind(partner.hand) && Math.random() < 0.15)
      return call(next, bot.seat, "kemps");
  }
  if (Date.now() / 1000 - next.lastSwap > 18) next = refresh(next);
  return next;
}
