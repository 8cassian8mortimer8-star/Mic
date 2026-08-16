import { ANIM } from './sceneConfig';
import type { GameMachineState } from '../game/gameMachine';

/** 角色三态动画。 */
export type SeatAnimState = 'idle' | 'talking' | 'react';

/** react 一次性动作的种类。 */
export type ReactKind = 'startle' | 'nod' | 'shake';

export interface SeatAnim {
  state: SeatAnimState;
  /** 仅当 state === 'react' 时有意义 */
  reactKind?: ReactKind;
}

/**
 * 由游戏状态推导某席的动画状态（纯函数，便于测试）。
 * 优先级：react（被揭晓/被指向） > talking（发言/思考中） > idle。
 */
export function deriveSeatAnim(
  game: GameMachineState,
  seatId: string,
  nowMs: number,
  talkWindowMs: number = ANIM.talkWindowMs,
): SeatAnim {
  // react：揭晓命中该席 → 吃惊
  if (game.phase === 'reveal' && game.result?.revealedSeatId === seatId) {
    return { state: 'react', reactKind: 'startle' };
  }
  // react：被选为目标 / 被投票 → 摇头否认
  // （selectedTargetSeatId / votes 只在对应阶段由状态机写入，无需额外阶段门）
  const isTargeted = game.selectedTargetSeatId === seatId;
  const isVoted = Object.values(game.votes).includes(seatId);
  if (isTargeted || isVoted) {
    return { state: 'react', reactKind: 'shake' };
  }

  // talking：该席有进行中的 AI 回应
  const aiTalking = game.aiTurns.some(
    (turn) => turn.seatId === seatId && turn.status === 'pending',
  );
  if (aiTalking) return { state: 'talking' };

  // talking：最近一条消息来自该席且在时间窗内
  const last = game.messages[game.messages.length - 1];
  if (last && last.seatId === seatId && nowMs - last.createdAt <= talkWindowMs) {
    return { state: 'talking' };
  }

  return { state: 'idle' };
}
