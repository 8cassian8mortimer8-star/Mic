import { useEffect, useState } from 'react';
import type { GameTiming, Phase } from '../game/types';

const PHASE_LABELS: Record<Phase, string> = {
  lobby: '等待就绪',
  intro: '自我介绍',
  question1: '定向探测',
  question2: '反向追问',
  task: '共创任务',
  vote: '最终投票',
  reveal: '身份揭晓',
  settlement: '本局结算',
};

interface PhaseHeaderProps {
  phase: Phase;
  timing: GameTiming;
  active: boolean;
  phaseComplete: boolean;
}

function formatRemainingTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function PhaseHeader({ phase, timing, active, phaseComplete }: PhaseHeaderProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const deadline = timing.phaseEndsAt;
    if (!active || phaseComplete || deadline === undefined) return;

    const current = Date.now();
    setNow(current);
    if (current >= deadline) return;

    let timer: number | undefined = window.setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      if (tick >= deadline && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    }, 250);

    return () => {
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [active, phase, phaseComplete, timing.phaseEndsAt]);

  const remainingSeconds = timing.phaseEndsAt === undefined
    ? undefined
    : Math.ceil(Math.max(0, timing.phaseEndsAt - now) / 1_000);

  return (
    <header className="phase-header">
      <div>
        <p>当前阶段</p>
        <h2>{PHASE_LABELS[phase]}</h2>
      </div>
      {phaseComplete ? (
        <p className="phase-status">阶段状态 <span>已完成</span> <strong>可继续</strong></p>
      ) : active && remainingSeconds !== undefined ? (
        <p className="phase-clock">
          <span>剩余时间</span>
          <time
            role="timer"
            aria-label="剩余时间"
            dateTime={`PT${remainingSeconds}S`}
          >
            {formatRemainingTime(remainingSeconds)}
          </time>
        </p>
      ) : (
        <p className="phase-status">阶段状态 <strong>{active ? '进行中' : '等待中'}</strong></p>
      )}
    </header>
  );
}
