import { useEffect, useState } from 'react';
import { canAdvance, type GameMachineState } from '../game/gameMachine';
import type { Phase } from '../game/types';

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

const TIMED_DECISION_PHASES = new Set<Phase>([
  'intro',
  'question1',
  'question2',
  'task',
  'vote',
]);

type PhaseDisplay =
  | { kind: 'countdown'; deadline: number }
  | { kind: 'complete' }
  | { kind: 'status'; label: string; detail?: string };

function derivePhaseDisplay(game: GameMachineState): PhaseDisplay {
  switch (game.phase) {
    case 'lobby':
      return { kind: 'status', label: '等待开始', detail: '准备中' };
    case 'reveal':
      return { kind: 'status', label: '身份揭晓中' };
    case 'settlement':
      return { kind: 'status', label: '对局已完成' };
    default: {
      const deadline = game.timing.phaseEndsAt;
      if (!TIMED_DECISION_PHASES.has(game.phase) || deadline === undefined) {
        return { kind: 'status', label: '进行中' };
      }
      return canAdvance(game)
        ? { kind: 'complete' }
        : { kind: 'countdown', deadline };
    }
  }
}

function formatRemainingTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function PhaseHeader({ game }: { game: GameMachineState }) {
  const [now, setNow] = useState(() => Date.now());
  const display = derivePhaseDisplay(game);
  const deadline = display.kind === 'countdown' ? display.deadline : undefined;

  useEffect(() => {
    if (deadline === undefined) return;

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
  }, [deadline, game.phase]);

  const remainingSeconds = Math.ceil(Math.max(0, (deadline ?? now) - now) / 1_000);

  return (
    <header className="phase-header">
      <div>
        <p>当前阶段</p>
        <h2>{PHASE_LABELS[game.phase]}</h2>
      </div>
      {display.kind === 'complete' ? (
        <p className="phase-status">阶段状态 <span>已完成</span> <strong>可继续</strong></p>
      ) : display.kind === 'countdown' ? (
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
        <p className="phase-status">
          阶段状态 <span>{display.label}</span>
          {display.detail ? <> <strong>{display.detail}</strong></> : null}
        </p>
      )}
    </header>
  );
}
