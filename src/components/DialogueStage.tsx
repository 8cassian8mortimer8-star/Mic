import { useEffect, useState } from 'react';
import type { Message, Seat } from '../game/types';

interface DialogueStageProps {
  messages: readonly Message[];
  seats: readonly Seat[];
  aiStatus: string;
}

function TypedMessage({ message }: { message: Message }) {
  const characters = Array.from(message.text);
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [visibleCount, setVisibleCount] = useState(reduceMotion ? characters.length : 0);

  useEffect(() => {
    if (reduceMotion || visibleCount >= characters.length) return;
    const timer = window.setTimeout(() => setVisibleCount((count) => count + 1), 35);
    return () => window.clearTimeout(timer);
  }, [characters.length, reduceMotion, visibleCount]);

  return (
    <>
      <span className="sr-only">{message.text}</span>
      <span aria-hidden="true" data-testid={`typed-message-${message.id}`}>
        {characters.slice(0, visibleCount).join('')}
      </span>
    </>
  );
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
              <TypedMessage message={message} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
