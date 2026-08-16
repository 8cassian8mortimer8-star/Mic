import { describe, expect, it } from 'vitest';
import {
  canAdvance,
  createGame,
  gameReducer,
  restoreSnapshot,
  toSnapshot,
  type GameMachineState,
} from './gameMachine';

function advance(state: GameMachineState, atOffset = 1): GameMachineState {
  return gameReducer(state, { type: 'ADVANCE', at: state.startedAt + atOffset });
}

function playToQuestionOne(): GameMachineState {
  let state = createGame({ nickname: 'player', avatarId: 'human_1', consent: false, seed: 7 });
  state = advance(state);
  state = gameReducer(state, { type: 'SUBMIT_INTRO', text: 'hello everyone', at: state.startedAt + 10 });
  return advance(state, 20);
}

function playToVote(): GameMachineState {
  let state = playToQuestionOne();
  const aiSeatId = state.seats.find((seat) => !seat.isHuman)!.id;

  state = gameReducer(state, { type: 'DRAW_PROBE', at: state.startedAt + 30 });
  state = gameReducer(state, { type: 'SELECT_TARGET', seatId: aiSeatId, at: state.startedAt + 40 });
  state = gameReducer(state, { type: 'SUBMIT_PROBE_ANSWER', text: 'a concrete answer', at: state.startedAt + 50 });
  state = gameReducer(state, { type: 'SELECT_TAG', tag: 'natural', at: state.startedAt + 60 });
  state = advance(state, 70);
  state = gameReducer(state, { type: 'SUBMIT_PLAYER_RESPONSE', text: 'my follow-up answer', at: state.startedAt + 80 });
  state = advance(state, 90);
  state = gameReducer(state, { type: 'SUBMIT_TASK', text: 'my creative task answer', at: state.startedAt + 100 });
  return advance(state, 110);
}

describe('game machine', () => {
  it('creates one human among six deterministic seats and rejects voting outside vote phase', () => {
    const state = createGame({ nickname: 'player', avatarId: 'human_1', consent: false, seed: 7 });

    expect(state.seats).toHaveLength(6);
    expect(state.seats.filter((seat) => seat.isHuman)).toHaveLength(1);
    expect(() => gameReducer(state, { type: 'CAST_VOTE', seatId: 2 })).toThrow(/vote phase/i);
  });

  it('runs all eight phases and attaches deterministic AI content', () => {
    let state = playToVote();
    const aiSeatId = state.seats.find((seat) => !seat.isHuman)!.id;

    state = gameReducer(state, { type: 'CAST_VOTE', seatId: aiSeatId, at: state.startedAt + 120 });
    expect(Object.keys(state.votes)).toHaveLength(6);
    state = advance(state, 130);
    expect(state.phase).toBe('reveal');
    expect(state.result?.revealedSeatId).toBe(aiSeatId);
    state = advance(state, 140);

    expect(state.phase).toBe('settlement');
    expect(state.score).toBeGreaterThanOrEqual(0);
    expect(state.score).toBeLessThanOrEqual(100);
    expect(state.messages.filter((message) => !message.id.startsWith('human-'))).not.toHaveLength(0);
    expect(state.profileReadyResult).toBeDefined();
  });

  it('does not mutate state when an action is illegal or incomplete', () => {
    const state = advance(createGame({ nickname: 'player', avatarId: 'human_1', consent: true, seed: 3 }));
    const before = structuredClone(state);

    expect(() => gameReducer(state, { type: 'SUBMIT_TASK', text: 'too soon' })).toThrow(/task phase/i);
    expect(() => advance(state)).toThrow(/cannot advance/i);
    expect(state).toEqual(before);
  });

  it('records accepted actions relative to startedAt', () => {
    const initial = createGame({ nickname: 'player', avatarId: 'human_1', consent: false, seed: 1 });
    const state = gameReducer(initial, { type: 'ADVANCE', at: initial.startedAt + 125 });

    expect(state.actions.at(-1)).toMatchObject({ type: 'ADVANCE', atMs: 125 });
  });

  it('uses quick replies and neutral defaults on response timeouts', () => {
    let state = advance(createGame({ nickname: 'player', avatarId: 'human_1', consent: false, seed: 9 }));
    state = gameReducer(state, { type: 'TIMEOUT', at: state.startedAt + 1_000 });
    expect(canAdvance(state)).toBe(true);
    expect(state.messages.some((message) => message.seatId === state.humanSeatId)).toBe(true);

    state = advance(state, 1_100);
    state = gameReducer(state, { type: 'TIMEOUT', at: state.startedAt + 2_000 });
    expect(state.selectedProbeId).toBeTruthy();
    expect(state.selectedTargetSeatId).toBeTruthy();
    expect(state.selectedTag).toBe('neutral');
    expect(canAdvance(state)).toBe(true);
  });

  it('round-trips a versioned snapshot without retaining runtime timer handles', () => {
    const state = playToQuestionOne();
    state.runtime = { timerHandle: setTimeout(() => undefined, 60_000) };

    const snapshot = toSnapshot(state);
    clearTimeout(state.runtime.timerHandle);
    const restored = restoreSnapshot(snapshot);

    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.state).not.toHaveProperty('runtime');
    expect(restored).toMatchObject({
      phase: state.phase,
      seats: state.seats,
      randomSeed: state.randomSeed,
      messages: state.messages,
      actions: state.actions,
    });
    expect(restored).not.toHaveProperty('runtime');
  });

  it('restores through the reducer and reset starts a fresh lobby with the same config', () => {
    const progressed = playToQuestionOne();
    const restored = gameReducer(
      createGame({ nickname: 'other', avatarId: 'other', consent: true, seed: 99 }),
      { type: 'RESTORE', snapshot: toSnapshot(progressed) },
    );
    const reset = gameReducer(restored, { type: 'RESET', at: restored.startedAt + 500 });

    expect(restored).toEqual(progressed);
    expect(reset.phase).toBe('lobby');
    expect(reset.randomSeed).toBe(progressed.randomSeed);
    expect(reset.seats.find((seat) => seat.isHuman)?.name).toBe('player');
    expect(reset.actions.at(-1)?.type).toBe('RESET');
  });
});
