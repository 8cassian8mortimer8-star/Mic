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

interface PhaseHeaderProps {
  phase: Phase;
}

export function PhaseHeader({ phase }: PhaseHeaderProps) {
  return (
    <header className="phase-header">
      <p>当前阶段</p>
      <h2>{PHASE_LABELS[phase]}</h2>
    </header>
  );
}
