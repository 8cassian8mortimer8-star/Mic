import { useEffect, useRef, useState } from 'react';
import type { Seat } from '../game/types';

interface RevealStageProps {
  seats: readonly Seat[];
  humanAvatarId?: string;
  onComplete(): void;
  onReveal?(): void;
  revealIntervalMs?: number;
}

export function RevealStage({
  seats,
  humanAvatarId = 'human_1',
  onComplete,
  onReveal,
  revealIntervalMs = 800,
}: RevealStageProps) {
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [visibleCount, setVisibleCount] = useState(reduceMotion ? seats.length : Math.min(1, seats.length));
  const completed = useRef(false);

  function complete() {
    if (completed.current) return;
    completed.current = true;
    onComplete();
  }

  useEffect(() => {
    if (reduceMotion) {
      return;
    }
    if (visibleCount >= seats.length) {
      const timer = window.setTimeout(complete, revealIntervalMs);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setVisibleCount((count) => Math.min(count + 1, seats.length));
      onReveal?.();
    }, revealIntervalMs);
    return () => window.clearTimeout(timer);
  }, [onReveal, reduceMotion, revealIntervalMs, seats.length, visibleCount]);

  function skip() {
    setVisibleCount(seats.length);
    complete();
  }

  return (
    <section className="reveal-stage panel" aria-labelledby="reveal-title">
      <h2 id="reveal-title">身份揭晓</h2>
      <ol className="reveal-list" aria-live="polite">
        {seats.slice(0, visibleCount).map((seat, index) => (
          <li className="reveal-card" key={seat.id}>
            <img
              src={seat.isHuman
                ? `/assets/avatars/human-candidate-${humanAvatarId.replace('human_', '')}.webp`
                : `/assets/avatars/${seat.persona?.id.replaceAll('_', '-')}.webp`}
              alt={`${seat.name}身份头像`}
              width="80"
              height="80"
            />
            {index + 1} 号位 · {seat.name} · <strong>{seat.isHuman ? '真人' : 'AI'}</strong>
          </li>
        ))}
      </ol>
      {visibleCount < seats.length ? (
        <button type="button" onClick={skip}>跳过揭晓</button>
      ) : reduceMotion ? (
        <button type="button" onClick={complete}>进入结算</button>
      ) : <p role="status">全部身份已揭晓</p>}
    </section>
  );
}
