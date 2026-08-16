import { describe, expect, it } from 'vitest';
import { probes } from './content';
import {
  canAdvance,
  createGame,
  gameReducer,
  restoreSnapshot,
  toSnapshot,
  type GameMachineAction,
  type GameMachineState,
} from './gameMachine';
import { calculateScore, rankBestDisguisedAi } from './scoring';

function createLobby(seed = 7): GameMachineState {
  return createGame({
    nickname: 'player',
    avatarId: 'human_1',
    consent: false,
    seed,
    startedAt: 1_000,
  });
}

function advance(state: GameMachineState, atOffset = state.actions.length + 1): GameMachineState {
  return gameReducer(state, { type: 'ADVANCE', at: state.startedAt + atOffset });
}

function aiSeatIndex(state: GameMachineState, excludedSeatId?: string): number {
  return state.seats.findIndex((seat) => !seat.isHuman && seat.id !== excludedSeatId);
}

function resolvePendingAi(state: GameMachineState): GameMachineState {
  let next = state;
  for (const turn of state.aiTurns.filter((candidate) => candidate.status === 'pending')) {
    next = gameReducer(next, {
      type: 'RESOLVE_AI_RESPONSE',
      requestId: turn.id,
      output: {
        text: `engine ${turn.purpose} ${turn.seatId}`,
        delayMs: 800,
        ...(turn.purpose === 'vote' ? { voteFor: turn.candidateSeatIds![0] } : {}),
      },
      at: Math.max(next.startedAt + 800, turn.requestedAt + 800),
    });
  }
  return next;
}

function playToQuestionOne(seed = 7): GameMachineState {
  let state = advance(createLobby(seed), 1);
  state = gameReducer(state, { type: 'SUBMIT_INTRO', text: 'hello everyone', at: state.startedAt + 10 });
  state = resolvePendingAi(state);
  return advance(state, 20);
}

function answerProbe(state: GameMachineState): GameMachineState {
  let next = gameReducer(state, { type: 'DRAW_PROBE', at: state.startedAt + 30 });
  next = gameReducer(next, { type: 'SELECT_PROBE', probeId: next.offeredProbeIds[0], at: state.startedAt + 31 });
  next = gameReducer(next, {
    type: 'SELECT_TARGET',
    seatId: aiSeatIndex(next),
    at: state.startedAt + 40,
  });
  next = gameReducer(next, { type: 'SUBMIT_PROBE_ANSWER', at: state.startedAt + 50 });
  next = resolvePendingAi(next);
  return gameReducer(next, { type: 'SELECT_TAG', tag: 'natural', at: state.startedAt + 60 });
}

function playToQuestionTwo(seed = 7): GameMachineState {
  return resolvePendingAi(advance(answerProbe(playToQuestionOne(seed)), 70));
}

function playToTask(seed = 7): GameMachineState {
  let state = playToQuestionTwo(seed);
  state = gameReducer(state, {
    type: 'SUBMIT_PLAYER_RESPONSE',
    text: 'my follow-up answer',
    at: state.startedAt + 80,
  });
  return advance(state, 90);
}

function playToVote(seed = 7): GameMachineState {
  let state = playToTask(seed);
  state = gameReducer(state, { type: 'SUBMIT_TASK', text: 'my creative task answer', at: state.startedAt + 100 });
  state = resolvePendingAi(state);
  return advance(state, 110);
}

function illegalWithoutMutation(state: GameMachineState, action: GameMachineAction, message: RegExp): void {
  const before = structuredClone(state);
  expect(() => gameReducer(state, action)).toThrow(message);
  expect(state).toEqual(before);
}

