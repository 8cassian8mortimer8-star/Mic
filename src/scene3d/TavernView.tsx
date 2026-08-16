import { useEffect, useMemo, useState } from 'react';
import { deriveSeatAnim } from './animState';
import { TavernScene, type SceneSeat } from './TavernScene';
import type { GameMachineState } from '../game/gameMachine';
import type { Phase } from '../game/types';

/** 六席强调色（AI 席位区分用，真人固定金色）。 */
const SEAT_ACCENTS = ['#36f5e4', '#ff3d81', '#8b6bff', '#4dd2ff', '#ffd166', '#7bf1a8'] as const;

const PHASE_LABEL: Record<Phase, string> = {
  lobby: '入座',
  intro: '自我介绍',
  question1: '探测提问',
  question2: '追问',
  task: '共创任务',
  vote: '投票',
  reveal: '揭晓',
  settlement: '结算',
};

/** 每 intervalMs 刷新一次的当前时间，用于「说话时间窗」过期。 */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export interface TavernViewProps {
  game?: GameMachineState;
}

/**
 * 3D 酒馆视图：把 GameMachineState 映射为场景 + 沉浸式极简 HUD。
 * HUD 仅保留「玩家名称 / 状态标识 / 回合提示」，默认隐藏（见 docs/3d-redesign/06）。
 */
export function TavernView({ game }: TavernViewProps) {
  const [showLabels, setShowLabels] = useState(false);
  const nowMs = useNow(500);

  const seats = useMemo<SceneSeat[]>(
    () => game
      ? game.seats.map((seat, index) => ({
        id: seat.id,
        name: seat.name,
        isHuman: seat.isHuman,
        accent: seat.isHuman ? '#ffb454' : SEAT_ACCENTS[index % SEAT_ACCENTS.length],
        anim: deriveSeatAnim(game, seat.id, nowMs),
      }))
      : [],
    [game, nowMs],
  );

  const awaitingHuman =
    game !== undefined && (
      (game.phase === 'vote' && game.votes[game.humanSeatId] === undefined) ||
      (game.phase === 'intro' && game.submissions.intro === undefined) ||
      (game.phase === 'question2' && game.submissions.question === undefined) ||
      (game.phase === 'task' && game.submissions.task === undefined)
    );

  return (
    <div className="tavern-view">
      <TavernScene seats={seats} showLabels={showLabels} />
      {/* 屏幕空间极简 HUD */}
      <div className="tavern-hud" aria-live="polite">
        <div className="tavern-hud__turn">
          <span className="tavern-hud__phase">{game ? PHASE_LABEL[game.phase] : '酒馆入口'}</span>
          {awaitingHuman ? <span className="tavern-hud__cue">轮到你了</span> : null}
        </div>
        <button
          type="button"
          className="tavern-hud__toggle"
          aria-pressed={showLabels}
          onClick={() => setShowLabels((v) => !v)}
        >
          {showLabels ? '隐藏名牌' : '显示名牌'}
        </button>
      </div>
    </div>
  );
}
