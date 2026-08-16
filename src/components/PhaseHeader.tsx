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
}

function formatRemainingTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function PhaseHeader({ phase, timing }: PhaseHeaderProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (timing.phaseEndsAt === undefined) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [phase, timing.phaseEndsAt]);

  const remainingSeconds = timing.phaseEndsAt === undefined
    ? undefined
    : Math.ceil(Math.max(0, timing.phaseEndsAt - now) / 1_000);

  return (
    <header className="phase-header">
      <div>
        <p>当前阶段</p>
        <h2>{PHASE_LABELS[phase]}</h2>
      </div>
      {remainingSeconds === undefined ? (
        <p className="phase-status">阶段状态 <strong>进行中</strong></p>
      ) : (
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
      )}
    </header>
  );
}
