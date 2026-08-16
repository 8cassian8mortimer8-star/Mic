import type { Message, Seat } from '../game/types';

interface DialogueStageProps {
  messages: readonly Message[];
  seats: readonly Seat[];
  aiStatus: string;
}

export function DialogueStage({ messages, seats, aiStatus }: DialogueStageProps) {
  const names = new Map(seats.map((seat) => [seat.id, seat.name]));

  return (
    <section className="dialogue-stage panel" aria-labelledby="dialogue-title">
      <h3 id="dialogue-title">对话现场</h3>
      <p aria-live="polite">{aiStatus}</p>
      <div className="dialogue-log" role="log" aria-live="polite" aria-relevant="additions text">
        <ol className="dialogue-list">
          {messages.length === 0 ? (
            <li>对话尚未开始。</li>
          ) : messages.map((message) => (
            <li key={message.id}>
              <strong>{names.get(message.seatId) ?? '未知玩家'}：</strong>
              <span>{message.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
