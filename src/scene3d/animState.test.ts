import { describe, expect, it } from 'vitest';
import { deriveSeatAnim } from './animState';
import { createGame, type GameMachineState } from '../game/gameMachine';
import { ANIM } from './sceneConfig';

function makeGame(): GameMachineState {
  return createGame({ nickname: 'Tester', avatarId: 'human-candidate-1', consent: false, seed: 42, startedAt: 1_000_000 });
}

function aiSeatId(game: GameMachineState): string {
  return game.seats.find((seat) => !seat.isHuman)!.id;
}

describe('deriveSeatAnim 动画状态判定', () => {
  it('默认 idle', () => {
    const game = makeGame();
    expect(deriveSeatAnim(game, aiSeatId(game), 2_000_000).state).toBe('idle');
  });

  it('最近一条消息属于该席且在时间窗内 → talking', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const now = 2_000_000;
    const withMsg: GameMachineState = {
      ...game,
      messages: [{ id: 'm1', seatId: seat, text: '你好', createdAt: now - 1000 }],
    };
    expect(deriveSeatAnim(withMsg, seat, now).state).toBe('talking');
  });

  it('消息超出说话时间窗 → 回落 idle', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const now = 2_000_000;
    const withMsg: GameMachineState = {
      ...game,
      messages: [{ id: 'm1', seatId: seat, text: '你好', createdAt: now - ANIM.talkWindowMs - 1 }],
    };
    expect(deriveSeatAnim(withMsg, seat, now).state).toBe('idle');
  });

  it('该席有待处理的 AI turn → talking', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const withTurn: GameMachineState = {
      ...game,
      aiTurns: [{
        id: 't1', seatId: seat, personaId: 'p', phase: 'intro', purpose: 'intro',
        requestedAt: 0, contextMessageCount: 0, status: 'pending',
      }],
    };
    expect(deriveSeatAnim(withTurn, seat, 2_000_000).state).toBe('talking');
  });

  it('该席被选为探测目标 → react shake', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const targeted: GameMachineState = { ...game, selectedTargetSeatId: seat };
    const anim = deriveSeatAnim(targeted, seat, 2_000_000);
    expect(anim.state).toBe('react');
    expect(anim.reactKind).toBe('shake');
  });

  it('该席被投票 → react shake', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const voted: GameMachineState = { ...game, votes: { [game.humanSeatId]: seat } };
    expect(deriveSeatAnim(voted, seat, 2_000_000).reactKind).toBe('shake');
  });

  it('揭晓阶段命中该席 → react startle', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const revealed: GameMachineState = {
      ...game,
      phase: 'reveal',
      result: { revealedSeatId: seat, finalScore: 0 },
    };
    const anim = deriveSeatAnim(revealed, seat, 2_000_000);
    expect(anim.state).toBe('react');
    expect(anim.reactKind).toBe('startle');
  });

  it('优先级：被质疑（react）高于正在说话（talking）', () => {
    const game = makeGame();
    const seat = aiSeatId(game);
    const now = 2_000_000;
    const both: GameMachineState = {
      ...game,
      selectedTargetSeatId: seat,
      messages: [{ id: 'm1', seatId: seat, text: '辩解', createdAt: now - 500 }],
    };
    expect(deriveSeatAnim(both, seat, now).state).toBe('react');
  });
});
