import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  Copy,
  DoorOpen,
  Eye,
  Flag,
  Layers3,
  LockKeyhole,
  MessageCircle,
  Plus,
  Send,
  Settings2,
  Shield,
  Sparkles,
  Spade,
  Trophy,
  Users,
  Wifi,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PlayingCard, CardBack } from "@/components/game/playing-card";
import {
  botTick,
  call,
  createPractice,
  deal,
  fourOfAKind,
  refresh,
  swap,
  type Game,
  type Practice,
  type Player,
} from "@/lib/game/rules";
import { liveAction } from "@/lib/game/live";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { GameAudio, resultSound } from "@/lib/game/sounds";
import { PICKUP_NOTICE_MS, pickups, cardName } from "@/lib/game/pickups";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Kemps — The live card table" },
      {
        name: "description",
        content:
          "Play real-time Kemps with 4 or 6 players. Collect four of a kind, signal your teammate, and call Kemps.",
      },
      { property: "og:title", content: "Kemps — The live card table" },
      {
        property: "og:description",
        content: "Your friends. A secret signal. Four of a kind. Play Kemps together online.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});
const teamNames = ["Clover Club", "Wild Hearts", "Blue Aces"];
const teamIcons = ["♣", "♥", "♠"];
function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}
function Avatar({ player }: { player: Player }) {
  return <span className={`avatar team-${player.team}`}>{player.name.slice(0, 1)}</span>;
}
function Index() {
  const [practice, setPractice] = useState<Practice>(() => createPractice(4, 4, true));
  const [live, setLive] = useState<Game | null>(null);
  const g = live ?? practice;
  const latestGame = useRef(g);
  latestGame.current = g;
  const previousPickupGame = useRef(g);
  const [pickupNotice, setPickupNotice] = useState<{ name: string; card: number; id: number } | null>(null);
  const pickupSequence = useRef(0);
  const pickupChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [modal, setModal] = useState<"rooms" | "rules" | "settings" | "counter" | "auth" | null>(
    null,
  );
  const [roomTab, setRoomTab] = useState<"create" | "join">("create");
  const [name, setName] = useState("Player");
  const [code, setCode] = useState("");
  const [capacity, setCapacity] = useState(4);
  const [target, setTarget] = useState(4);
  const [text, setText] = useState("");
  const [scope, setScope] = useState<"table" | "team">("table");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const audio = useRef<GameAudio | null>(null);
  const previousPhase = useRef(g.phase);
  const [copied, setCopied] = useState(false);
  const [connected, setConnected] = useState(false);
  const [hideSummary, setHideSummary] = useState(false);
  const [now, setNow] = useState(0);
  const chatEnd = useRef<HTMLDivElement>(null);
  const requestNumber = useRef(0);
  const liveCode = live?.code;
  const me = g.players[g.me];
  const teams = g.capacity / 2;
  const partner = g.me >= 0 ? g.players[(g.me + teams) % g.capacity] : undefined;
  const hand = me?.hand ?? [];
  const playable = g.phase === "playing" && g.me >= 0;
  const roundEnded = g.phase === "summary" || g.phase === "finished";
  const myTeam = me?.team ?? 0;
  const opponents = g.players.filter((p) => p.team !== myTeam);
  function showPickup(name: string, card: number) {
    setPickupNotice({ name, card, id: ++pickupSequence.current });
  }
  useEffect(() => {
    const previous = previousPickupGame.current;
    previousPickupGame.current = g;
    if (previous.code !== g.code || previous.round !== g.round || g.phase !== "playing") {
      setPickupNotice(null);
      return;
    }
    for (const { seat, card } of pickups(previous, g)) {
      if (live && seat !== g.me) continue;
      const player = g.players.find((p) => p.seat === seat);
      if (!player) continue;
      showPickup(player.name, card);
      if (live) void pickupChannel.current?.send({
        type: "broadcast", event: "card-pickup", payload: { seat, card, round: g.round },
      });
    }
  }, [g, live]);
  useEffect(() => {
    if (!pickupNotice) return;
    const timer = setTimeout(() => setPickupNotice(null), PICKUP_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [pickupNotice]);
  useEffect(() => {
    const sound = new GameAudio();
    audio.current = sound;
    const unlock = () => sound.unlock();
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      sound.dispose();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    if (previousPhase.current === "playing" && roundEnded) {
      const sound = resultSound(g.summary, me?.team);
      if (sound) audio.current?.play(sound);
    }
    previousPhase.current = g.phase;
  }, [g.phase, roundEnded, g.summary, me?.team]);
  useEffect(() => {
    const invited = new URLSearchParams(window.location.search).get("room");
    if (invited) {
      setCode(invited.toUpperCase());
      setRoomTab("join");
      setModal("rooms");
    }
    setNow(Date.now() / 1000);
    setPractice((old) => ({ ...old, lastSwap: Date.now() / 1000 }));
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (liveCode) return;
    const t = setInterval(() => setPractice((old) => botTick(old)), 2300);
    return () => clearInterval(t);
  }, [liveCode]);
  useEffect(() => {
    const container = chatEnd.current?.parentElement;
    if (container) container.scrollTop = container.scrollHeight;
  }, [g.messages.length]);
  useEffect(() => {
    setSelected(null);
    setHideSummary(false);
  }, [g.round]);
  useEffect(() => {
    if (!liveCode) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const id = ++requestNumber.current;
      try {
        const next = await liveAction(liveCode, "read");
        if (!cancelled && id === requestNumber.current) setLive(next);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Connection interrupted");
      }
    };
    const channel = supabase
      .channel(`kemps-${liveCode}`)
      .on("broadcast", { event: "card-pickup" }, ({ payload }) => {
        const game = latestGame.current;
        if (game.code !== liveCode || game.phase !== "playing" || payload?.round !== game.round ||
          !Number.isInteger(payload?.card) || payload.card < 0 || payload.card >= 52) return;
        const player = game.players.find((p) => p.seat === payload?.seat);
        if (player && player.seat !== game.me) showPickup(player.name, payload.card);
      })
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "kemps_versions",
          filter: `code=eq.${liveCode}`,
        },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => void read(), 60);
        },
      )
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") void read();
      });
    pickupChannel.current = channel;
    const heartbeat = setInterval(async () => {
      try {
        const id = ++requestNumber.current;
        const next = await liveAction(liveCode, "pulse");
        if (!cancelled && id === requestNumber.current) setLive(next);
      } catch {
        /* Keep the last visible state while reconnecting. */
      }
    }, 2500);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      clearInterval(heartbeat);
      pickupChannel.current = null;
      void supabase.removeChannel(channel);
      setConnected(false);
    };
  }, [liveCode]);
  async function act(action: string, args: Record<string, string | number> = {}) {
    if (busy) return;
    setError("");
    if (live) {
      setBusy(true);
      const id = ++requestNumber.current;
      try {
        const next = await liveAction(live.code, action, args);
        if (id === requestNumber.current) setLive(next);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That action could not be completed");
      } finally {
        setBusy(false);
      }
      return;
    }
    setPractice((old) => {
      if (action === "swap")
        return swap(
          old,
          0,
          Number(args["hand"]),
          Number(args["center"]),
          Number(args["expected"]),
          Number(args["expectedHand"]),
        );
      if (action === "pass") return refresh(old);
      if (action === "kemps" || action === "counter")
        return call(old, 0, action, Number(args["target"]));
      if (action === "start") return deal(old);
      if (action === "chat" || action === "emote")
        return {
          ...old,
          messages: [
            ...old.messages.slice(-59),
            {
              name: "You",
              text: String(args["text"]),
              team: args["scope"] === "team" ? 0 : -1,
              time: Date.now() / 1000,
            },
          ],
        };
      return old;
    });
  }
  async function swapCenter(ci: number) {
    if (selected === null || !playable) return;
    const cc = g.center[ci];
    const hc = hand[selected];
    if (cc === undefined || hc === undefined) return;
    await act("swap", { hand: selected, center: ci, expected: cc, expectedHand: hc });
    setSelected(null);
  }
  async function enterRoom() {
    setError("");
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setModal("auth");
      return;
    }
    setBusy(true);
    try {
      const next = await liveAction(
        roomTab === "create" ? null : code.trim().toUpperCase(),
        roomTab === "create" ? "create" : "join",
        { name, capacity, target },
      );
      setLive(next);
      setSelected(null);
      setModal(null);
      window.history.replaceState({}, "", `?room=${next.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to enter room");
    } finally {
      setBusy(false);
    }
  }
  async function oauth(provider: "google" | "lovable") {
    setBusy(true);
    setError("");
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.href,
      });
      if (result.error) {
        setError(result.error.message);
        return;
      }
      if (!result.redirected) setModal("rooms");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  }
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?room=${g.code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCode(g.code);
      setError(`Room code: ${g.code}`);
    }
  }
  function leave() {
    requestNumber.current++;
    setLive(null);
    setPractice(createPractice(capacity, target));
    setSelected(null);
    setModal(null);
    setError("");
    window.history.replaceState({}, "", "/");
  }
  function send() {
    if (!text.trim()) return;
    void act("chat", { text: text.trim(), scope });
    setText("");
  }
  const others = g.players.filter((p) => p.seat !== g.me);
  function position(p: Player) {
    if (p.seat === partner?.seat) return "seat-top";
    const index = others
      .filter((x) => x.seat !== partner?.seat)
      .findIndex((x) => x.seat === p.seat);
    return (
      ["seat-left", "seat-right", "seat-extra-left", "seat-extra-right", "seat-top"][index] ??
      "seat-top"
    );
  }
  return (
    <div className="game-shell">
      {pickupNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-4 left-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs text-foreground shadow-md"
        >
          <Layers3 size={15} className="shrink-0 text-primary" />
          <span className="min-w-0 break-words"><strong>{pickupNotice.name}</strong> picked up {cardName(pickupNotice.card)}.</span>
        </div>
      )}
      <header className="border-b border-border px-5 sm:px-9 h-[76px] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-primary">
            <Spade size={27} fill="currentColor" />
          </span>
          <span className="brand">
            kemps<span className="text-primary">.</span>
          </span>
          <span className="hidden md:block h-6 border-l border-border mx-3" />
          <span className="hidden lg:block text-xs text-muted-foreground">
            A little friendly deception.
          </span>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label={muted ? "Unmute sounds" : "Mute sounds"}
            title={muted ? "Unmute sounds" : "Mute sounds"}
            aria-pressed={muted}
            onClick={() => {
              audio.current?.unlock();
              audio.current?.setMuted(!muted);
              setMuted(!muted);
            }}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => setModal("rules")}
          >
            <CircleHelp />
            <span className="hidden sm:inline">How to play</span>
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setModal("rooms");
            }}
          >
            <Users />
            <span className="hidden sm:inline">Play with friends</span>
            <span className="sm:hidden">Invite</span>
            <ArrowRight />
          </Button>
        </div>
      </header>
      <div className="game-layout">
        <main className="table-column">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="kicker">{live ? "PRIVATE TABLE" : "THE PRACTICE TABLE"}</span>
                <span className="rounded-full bg-primary/10 text-primary text-[9px] font-semibold px-2 py-1 flex items-center gap-1">
                  <span className="online-dot" />
                  {live ? (connected ? "LIVE" : "CONNECTING") : "WITH BOTS"}
                </span>
              </div>
              <h1 className="font-display text-xl font-semibold mt-2">
                {live ? `Room ${g.code}` : "Good company. Better bluffs."}
              </h1>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                title={live ? "Copy invite link" : "Room settings"}
                aria-label={live ? "Copy invite link" : "Room settings"}
                onClick={() => (live ? void copyInvite() : setModal("settings"))}
              >
                {live ? copied ? <Check /> : <Copy /> : <Settings2 />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Open rooms"
                title="Open rooms"
                onClick={() => setModal("rooms")}
              >
                <DoorOpen />
              </Button>
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between text-xs border-b border-border pb-4">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Layers3 size={14} />
              <span>
                Round <strong className="text-foreground font-medium">{g.round || "—"}</strong>
                <span className="mx-3 text-border">/</span>
                <span>First to {g.target} points</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Users size={14} />
              {g.capacity} players
            </div>
          </div>
          <div className="table-wrap">
            <div className="felt-table">
              <div className="felt-grain" />
              <div className="table-center">
                {g.phase === "lobby" ? (
                  <div className="text-center px-8 max-w-[280px]">
                    <Spade className="mx-auto text-primary mb-3" size={30} />
                    <h2 className="font-display text-lg">The table is open.</h2>
                    <p className="text-xs text-foreground/60 mt-2 mb-4">
                      {g.me < 0 ? "Choose your seat." : "Waiting for the rest of the table."}
                    </p>
                    {g.host && (
                      <div className="flex flex-col gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void act("bots")}
                        >
                          <Users />
                          Fill empty seats with bots
                        </Button>
                        <Button disabled={busy} onClick={() => void act("start")}>
                          <ArrowRight />
                          Start round
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-[10px] uppercase text-foreground/60 font-medium">
                      <span className="w-5 border-t border-foreground/20" />
                      THE CENTER
                      <span className="w-5 border-t border-foreground/20" />
                    </div>
                    <div className="center-cards flex gap-3">
                      {g.center.map((card, i) => (
                        <PlayingCard
                          key={`${i}-${card}`}
                          card={card}
                          disabled={!playable || busy}
                          onClick={() => void swapCenter(i)}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2 text-foreground/45 text-[10px]">
                      <Layers3 size={12} />
                      {g.deckCount} cards in deck<span className="mx-1">·</span>
                      {playable
                        ? `${Math.max(0, 18 - Math.floor(Math.max(0, now - g.lastSwap)))}s to refresh`
                        : "Round ended"}
                    </div>
                  </>
                )}
                <span className="table-wordmark">kemps.</span>
              </div>
            </div>
            {others.map((p) => (
              <div key={p.seat} className={`player-seat ${position(p)}`}>
                {p.name === "Open seat" ? (
                  <Button
                    variant="outline"
                    className="rounded-full text-xs"
                    disabled={busy}
                    onClick={() => void act("seat", { seat: p.seat, name })}
                  >
                    <Plus size={14} />
                    Seat {p.seat + 1}
                  </Button>
                ) : (
                  <>
                    <div className="player-label">
                      <Avatar player={p} />
                      <span>{p.name}</span>
                      <span className={p.online ? "online-dot" : "online-dot offline-dot"} />
                      {p.seat === partner?.seat && (
                        <span className="text-team-a text-[9px]">PARTNER</span>
                      )}
                    </div>
                    <div className="mini-hand">
                      {Array.from({ length: p.count || 4 }, (_, i) => (
                        <CardBack key={i} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="hand-area">
            <div className="flex items-center justify-center gap-2">
              <span className="avatar text-xs w-7 h-7">{me?.name.slice(0, 1) ?? "?"}</span>
              <span className="text-sm font-medium">
                {me ? (live ? me.name : "You") : "Spectating"}
              </span>
              {me && (
                <span
                  className={`text-[9px] px-2 py-1 rounded-full bg-team-a/10 ${myTeam === 0 ? "text-team-a" : myTeam === 1 ? "text-team-b" : "text-team-c"}`}
                >
                  {teamIcons[myTeam]} {teamNames[myTeam]}
                </span>
              )}
              <LockKeyhole size={12} className="text-muted-foreground" />
            </div>
            <div className="hand-cards">
              {hand.map((card, i) => (
                <PlayingCard
                  key={`${i}-${card}`}
                  card={card}
                  selected={selected === i}
                  disabled={!playable || busy}
                  onClick={() => {
                    if (selected !== i) audio.current?.play("swoosh");
                    setSelected(selected === i ? null : i);
                  }}
                />
              ))}
              {g.phase === "lobby" && (
                <div className="flex items-center text-xs text-muted-foreground">
                  {g.me >= 0
                    ? "Your cards arrive when the round starts."
                    : "Pick an open seat at the table."}
                </div>
              )}
            </div>
            {fourOfAKind(hand) && playable ? (
              <div className="text-primary text-xs flex justify-center gap-2 items-center">
                <Sparkles size={13} />
                Four of a kind. Give your partner a signal.
              </div>
            ) : (
              <div className="text-muted-foreground text-xs min-h-4">
                {selected !== null
                  ? "Choose a center card to swap."
                  : playable
                    ? "Your hand · Only you can see these cards"
                    : ""}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 max-w-[438px] mx-auto mt-6">
              <Button
                variant="kemps"
                className="h-12 text-base"
                disabled={!playable || busy}
                onClick={() => void act("kemps")}
              >
                <Flag />
                Call Kemps!
              </Button>
              <Button
                variant="counter"
                className="h-12 text-sm sm:text-base"
                disabled={!playable || busy}
                onClick={() => setModal("counter")}
              >
                <Shield />
                Counter-Kemps
              </Button>
            </div>
            <Button
              variant="ghost"
              className="text-muted-foreground text-xs mt-3"
              disabled={!playable || busy || g.passes.includes(g.me)}
              onClick={() => {
                setSelected(null);
                void act("pass");
              }}
            >
              <Layers3 size={13} />
              {g.passes.includes(g.me) ? "Passed · waiting for others" : "No swap · Pass"}
              {live &&
                g.passes.length > 0 &&
                ` (${g.passes.length}/${g.players.filter((p) => !p.bot).length})`}
            </Button>
          </div>
          {error && (
            <div
              role="alert"
              className="flex justify-between gap-3 mt-3 text-sm text-destructive bg-destructive/10 p-3 rounded-md"
            >
              {error}
              <Button
                size="icon"
                variant="ghost"
                aria-label="Dismiss error"
                onClick={() => setError("")}
              >
                <X />
              </Button>
            </div>
          )}
          {roundEnded && hideSummary && (
            <Button variant="outline" className="mt-3 w-full" onClick={() => setHideSummary(false)}>
              <Eye />
              View round results
            </Button>
          )}
        </main>
        <aside className="game-sidebar">
          <section className="score-section">
            <div className="flex justify-between items-center">
              <h2 className="kicker">THE SCOREBOARD</h2>
              <Trophy size={15} className="text-muted-foreground" />
            </div>
            <div className="scores">
              {g.scores.map((score, i) => (
                <div className={`score-row team-${i}`} key={i}>
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span
                        className={
                          i === 0 ? "text-team-a" : i === 1 ? "text-team-b" : "text-team-c"
                        }
                      >
                        {teamIcons[i]}
                      </span>
                      {teamNames[i]}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {g.players
                        .filter((p) => p.team === i)
                        .map((p) => (p.seat === g.me ? "You" : p.name))
                        .join(" & ")}
                    </p>
                    <div className="score-dots">
                      {Array.from({ length: g.target }, (_, j) => (
                        <span key={j} className={`score-dot ${j < score ? "filled" : ""}`} />
                      ))}
                    </div>
                  </div>
                  <span className="font-display text-3xl font-medium">
                    {score}
                    <span className="text-muted-foreground text-xs font-sans ml-1">
                      /{g.target}
                    </span>
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground py-5">
              <Trophy size={13} />
              {g.phase === "finished"
                ? `${teamNames[g.summary?.team ?? 0]} wins!`
                : "A good signal is half the game."}
            </div>
          </section>
          <section className="border-t border-border pt-5">
            <div className="flex justify-between items-center">
              <h2 className="kicker">SECRET SIGNALS</h2>
              <span className="text-[9px] text-muted-foreground">
                {scope === "team" ? "TEAM ONLY" : "VISIBLE TO ALL"}
              </span>
            </div>
            <div className="flex justify-between mt-3">
              {["😉", "👀", "✌️", "😇", "🔥"].map((emote) => (
                <Button
                  key={emote}
                  variant="ghost"
                  size="icon"
                  className="emote-button"
                  title={`Send ${emote}`}
                  aria-label={`Send ${emote}`}
                  disabled={!playable || busy}
                  onClick={() => void act("emote", { text: emote, scope })}
                >
                  {emote}
                </Button>
              ))}
            </div>
          </section>
          <section className="mt-6 border-t border-border pt-5 flex flex-col flex-1">
            <div className="flex items-center justify-between">
              <h2 className="kicker">TABLE TALK</h2>
              <MessageCircle size={14} className="text-muted-foreground" />
            </div>
            <div className="flex gap-1 bg-secondary rounded-md p-1 mt-4">
              <Button
                variant={scope === "table" ? "outline" : "ghost"}
                size="sm"
                className="flex-1 h-7 text-[11px]"
                onClick={() => setScope("table")}
              >
                Table chat
              </Button>
              <Button
                variant={scope === "team" ? "outline" : "ghost"}
                size="sm"
                className="flex-1 h-7 text-[11px]"
                onClick={() => setScope("team")}
              >
                <LockKeyhole size={11} />
                Team chat
              </Button>
            </div>
            <div className="chat-scroll">
              {g.messages.length === 0 && (
                <p className="text-xs text-muted-foreground py-3">The table is quiet. For now.</p>
              )}
              {g.messages
                .filter((m) => (scope === "table" ? m.team === -1 : m.team === myTeam))
                .map((m, i) => (
                  <div className="chat-message flex gap-2.5" key={`${m.time}-${i}`}>
                    <span className="activity-dot shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground/80">{m.name}</span>
                        {m.team >= 0 && <LockKeyhole size={10} className="text-primary" />}
                        <span className="text-[9px] text-muted-foreground">
                          {new Date(m.time * 1000).toLocaleTimeString("en", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <div className="text-muted-foreground">{m.text}</div>
                    </div>
                  </div>
                ))}
              <div ref={chatEnd} />
            </div>
            <form
              className="flex gap-2 border border-border rounded-md p-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <input
                className="w-full min-w-0 bg-transparent text-xs outline-none px-2"
                aria-label="Chat message"
                placeholder={scope === "team" ? "A word to your partner…" : "Say something…"}
                maxLength={160}
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={g.me < 0}
              />
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                type="submit"
                disabled={!text.trim() || busy || g.me < 0}
                aria-label="Send message"
              >
                <Send size={14} />
              </Button>
            </form>
          </section>
          <div className="border-t border-border mt-6 pt-4 flex items-center justify-between text-[10px] text-muted-foreground">
            <span className="flex gap-1.5 items-center">
              <Wifi
                size={12}
                className={
                  live ? (connected ? "text-primary" : "text-destructive") : "text-primary"
                }
              />
              {live ? (connected ? "Connected" : "Reconnecting…") : "Local practice"}
            </span>
            <span>{live ? g.code : "52 cards. No jokers."}</span>
          </div>
        </aside>
      </div>
      <footer className="border-t border-border flex justify-between gap-3 px-6 sm:px-10 py-4 text-[10px] text-muted-foreground">
        <span>Made for a table full of friends.</span>
        <span className="flex items-center gap-1">
          <Spade size={10} />
          Kemps, also known as Kent
        </span>
      </footer>
      <Dialog
        open={modal !== null}
        onOpenChange={(open) => {
          if (!open) {
            setModal(null);
            setError("");
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {modal === "rules" && (
            <>
              <DialogTitle className="font-display text-2xl">
                A little friendly deception.
              </DialogTitle>
              <DialogDescription>Kemps · The rules of the table</DialogDescription>
              {[
                [
                  "Find your partner",
                  "Teams sit across from each other. Before you play, agree on a secret signal.",
                ],
                [
                  "Collect four of a kind",
                  "Swap one card from your hand with one from the center. Everyone plays at once. Pass to replace the center together, or wait 18 seconds without swaps.",
                ],
                [
                  "Make the call",
                  "When your partner signals four of a kind, call Kemps! Catch an opponent with four of a kind by calling Counter-Kemps and selecting them.",
                ],
                [
                  "Win the table",
                  "A correct call earns your team +1. A false call costs −1. The first team to 4 points wins, unless your host picks another target.",
                ],
              ].map(([title, desc], i) => (
                <div className="rule-step" key={title}>
                  <span className="rule-number">0{i + 1}</span>
                  <div>
                    <h3 className="font-semibold">{title}</h3>
                    <p className="text-muted-foreground">{desc}</p>
                  </div>
                </div>
              ))}
              <Button onClick={() => setModal(null)} className="mt-2">
                Let’s play
                <ArrowRight />
              </Button>
            </>
          )}
          {modal === "rooms" && (
            <>
              <DialogTitle className="font-display text-2xl">Your friends. Your table.</DialogTitle>
              <DialogDescription>Create a private room or pull up a seat.</DialogDescription>
              <div className="flex bg-secondary p-1 rounded-md">
                <Button
                  variant={roomTab === "create" ? "outline" : "ghost"}
                  className="flex-1"
                  onClick={() => {
                    setRoomTab("create");
                    setError("");
                  }}
                >
                  <Plus />
                  Create room
                </Button>
                <Button
                  variant={roomTab === "join" ? "outline" : "ghost"}
                  className="flex-1"
                  onClick={() => {
                    setRoomTab("join");
                    setError("");
                  }}
                >
                  <Users />
                  Join room
                </Button>
              </div>
              <label className="text-xs text-muted-foreground">
                Your table name
                <input
                  className="dialog-input mt-2"
                  value={name}
                  maxLength={20}
                  onChange={(e) => setName(e.target.value)}
                  aria-label="Your table name"
                />
              </label>
              {roomTab === "join" ? (
                <label className="text-xs text-muted-foreground">
                  Room code
                  <input
                    className="dialog-input mt-2 font-display uppercase"
                    value={code}
                    maxLength={6}
                    placeholder="ABC123"
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    aria-label="Room code"
                  />
                </label>
              ) : (
                <>
                  <div className="text-xs text-muted-foreground">
                    Players
                    <div className="flex gap-2 mt-2">
                      {[4, 6].map((n) => (
                        <Button
                          key={n}
                          variant={capacity === n ? "default" : "outline"}
                          className="flex-1"
                          onClick={() => setCapacity(n)}
                        >
                          <Users />
                          {n} players · {n / 2} teams
                        </Button>
                      ))}
                    </div>
                  </div>
                  <label className="text-xs text-muted-foreground">
                    Points to win
                    <input
                      type="number"
                      min={1}
                      max={12}
                      className="dialog-input mt-2"
                      value={target}
                      onChange={(e) =>
                        setTarget(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                      }
                      aria-label="Points to win"
                    />
                  </label>
                </>
              )}
              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
              <Button
                className="h-11"
                disabled={busy || !name.trim() || (roomTab === "join" && code.trim().length !== 6)}
                onClick={() => void enterRoom()}
              >
                {busy
                  ? "Opening table…"
                  : roomTab === "create"
                    ? "Create private room"
                    : "Join table"}
                <ArrowRight />
              </Button>
              {live && (
                <div className="border-t border-border pt-4 flex justify-between gap-2">
                  <Button variant="outline" onClick={() => void copyInvite()}>
                    {copied ? <Check /> : <Copy />}
                    {copied ? "Copied!" : `Invite · ${live.code}`}
                  </Button>
                  <Button variant="ghost" className="text-destructive" onClick={leave}>
                    <DoorOpen />
                    Leave table
                  </Button>
                </div>
              )}
              <p className="text-[11px] text-muted-foreground text-center">
                <LockKeyhole size={11} className="inline mr-1" />
                Private hands. Shared laughs.
              </p>
            </>
          )}
          {modal === "auth" && (
            <>
              <DialogTitle className="font-display text-2xl">Save a seat for yourself.</DialogTitle>
              <DialogDescription>
                Sign in to create or join a live table. Practice is always open.
              </DialogDescription>
              <Button
                variant="google"
                className="h-11 mt-3"
                disabled={busy}
                onClick={() => void oauth("google")}
              >
                <GoogleMark />
                Continue with Google
              </Button>
              <Button
                variant="outline"
                className="h-11"
                disabled={busy}
                onClick={() => void oauth("lovable")}
              >
                <LovableMark />
                Continue with Lovable
              </Button>
              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
              <Button variant="ghost" onClick={() => setModal("rooms")}>
                Back to your table
              </Button>
            </>
          )}
          {modal === "settings" && (
            <>
              <DialogTitle className="font-display text-2xl">Practice table</DialogTitle>
              <DialogDescription>A fresh match with bot teammates and opponents.</DialogDescription>
              <div className="flex gap-2">
                {[4, 6].map((n) => (
                  <Button
                    key={n}
                    variant={capacity === n ? "default" : "outline"}
                    className="flex-1"
                    onClick={() => setCapacity(n)}
                  >
                    {n} players
                  </Button>
                ))}
              </div>
              <label className="text-xs text-muted-foreground">
                Points to win
                <input
                  type="number"
                  min={1}
                  max={12}
                  className="dialog-input mt-2"
                  aria-label="Points to win"
                  value={target}
                  onChange={(e) =>
                    setTarget(Math.max(1, Math.min(12, Number(e.target.value) || 1)))
                  }
                />
              </label>
              <Button
                onClick={() => {
                  setPractice(createPractice(capacity, target));
                  setSelected(null);
                  setModal(null);
                  setError("");
                }}
              >
                Start fresh
                <ArrowRight />
              </Button>
            </>
          )}
          {modal === "counter" && (
            <>
              <DialogTitle className="font-display text-2xl">Who are you calling out?</DialogTitle>
              <DialogDescription>
                Catch an opponent holding four of a kind. A false call costs your team one point.
              </DialogDescription>
              {opponents.map((p) => (
                <Button
                  variant="outline"
                  className="justify-between h-14"
                  key={p.seat}
                  disabled={busy}
                  onClick={() => {
                    setModal(null);
                    void act("counter", { target: p.seat });
                  }}
                >
                  <span className="flex gap-3 items-center">
                    <Avatar player={p} />
                    {p.name}
                  </span>
                  <Shield className="text-destructive" />
                </Button>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={roundEnded && !hideSummary}
        onOpenChange={(open) => {
          if (!open) setHideSummary(true);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <div className="mx-auto text-primary">
            <Trophy size={34} />
          </div>
          <DialogTitle className="font-display text-2xl text-center">
            {g.phase === "finished"
              ? `${teamNames[g.summary?.team ?? 0]} wins!`
              : g.summary?.valid
                ? "A beautiful call."
                : "Not quite, this time."}
          </DialogTitle>
          <DialogDescription className="text-center">
            {g.summary?.caller} called {g.summary?.call === "kemps" ? "Kemps" : "Counter-Kemps"}.{" "}
            <span className={g.summary?.valid ? "text-primary" : "text-destructive"}>
              {g.summary?.delta === 1 ? "+1" : "−1"} point for {teamNames[g.summary?.team ?? 0]}.
            </span>
          </DialogDescription>
          <div className="grid grid-cols-2 gap-x-5 gap-y-3">
            {g.players.map((p) => (
              <div key={p.seat}>
                <div className="flex justify-between text-xs">
                  <span>{p.seat === g.me ? "You" : p.name}</span>
                  {fourOfAKind(p.hand) && <span className="text-primary">Four of a kind</span>}
                </div>
                <div className="summary-hand">
                  {p.hand.map((card) => (
                    <PlayingCard card={card} key={card} disabled />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {g.phase === "finished" ? (
            <Button
              onClick={() => {
                if (live) {
                  setHideSummary(true);
                  setModal("rooms");
                } else {
                  setPractice(createPractice(capacity, target));
                  setHideSummary(false);
                }
              }}
            >
              New match
              <ArrowRight />
            </Button>
          ) : (
            <Button disabled={!g.host || busy} onClick={() => void act("start")}>
              {g.host ? "Next round" : "Waiting for the host"}
              <ArrowRight />
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
