import { useState, type FormEvent } from 'react';
import { canAdvance, type GameMachineAction, type GameMachineState } from '../game/gameMachine';

interface VoteControlsProps {
  game: GameMachineState;
  onAction(action: GameMachineAction): void;
}

export function VoteControls({ game, onAction }: VoteControlsProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>();
  const hasVoted = game.votes[game.humanSeatId] !== undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedIndex !== undefined) {
      onAction({ type: 'CAST_VOTE', seatId: selectedIndex });
    }
  }

  if (hasVoted) {
    return (
      <div>
        <p role="status">投票已提交，等待揭晓。</p>
        <button type="button" disabled={!canAdvance(game)} onClick={() => onAction({ type: 'ADVANCE' })}>
          {canAdvance(game) ? '开始揭晓' : '等待 AI 投票'}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <fieldset>
        <legend>谁最像藏在人群里的真人？</legend>
        {game.seats.map((seat, index) => seat.isHuman ? null : (
          <label key={seat.id}>
            <input
              type="radio"
              name="vote-target"
              checked={selectedIndex === index}
              onChange={() => setSelectedIndex(index)}
            />
            <span>投票给：{seat.name}</span>
          </label>
        ))}
      </fieldset>
      <p>30 秒后未选择时，将默认投给首位可选玩家；投票提交后不可修改。</p>
      <button type="submit" disabled={selectedIndex === undefined}>确认投票</button>
      <button type="button" onClick={() => onAction({ type: 'TIMEOUT' })}>使用超时默认</button>
    </form>
  );
}
