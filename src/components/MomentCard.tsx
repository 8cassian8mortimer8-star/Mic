import type { GameMachineState } from '../game/gameMachine';

interface MomentCardProps {
  game: GameMachineState;
}

function selectQuote(game: GameMachineState) {
  const humanMessages = game.messages.filter((message) => message.seatId === game.humanSeatId);
  const candidates = humanMessages.length > 0 ? humanMessages : game.messages;
  if (candidates.length === 0) return '这局没有标准答案，只有值得回味的现场。';
  return candidates[Math.abs(game.randomSeed) % candidates.length].text;
}

export function MomentCard({ game }: MomentCardProps) {
  const human = game.seats.find((seat) => seat.id === game.humanSeatId);
  return (
    <figure aria-label="本局名场面">
      <img
        src="/assets/avatars/main-ip-huobao.webp"
        alt="活宝乐子人名场面主形象"
        width="128"
        height="128"
      />
      <blockquote>“{selectQuote(game)}”</blockquote>
      <figcaption>—— {human?.name ?? '神秘玩家'} · 《谁是真人》本局名场面</figcaption>
    </figure>
  );
}
