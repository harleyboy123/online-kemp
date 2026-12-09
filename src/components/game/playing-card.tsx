import { Button } from "@/components/ui/button";
import { ranks, suits } from "@/lib/game/rules";
export function PlayingCard({
  card,
  selected = false,
  onClick,
  disabled = false,
}: {
  card: number;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const suit = suits[Math.floor(card / 13)] ?? "♣";
  const rank = ranks[card % 13] ?? "A";
  return (
    <Button
      variant="card"
      className={`playing-card ${Math.floor(card / 13) % 2 === 1 ? "red-suit" : ""} ${selected ? "selected" : ""}`}
      aria-label={`${rank} of ${["clubs", "diamonds", "spades", "hearts"][Math.floor(card / 13)]}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="card-corner">
        {rank}
        <span>{suit}</span>
      </span>
      <span className="card-pip">{suit}</span>
      <span className="card-corner card-bottom">
        {rank}
        <span>{suit}</span>
      </span>
    </Button>
  );
}
export function CardBack() {
  return <div className="card-back" aria-hidden="true" />;
}