describe('game machine', () => {
  it('queues persona work and only adds the typed engine output after RESOLVE_AI_RESPONSE', () => {
    let state = advance(createLobby(), 1);
    state = gameReducer(state, {
      type: 'SUBMIT_INTRO',
      text: 'human first',
      at: state.startedAt + 10,
    });

    expect(state.messages).toHaveLength(1);
    expect(state.aiTurns.filter((turn) => turn.status === 'pending')).toHaveLength(5);
    expect(canAdvance(state)).toBe(false);

    const pending = state.aiTurns.find((turn) => turn.status === 'pending')!;
    state = gameReducer(state, {
      type: 'RESOLVE_AI_RESPONSE',
      requestId: pending.id,
      output: { text: '来自引擎的回答', delayMs: 800 },
      at: state.startedAt + 810,
    });

    expect(state.messages.at(-1)).toMatchObject({ seatId: pending.seatId, text: '来自引擎的回答' });
    expect(state.aiTurns.find((turn) => turn.id === pending.id)).toMatchObject({
      status: 'resolved',
      degraded: false,
    });
  });

  it('creates one human among six deterministic seats and rejects voting outside vote phase', () => {
    const state = createLobby();

    expect(state.seats).toHaveLength(6);
    expect(state.seats.filter((seat) => seat.isHuman)).toHaveLength(1);
    expect(() => gameReducer(state, { type: 'CAST_VOTE', seatId: 2 })).toThrow(/vote phase/i);
  });

  it('runs all eight phases with the expected message participants', () => {
    let state = createLobby();
    expect(state.phase).toBe('lobby');
    expect(state.messages).toHaveLength(0);

    state = advance(state, 1);
    expect(state.phase).toBe('intro');
    state = gameReducer(state, { type: 'SUBMIT_INTRO', text: 'hello everyone', at: state.startedAt + 10 });
    expect(state.messages).toHaveLength(1);
    state = resolvePendingAi(state);
    expect(state.messages).toHaveLength(6);
    expect(state.messages.filter((message) => message.seatId === state.humanSeatId)).toHaveLength(1);
    const introAiAuthors = state.messages
      .filter((message) => message.seatId !== state.humanSeatId)
      .map((message) => message.seatId);
    expect(introAiAuthors).toHaveLength(5);
    expect(new Set(introAiAuthors)).toHaveLength(5);
    expect([...introAiAuthors].sort()).toEqual(
      state.seats.filter((seat) => !seat.isHuman).map((seat) => seat.id).sort(),
    );

    state = advance(state, 20);
    expect(state.phase).toBe('question1');
    const beforeProbeMessages = state.messages.length;
    state = answerProbe(state);
    const probeMessages = state.messages.slice(beforeProbeMessages);
    expect(probeMessages).toHaveLength(1);
    expect(probeMessages[0].seatId).toBe(state.selectedTargetSeatId);
    expect(probeMessages.some((message) => message.seatId === state.humanSeatId)).toBe(false);

    const beforeQuestionMessages = state.messages.length;
    state = advance(state, 70);
    expect(state.phase).toBe('question2');
    expect(state.questionerSeatId).toBeTruthy();
    expect(state.messages.slice(beforeQuestionMessages)).toHaveLength(0);
    state = resolvePendingAi(state);
    const questionMessages = state.messages.slice(beforeQuestionMessages);
    expect(questionMessages).toHaveLength(1);
    expect(questionMessages[0].seatId).toBe(state.questionerSeatId);
    state = gameReducer(state, { type: 'SUBMIT_PLAYER_RESPONSE', text: 'my response', at: state.startedAt + 80 });
    expect(state.messages.at(-1)?.seatId).toBe(state.humanSeatId);

    state = advance(state, 90);
    expect(state.phase).toBe('task');
    const beforeTaskMessages = state.messages.length;
    state = gameReducer(state, { type: 'SUBMIT_TASK', text: 'my task', at: state.startedAt + 100 });
    state = resolvePendingAi(state);
    expect(state.messages.slice(beforeTaskMessages).map((message) => message.seatId).sort()).toEqual(
      state.seats.map((seat) => seat.id).sort(),
    );

    state = advance(state, 110);
    expect(state.phase).toBe('vote');
    const bestAiId = rankBestDisguisedAi({
      candidates: state.seats
        .filter((seat) => !seat.isHuman)
        .map((seat) => ({
          id: seat.id,
          suspicion: state.suspicion[seat.id],
          baseDisguiseStrength: seat.persona!.baseDisguiseStrength,
          answerPerformance: state.answerPerformance[seat.id],
          playerTag: seat.id === state.selectedTargetSeatId ? state.selectedTag : undefined,
        })),
    });
    const bestAiIndex = state.seats.findIndex((seat) => seat.id === bestAiId);
    const beforeVoteMessages = state.messages.length;
    state = gameReducer(state, { type: 'CAST_VOTE', seatId: bestAiIndex, at: state.startedAt + 120 });
    state = resolvePendingAi(state);
    expect(state.messages.slice(beforeVoteMessages).map((message) => message.seatId).sort()).toEqual(
      state.seats.filter((seat) => !seat.isHuman).map((seat) => seat.id).sort(),
    );

    state = advance(state, 130);
    expect(state.phase).toBe('reveal');
    expect(state.result?.revealedSeatId).toBe(bestAiId);
    state = advance(state, 140);
    expect(state.phase).toBe('settlement');
    expect(state.profileReadyResult).toBeDefined();
  });

  it('lets only the selected AI produce the probe answer', () => {
    let state = playToQuestionOne();
    state = gameReducer(state, { type: 'DRAW_PROBE' });
    state = gameReducer(state, { type: 'SELECT_PROBE', probeId: state.offeredProbeIds[0] });
    const targetIndex = aiSeatIndex(state);
    const targetId = state.seats[targetIndex].id;
    state = gameReducer(state, { type: 'SELECT_TARGET', seatId: targetIndex });
    const before = state.messages;

    const queued = gameReducer(state, { type: 'SUBMIT_PROBE_ANSWER' });
    expect(queued.messages).toHaveLength(before.length);
    const answered = resolvePendingAi(queued);
    const added = answered.messages.slice(before.length);

    expect(added).toHaveLength(1);
    expect(added[0].seatId).toBe(targetId);
    expect(answered.submissions.probe).toBe(added[0].text);
    expect(added.some((message) => message.seatId === state.humanSeatId)).toBe(false);
  });

  it('does not queue a duplicate probe response when timeout fires while the engine is pending', () => {
    let state = playToQuestionOne();
    state = gameReducer(state, { type: 'DRAW_PROBE' });
    state = gameReducer(state, { type: 'SELECT_PROBE', probeId: state.offeredProbeIds[0] });
    state = gameReducer(state, { type: 'SELECT_TARGET', seatId: aiSeatIndex(state) });
    state = gameReducer(state, { type: 'SUBMIT_PROBE_ANSWER' });
    const pendingIds = state.aiTurns.filter((turn) => turn.status === 'pending').map((turn) => turn.id);

    const timedOut = gameReducer(state, { type: 'TIMEOUT' });

    expect(timedOut.aiTurns.filter((turn) => turn.status === 'pending').map((turn) => turn.id)).toEqual(pendingIds);
    expect(timedOut.selectedTag).toBe('neutral');
  });

  it('draws three deterministic probes without replacement and only accepts an offered probe', () => {
    const first = gameReducer(playToQuestionOne(17), { type: 'DRAW_PROBE' });
    const repeated = gameReducer(playToQuestionOne(17), { type: 'DRAW_PROBE' });
    const libraryOnlyProbe = probes.find((probe) => !first.offeredProbeIds.includes(probe.id))!;

    expect(first.offeredProbeIds).toHaveLength(3);
    expect(new Set(first.offeredProbeIds)).toHaveLength(3);
    expect(first.offeredProbeIds).toEqual(repeated.offeredProbeIds);
    expect(() => gameReducer(first, { type: 'SELECT_PROBE', probeId: libraryOnlyProbe.id })).toThrow(/offered probe/i);
    expect(gameReducer(first, { type: 'SELECT_PROBE', probeId: first.offeredProbeIds[1] }).selectedProbeId)
      .toBe(first.offeredProbeIds[1]);
  });

  it('selects and persists a seeded questioner independently from all five AI seats', () => {
    const sameSeedA = playToQuestionTwo(23);
    const sameSeedB = playToQuestionTwo(23);
    const targetCanAsk = playToQuestionTwo(1);
    const differentQuestioner = playToQuestionTwo(2);

    expect(sameSeedA.questionerSeatId).toBe(sameSeedB.questionerSeatId);
    expect(sameSeedA.seats.find((seat) => seat.id === sameSeedA.questionerSeatId)?.isHuman).toBe(false);
    expect(targetCanAsk.questionerSeatId).toBe(targetCanAsk.selectedTargetSeatId);
    expect(differentQuestioner.questionerSeatId).not.toBe(targetCanAsk.questionerSeatId);
    expect(restoreSnapshot(toSnapshot(sameSeedA)).questionerSeatId).toBe(sameSeedA.questionerSeatId);
  });

  it('rejects ADVANCE without mutation whenever the current phase prerequisite is incomplete', () => {
    const lobby = createLobby();
    const unreadySeats = lobby.seats.map(
      (seat, index) => index === 0 ? { ...seat, isReady: false } : seat,
    ) as GameMachineState['seats'];
    const intro = advance(lobby);
    const question1 = playToQuestionOne();
    const question2 = playToQuestionTwo();
    const task = playToTask();
    const vote = playToVote();
    const voted = resolvePendingAi(gameReducer(vote, { type: 'CAST_VOTE', seatId: aiSeatIndex(vote) }));
    const reveal = advance(voted, 130);
    const settlement = advance(reveal, 140);
    const incompleteStates: GameMachineState[] = [
      { ...lobby, seats: unreadySeats },
      intro,
      question1,
      question2,
      task,
      vote,
      { ...reveal, result: undefined },
      settlement,
    ];

    for (const state of incompleteStates) {
      const before = structuredClone(state);
      expect(() => gameReducer(state, { type: 'ADVANCE' })).toThrow(/cannot advance/i);
      expect(state).toEqual(before);
    }
  });

  it('interprets numeric seatId strictly as a zero-based integer from 0 through 5', () => {
    const state = gameReducer(playToQuestionOne(), { type: 'DRAW_PROBE' });
    const aiIndex = aiSeatIndex(state);
    const selected = gameReducer(state, { type: 'SELECT_TARGET', seatId: aiIndex });

    expect(selected.selectedTargetSeatId).toBe(state.seats[aiIndex].id);
    for (const invalidSeatId of [-1, 1.5, 6]) {
      expect(() => gameReducer(state, { type: 'SELECT_TARGET', seatId: invalidSeatId })).toThrow(/0.*5/i);
    }
    expect(() => gameReducer(state, {
      type: 'SELECT_TARGET',
      seatId: state.seats[aiIndex].id as unknown as number,
    })).toThrow(/0.*5/i);
  });

  it('records all five AI voters and computes the best-disguised AI score', () => {
    let state = playToVote();
    const aiSeats = state.seats.filter((seat) => !seat.isHuman);
    const bestAiId = rankBestDisguisedAi({
      candidates: aiSeats.map((seat) => ({
        id: seat.id,
        suspicion: state.suspicion[seat.id],
        baseDisguiseStrength: seat.persona!.baseDisguiseStrength,
        answerPerformance: state.answerPerformance[seat.id],
        playerTag: seat.id === state.selectedTargetSeatId ? state.selectedTag : undefined,
      })),
    });
    const bestAiIndex = state.seats.findIndex((seat) => seat.id === bestAiId);
    state = gameReducer(state, { type: 'CAST_VOTE', seatId: bestAiIndex });
    state = resolvePendingAi(state);

    expect(aiSeats.map((seat) => seat.id).filter((seatId) => seatId in state.votes).sort())
      .toEqual(aiSeats.map((seat) => seat.id).sort());
    expect(Object.values(state.votes).every((targetId) => state.seats.some((seat) => seat.id === targetId))).toBe(true);
    state = advance(state, 130);
    const aiVotesForHuman = aiSeats.filter((seat) => state.votes[seat.id] === state.humanSeatId).length;
    const expectedScore = calculateScore({
      aiVotesForHuman,
      guessedBestAi: true,
      completed: true,
      naturalness: Math.max(0, Math.min(10, 10 - state.suspicion[state.humanSeatId])),
    });

    expect(state.bestDisguisedAiId).toBe(bestAiId);
    expect(state.scoreBreakdown).toEqual(expectedScore);
    expect(state.result?.finalScore).toBe(expectedScore.total);
  });

  it('lets the player tag change the best AI and therefore the 30-point identification result', () => {
    const base = playToVote(31);
    const aiSeats = base.seats.filter((seat) => !seat.isHuman);
    const taggedSeat = aiSeats[0];
    const challenger = aiSeats[1];
    const prepared: GameMachineState = {
      ...base,
      selectedTargetSeatId: taggedSeat.id,
      suspicion: Object.fromEntries(base.seats.map((seat) => [seat.id, 0])),
      answerPerformance: Object.fromEntries(aiSeats.map((seat) => [seat.id, 0])),
      seats: base.seats.map((seat) => seat.isHuman ? seat : {
        ...seat,
        persona: {
          ...seat.persona!,
          baseDisguiseStrength: seat.id === taggedSeat.id ? 7 : seat.id === challenger.id ? 9 : -20,
        },
      }) as GameMachineState['seats'],
    };

    function revealForTag(tag: string) {
      let state: GameMachineState = { ...prepared, selectedTag: tag, tags: [tag] };
      state = gameReducer(state, {
        type: 'CAST_VOTE',
        seatId: state.seats.findIndex((seat) => seat.id === taggedSeat.id),
      });
      state = resolvePendingAi(state);
      return advance(state, 130);
    }

    const natural = revealForTag('natural');
    const scripted = revealForTag('scripted');

    expect(natural.bestDisguisedAiId).toBe(taggedSeat.id);
    expect(scripted.bestDisguisedAiId).toBe(challenger.id);
    expect(natural.scoreBreakdown!.identification - scripted.scoreBreakdown!.identification).toBe(30);
    expect(natural.result!.finalScore - scripted.result!.finalScore).toBe(30);
  });

  it('uses quick replies and neutral defaults for intro, question1, question2, task, and vote timeouts', () => {
    let intro = advance(createLobby(9));
    intro = gameReducer(intro, { type: 'TIMEOUT' });
    intro = resolvePendingAi(intro);
    expect(intro.messages).toHaveLength(6);
    expect(intro.messages.filter((message) => message.seatId === intro.humanSeatId)).toHaveLength(1);
    expect(canAdvance(intro)).toBe(true);

    let questionOne = advance(intro);
    const beforeProbeTimeout = questionOne.messages.length;
    questionOne = gameReducer(questionOne, { type: 'TIMEOUT' });
    questionOne = resolvePendingAi(questionOne);
    expect(questionOne.offeredProbeIds).toHaveLength(3);
    expect(questionOne.selectedProbeId).toBe(questionOne.offeredProbeIds[0]);
    expect(questionOne.selectedTag).toBe('neutral');
    expect(questionOne.messages.slice(beforeProbeTimeout)).toHaveLength(1);
    expect(questionOne.messages.at(-1)?.seatId).toBe(questionOne.selectedTargetSeatId);
    expect(canAdvance(questionOne)).toBe(true);

    let questionTwo = playToQuestionTwo();
    questionTwo = gameReducer(questionTwo, { type: 'TIMEOUT' });
    expect(questionTwo.submissions.question).toBeTruthy();
    expect(questionTwo.messages.at(-1)?.seatId).toBe(questionTwo.humanSeatId);
    expect(canAdvance(questionTwo)).toBe(true);

    let task = advance(questionTwo, 90);
    task = gameReducer(task, { type: 'TIMEOUT' });
    task = resolvePendingAi(task);
    expect(task.submissions.task).toBeTruthy();
    expect(task.messages.slice(-6).map((message) => message.seatId).sort())
      .toEqual(task.seats.map((seat) => seat.id).sort());
    expect(canAdvance(task)).toBe(true);

    let vote = advance(task, 110);
    vote = gameReducer(vote, { type: 'TIMEOUT' });
    vote = resolvePendingAi(vote);
    expect(vote.votes[vote.humanSeatId]).toBe(vote.seats.find((seat) => !seat.isHuman)?.id);
    expect(vote.seats.filter((seat) => !seat.isHuman).every((seat) => seat.id in vote.votes)).toBe(true);
    expect(canAdvance(vote)).toBe(true);
  });

  it('throws representative illegal actions in every phase without mutating state', () => {
    const lobby = createLobby();
    const intro = advance(lobby, 1);
    const question1 = playToQuestionOne();
    const question2 = playToQuestionTwo();
    const task = playToTask();
    const vote = playToVote();
    const voted = resolvePendingAi(gameReducer(vote, { type: 'CAST_VOTE', seatId: aiSeatIndex(vote) }));
    const reveal = advance(voted, 130);
    const settlement = advance(reveal, 140);

    illegalWithoutMutation(lobby, { type: 'SUBMIT_INTRO', text: 'early' }, /intro phase/i);
    illegalWithoutMutation(intro, { type: 'DRAW_PROBE' }, /question1 phase/i);
    illegalWithoutMutation(question1, { type: 'SUBMIT_TASK', text: 'early' }, /task phase/i);
    illegalWithoutMutation(question2, { type: 'SELECT_TAG', tag: 'late' }, /question1 phase/i);
    illegalWithoutMutation(task, { type: 'CAST_VOTE', seatId: aiSeatIndex(task) }, /vote phase/i);
    illegalWithoutMutation(vote, { type: 'SUBMIT_PLAYER_RESPONSE', text: 'late' }, /question2 phase/i);
    illegalWithoutMutation(reveal, { type: 'TIMEOUT' }, /reveal phase/i);
    illegalWithoutMutation(settlement, { type: 'ADVANCE' }, /cannot advance/i);
  });

  it('records accepted actions relative to startedAt', () => {
    const initial = createLobby(1);
    const state = gameReducer(initial, { type: 'ADVANCE', at: initial.startedAt + 125 });

    expect(state.actions.at(-1)).toMatchObject({ type: 'ADVANCE', atMs: 125 });
  });

  it('normalizes an accepted action timestamp that moves backwards', () => {
    const initial = createLobby();
    const intro = gameReducer(initial, { type: 'ADVANCE', at: initial.startedAt + 125 });
    const submitted = gameReducer(intro, {
      type: 'SUBMIT_INTRO',
      text: 'clock changes must not rewind the game log',
      at: initial.startedAt + 100,
    });

    expect(submitted.actions.at(-1)).toMatchObject({ type: 'SUBMIT_INTRO', atMs: 125 });
    expect(submitted.timing.elapsedMs).toBe(125);
    expect(submitted.messages.find((message) => message.seatId === submitted.humanSeatId)?.createdAt)
      .toBe(initial.startedAt + 125);
  });

  it('round-trips a versioned snapshot without retaining runtime timer handles', () => {
    const state = answerProbe(playToQuestionOne());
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
      offeredProbeIds: state.offeredProbeIds,
    });
    expect(restored).not.toHaveProperty('runtime');
  });

  it('normalizes legacy V1 snapshots that predate offeredProbeIds', () => {
    const legacySnapshot = structuredClone(toSnapshot(playToQuestionOne()));
    delete (legacySnapshot.state as { offeredProbeIds?: string[] }).offeredProbeIds;

    const restored = restoreSnapshot(legacySnapshot);
    expect(restored.offeredProbeIds).toEqual([]);
    expect(() => gameReducer(restored, { type: 'SELECT_PROBE', probeId: probes[0].id })).toThrow(/offered probe/i);

    const timedOut = resolvePendingAi(gameReducer(restored, { type: 'TIMEOUT' }));
    expect(timedOut.offeredProbeIds).toHaveLength(3);
    expect(timedOut.selectedProbeId).toBe(timedOut.offeredProbeIds[0]);
    expect(canAdvance(timedOut)).toBe(true);
  });

  it('rejects a malformed pending AI request that cannot be resumed safely', () => {
    let state = advance(createLobby(), 1);
    state = gameReducer(state, { type: 'SUBMIT_INTRO', text: 'hello' });
    const snapshot = toSnapshot(state);
    snapshot.state.aiTurns![0] = { ...snapshot.state.aiTurns![0], seatId: 'missing-seat' };

    expect(() => restoreSnapshot(snapshot)).toThrow(/invalid game snapshot/i);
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
