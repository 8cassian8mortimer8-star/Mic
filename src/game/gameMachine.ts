import { personaResponses, personas, probes, quickReplies, tasks } from './content';
import type { PersonaOutput } from './personaEngine';
import { createSeededRandom, saltSeed } from './random';
import { calculateScore, rankBestDisguisedAi, scoreSuspicion, type ScoreBreakdown } from './scoring';
import { PHASES, type GameState, type Message, type Persona, type Phase, type Seat } from './types';

export interface GameConfig {
  nickname: string;
  avatarId: string;
  consent: boolean;
  seed: number;
  startedAt?: number;
}

export interface MachineEvent {
  type: GameMachineAction['type'];
  atMs: number;
}

export interface ProfileReadyResult {
  decisionTimesMs: readonly number[];
  tagRevisionCount: number;
  aiRecognition: { correct: number; total: number };
}

export interface GameMachineState extends GameState {
  startedAt: number;
  humanSeatId: string;
  config: Omit<GameConfig, 'startedAt'>;
  actions: MachineEvent[];
  offeredProbeIds: string[];
  selectedProbeId?: string;
  selectedTargetSeatId?: string;
  questionerSeatId?: string;
  selectedTag?: string;
  selectedTaskId?: string;
  submissions: Partial<Record<'intro' | 'probe' | 'question' | 'task', string>>;
  suspicion: Record<string, number>;
  decisionTimesMs: number[];
  tagRevisionCount: number;
  bestDisguisedAiId?: string;
  scoreBreakdown?: ScoreBreakdown;
  profileReadyResult?: ProfileReadyResult;
  runtime?: { timerHandle: number };
}

export interface GameSnapshotV1 {
  schemaVersion: 1;
  state: Omit<GameMachineState, 'runtime'>;
}

type TimedAction = { at?: number };

export type GameMachineAction =
  | ({ type: 'ADVANCE' } & TimedAction)
  | ({ type: 'SUBMIT_INTRO'; text: string } & TimedAction)
  | ({ type: 'DRAW_PROBE' } & TimedAction)
  | ({ type: 'SELECT_PROBE'; probeId: string } & TimedAction)
  | ({ type: 'SELECT_TARGET'; seatId: number } & TimedAction)
  | ({ type: 'SUBMIT_PROBE_ANSWER' } & TimedAction)
  | ({ type: 'SELECT_TAG'; tag: string } & TimedAction)
  | ({ type: 'SUBMIT_PLAYER_RESPONSE'; text: string } & TimedAction)
  | ({ type: 'SUBMIT_TASK'; text: string } & TimedAction)
  | ({ type: 'CAST_VOTE'; seatId: number } & TimedAction)
  | ({ type: 'TIMEOUT' } & TimedAction)
  | ({ type: 'RESET' } & TimedAction)
  | { type: 'RESTORE'; snapshot: GameSnapshotV1 };

const PHASE_DURATION_MS: Partial<Record<Phase, number>> = {
  intro: 30_000,
  question1: 45_000,
  question2: 30_000,
  task: 45_000,
  vote: 30_000,
  reveal: 10_000,
};

const RESPONSE_POOL_BY_PHASE = {
  intro: 'intro',
  question1: 'probe',
  question2: 'question',
  task: 'task',
  vote: 'vote',
} as const;

const RECOVERABLE_PERSONA_IDS = new Set(
  personas
    .map((persona) => persona.id)
    .filter((personaId) => Object.hasOwn(personaResponses, personaId)),
);

function assertPhase(state: GameMachineState, phase: Phase, action: string): void {
  if (state.phase !== phase) {
    throw new Error(`${action} is only valid during the ${phase} phase`);
  }
}

function actionTime(state: GameMachineState, action: TimedAction): number {
  const candidate = action.at ?? Date.now();
  if (!Number.isFinite(candidate)) {
    throw new Error('Action timestamp must be finite');
  }
  const latestAcceptedAt = state.startedAt + (state.actions.at(-1)?.atMs ?? 0);
  return Math.max(state.startedAt, latestAcceptedAt, candidate);
}

function appendEvent(
  state: GameMachineState,
  type: GameMachineAction['type'],
  at: number,
): GameMachineState {
  return {
    ...state,
    actions: [...state.actions, { type, atMs: at - state.startedAt }],
    timing: { ...state.timing, elapsedMs: at - state.startedAt },
  };
}

function asSeats(seats: Seat[]): GameMachineState['seats'] {
  if (seats.length !== 6) {
    throw new Error('A game requires exactly six seats');
  }
  return seats as GameMachineState['seats'];
}

function buildSeats(config: GameConfig): { seats: GameMachineState['seats']; humanSeatId: string } {
  const random = createSeededRandom(saltSeed(config.seed, 'seats'));
  const shuffledPersonas = [...personas];
  for (let index = shuffledPersonas.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffledPersonas[index], shuffledPersonas[swapIndex]] = [shuffledPersonas[swapIndex], shuffledPersonas[index]];
  }
  shuffledPersonas.length = 5;
  const humanIndex = Math.floor(random() * 6);
  const humanSeatId = `seat-${humanIndex + 1}`;
  let aiIndex = 0;
  const seats = Array.from({ length: 6 }, (_, index): Seat => {
    if (index === humanIndex) {
      return { id: humanSeatId, name: config.nickname, isHuman: true, isReady: true };
    }
    const persona = shuffledPersonas[aiIndex++];
    return { id: `seat-${index + 1}`, name: persona.name, persona, isHuman: false, isReady: true };
  });

  return { seats: asSeats(seats), humanSeatId };
}

function initialSuspicion(seats: readonly Seat[], seed: number): Record<string, number> {
  return Object.fromEntries(seats.map((seat) => {
    if (seat.isHuman) return [seat.id, 0];
    const random = createSeededRandom(saltSeed(seed, 'suspicion', seat.persona?.id ?? seat.id));
    return [seat.id, Math.floor(random() * 5) - 2];
  }));
}

export function createGame(config: GameConfig): GameMachineState {
  const startedAt = Number.isFinite(config.startedAt) ? Math.trunc(config.startedAt!) : Date.now();
  const normalizedConfig = {
    nickname: config.nickname.trim() || 'Player',
    avatarId: config.avatarId,
    consent: config.consent,
    seed: Number.isFinite(config.seed) ? Math.trunc(config.seed) : 0,
  };
  const { seats, humanSeatId } = buildSeats({ ...normalizedConfig, startedAt });

  return {
    schemaVersion: 1,
    phase: 'lobby',
    seats,
    messages: [],
    tags: [],
    votes: {},
    score: 0,
    randomSeed: normalizedConfig.seed,
    timing: { phaseStartedAt: startedAt, elapsedMs: 0 },
    consent: { audioEnabled: false, dataCollectionAllowed: normalizedConfig.consent },
    startedAt,
    humanSeatId,
    config: normalizedConfig,
    actions: [],
    offeredProbeIds: [],
    submissions: {},
    suspicion: initialSuspicion(seats, normalizedConfig.seed),
    decisionTimesMs: [],
    tagRevisionCount: 0,
  };
}

function addMessage(state: GameMachineState, seatId: string, text: string, createdAt: number): GameMachineState {
  const message: Message = {
    id: `${seatId === state.humanSeatId ? 'human' : 'ai'}-${state.messages.length + 1}`,
    seatId,
    text,
    createdAt,
  };
  return { ...state, messages: [...state.messages, message] };
}

function personaOutput(state: GameMachineState, seat: Seat, phase: keyof typeof RESPONSE_POOL_BY_PHASE): PersonaOutput {
  const pool = personaResponses[seat.persona!.id][RESPONSE_POOL_BY_PHASE[phase]];
  const random = createSeededRandom(saltSeed(
    state.randomSeed,
    seat.persona!.id,
    phase,
    String(state.messages.length),
    state.selectedProbeId ?? '',
    state.selectedTaskId ?? '',
  ));
  return {
    text: pool[Math.floor(random() * pool.length)],
    delayMs: 800 + Math.floor(random() * 1_401),
  };
}

function attachAiMessages(state: GameMachineState, phase: keyof typeof RESPONSE_POOL_BY_PHASE, at: number): GameMachineState {
  let next = state;
  for (const seat of state.seats.filter((candidate) => !candidate.isHuman)) {
    const output = personaOutput(next, seat, phase);
    next = addMessage(next, seat.id, output.text, at + output.delayMs);
    if (phase === 'question1' || phase === 'task') {
      next = {
        ...next,
        suspicion: {
          ...next.suspicion,
          [seat.id]: (next.suspicion[seat.id] ?? 0) + scoreSuspicion({ responseMs: output.delayMs, text: output.text }),
        },
      };
    }
  }
  return next;
}

function submitHuman(
  state: GameMachineState,
  key: keyof GameMachineState['submissions'],
  text: string,
  at: number,
): GameMachineState {
  const normalizedText = text.trim();
  if (!normalizedText) {
    throw new Error('Submission text cannot be empty');
  }
  if (state.submissions[key] !== undefined) {
    throw new Error(`${key} has already been submitted`);
  }
  const responseMs = Math.max(0, at - state.timing.phaseStartedAt);
  const withMessage = addMessage(state, state.humanSeatId, normalizedText, at);
  return {
    ...withMessage,
    submissions: { ...withMessage.submissions, [key]: normalizedText },
    suspicion: {
      ...withMessage.suspicion,
      [state.humanSeatId]: (withMessage.suspicion[state.humanSeatId] ?? 0)
        + scoreSuspicion({ responseMs, text: normalizedText }),
    },
    decisionTimesMs: [...withMessage.decisionTimesMs, responseMs],
  };
}

function enterPhase(state: GameMachineState, phase: Phase, at: number): GameMachineState {
  const duration = PHASE_DURATION_MS[phase];
  return {
    ...state,
    phase,
    timing: {
      phaseStartedAt: at,
      ...(duration === undefined ? {} : { phaseEndsAt: at + duration }),
      elapsedMs: at - state.startedAt,
    },
  };
}

function nextPhase(phase: Phase): Phase | undefined {
  return PHASES[PHASES.indexOf(phase) + 1];
}

export function canAdvance(state: GameMachineState): boolean {
  switch (state.phase) {
    case 'lobby': return state.seats.length === 6 && state.seats.every((seat) => seat.isReady);
    case 'intro': return state.submissions.intro !== undefined;
    case 'question1': return Boolean(
      state.selectedProbeId
      && state.selectedTargetSeatId
      && state.submissions.probe !== undefined
      && state.selectedTag,
    );
    case 'question2': return state.submissions.question !== undefined;
    case 'task': return state.submissions.task !== undefined;
    case 'vote': return Object.keys(state.votes).length === state.seats.length;
    case 'reveal': return state.result !== undefined;
    case 'settlement': return false;
  }
}

function selectDeterministic<T extends { id: string }>(
  values: readonly T[],
  state: GameMachineState,
  salt: string,
): T {
  const random = createSeededRandom(saltSeed(state.randomSeed, salt, String(state.actions.length)));
  return values[Math.floor(random() * values.length)];
}

function sampleDeterministic<T extends { id: string }>(
  values: readonly T[],
  count: number,
  state: GameMachineState,
  salt: string,
): T[] {
  const random = createSeededRandom(saltSeed(state.randomSeed, salt, String(state.actions.length)));
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, count);
}

function resolveSeatId(state: GameMachineState, seatId: number): string {
  if (typeof seatId !== 'number' || !Number.isInteger(seatId) || seatId < 0 || seatId > 5) {
    throw new Error('seatId must be an integer from 0 through 5');
  }
  return state.seats[seatId].id;
}

function answerSelectedProbe(state: GameMachineState, at: number): GameMachineState {
  if (!state.selectedProbeId || !state.selectedTargetSeatId) {
    throw new Error('Select a probe and target before answering');
  }
  if (state.submissions.probe !== undefined) {
    throw new Error('probe has already been submitted');
  }
  const target = state.seats.find((seat) => seat.id === state.selectedTargetSeatId);
  if (!target?.persona || target.isHuman) {
    throw new Error('Probe target must be an AI seat');
  }
  const output = personaOutput(state, target, 'question1');
  const withAnswer = addMessage(state, target.id, output.text, at + output.delayMs);
  return {
    ...withAnswer,
    submissions: { ...withAnswer.submissions, probe: output.text },
    suspicion: {
      ...withAnswer.suspicion,
      [target.id]: (withAnswer.suspicion[target.id] ?? 0)
        + scoreSuspicion({ responseMs: output.delayMs, text: output.text }),
    },
  };
}

function createAiVotes(state: GameMachineState): Record<string, string> {
  const votes = { ...state.votes };
  for (const voter of state.seats.filter((seat) => !seat.isHuman)) {
    const candidates = state.seats.filter((seat) => seat.id !== voter.id);
    const random = createSeededRandom(saltSeed(state.randomSeed, 'vote', voter.id));
    let selected = candidates[0];
    let selectedScore = Number.NEGATIVE_INFINITY;
    for (const candidate of candidates) {
      const score = (state.suspicion[candidate.id] ?? 0) + random() * 3;
      if (score > selectedScore) {
        selected = candidate;
        selectedScore = score;
      }
    }
    votes[voter.id] = selected.id;
  }
  return votes;
}

function settleVote(state: GameMachineState): GameMachineState {
  const humanGuess = state.votes[state.humanSeatId];
  const bestDisguisedAiId = rankBestDisguisedAi({
    candidates: state.seats
      .filter((seat) => !seat.isHuman)
      .map((seat) => ({ id: seat.id, suspicion: state.suspicion[seat.id] ?? 0 })),
  });
  const aiVotesForHuman = state.seats
    .filter((seat) => !seat.isHuman && state.votes[seat.id] === state.humanSeatId)
    .length;
  const naturalness = Math.max(0, Math.min(10, 10 - (state.suspicion[state.humanSeatId] ?? 0)));
  const scoreBreakdown = calculateScore({
    aiVotesForHuman,
    guessedBestAi: humanGuess === bestDisguisedAiId,
    completed: true,
    naturalness,
  });
  return {
    ...state,
    score: scoreBreakdown.total,
    bestDisguisedAiId,
    scoreBreakdown,
    result: {
      revealedSeatId: humanGuess,
      winnerSeatId: humanGuess === bestDisguisedAiId ? state.humanSeatId : bestDisguisedAiId,
      finalScore: scoreBreakdown.total,
    },
  };
}

function advanceState(state: GameMachineState, at: number): GameMachineState {
  if (!canAdvance(state)) {
    throw new Error(`Cannot advance from ${state.phase}: phase requirements are incomplete`);
  }
  const phase = nextPhase(state.phase);
  if (!phase) throw new Error('Cannot advance beyond settlement');
  let next = enterPhase(state, phase, at);

  if (phase === 'question2') {
    const eligibleQuestioners = next.seats.filter((seat) => !seat.isHuman);
    const questioner = selectDeterministic(eligibleQuestioners, next, 'questioner');
    next = { ...next, questionerSeatId: questioner.id };
    const output = personaOutput(next, questioner, 'question2');
    next = addMessage(next, questioner.id, output.text, at + output.delayMs);
  } else if (phase === 'task') {
    next = { ...next, selectedTaskId: selectDeterministic(tasks, next, 'task').id };
  } else if (phase === 'reveal') {
    next = settleVote(next);
  } else if (phase === 'settlement') {
    next = {
      ...next,
      profileReadyResult: {
        decisionTimesMs: [...next.decisionTimesMs],
        tagRevisionCount: next.tagRevisionCount,
        aiRecognition: { correct: next.votes[next.humanSeatId] === next.bestDisguisedAiId ? 1 : 0, total: 1 },
      },
    };
  }

  return next;
}

function timeoutState(state: GameMachineState, at: number): GameMachineState {
  switch (state.phase) {
    case 'intro':
      return attachAiMessages(submitHuman(state, 'intro', selectDeterministic(
        quickReplies.intro.map((text, index) => ({ id: String(index), text })), state, 'timeout-intro',
      ).text, at), 'intro', at);
    case 'question1': {
      let next = state;
      if (next.offeredProbeIds.length === 0) {
        next = { ...next, offeredProbeIds: sampleDeterministic(probes, 3, next, 'timeout-probes').map((probe) => probe.id) };
      }
      if (!next.selectedProbeId) next = { ...next, selectedProbeId: next.offeredProbeIds[0] };
      if (!next.selectedTargetSeatId) next = { ...next, selectedTargetSeatId: next.seats.find((seat) => !seat.isHuman)!.id };
      if (next.submissions.probe === undefined) {
        next = answerSelectedProbe(next, at);
      }
      return { ...next, selectedTag: next.selectedTag ?? 'neutral', tags: next.tags.includes('neutral') ? next.tags : [...next.tags, 'neutral'] };
    }
    case 'question2':
      return submitHuman(state, 'question', selectDeterministic(
        quickReplies.question.map((text, index) => ({ id: String(index), text })), state, 'timeout-question',
      ).text, at);
    case 'task':
      return attachAiMessages(submitHuman(state, 'task', selectDeterministic(
        quickReplies.task.map((text, index) => ({ id: String(index), text })), state, 'timeout-task',
      ).text, at), 'task', at);
    case 'vote': {
      const neutralTarget = state.seats.find((seat) => !seat.isHuman)!.id;
      return { ...state, votes: createAiVotes({ ...state, votes: { ...state.votes, [state.humanSeatId]: neutralTarget } }) };
    }
    default:
      throw new Error(`TIMEOUT is not valid during the ${state.phase} phase`);
  }
}

export function gameReducer(state: GameMachineState, action: GameMachineAction): GameMachineState {
  if (action.type === 'RESTORE') return restoreSnapshot(action.snapshot);
  const at = actionTime(state, action);
  let next: GameMachineState;

  switch (action.type) {
    case 'ADVANCE':
      next = advanceState(state, at);
      break;
    case 'SUBMIT_INTRO':
      assertPhase(state, 'intro', action.type);
      next = attachAiMessages(submitHuman(state, 'intro', action.text, at), 'intro', at);
      break;
    case 'DRAW_PROBE':
      assertPhase(state, 'question1', action.type);
      next = {
        ...state,
        offeredProbeIds: sampleDeterministic(probes, 3, state, 'probes').map((probe) => probe.id),
        selectedProbeId: undefined,
      };
      break;
    case 'SELECT_PROBE':
      assertPhase(state, 'question1', action.type);
      if (!state.offeredProbeIds.includes(action.probeId)) {
        throw new Error(`Probe ${action.probeId} is not an offered probe`);
      }
      next = { ...state, selectedProbeId: action.probeId };
      break;
    case 'SELECT_TARGET': {
      assertPhase(state, 'question1', action.type);
      const seatId = resolveSeatId(state, action.seatId);
      if (seatId === state.humanSeatId) throw new Error('Probe target must be an AI seat');
      next = { ...state, selectedTargetSeatId: seatId };
      break;
    }
    case 'SUBMIT_PROBE_ANSWER':
      assertPhase(state, 'question1', action.type);
      next = answerSelectedProbe(state, at);
      break;
    case 'SELECT_TAG': {
      assertPhase(state, 'question1', action.type);
      const tag = action.tag.trim();
      if (!tag) throw new Error('Tag cannot be empty');
      next = {
        ...state,
        selectedTag: tag,
        tags: state.tags.includes(tag) ? state.tags : [...state.tags, tag],
        tagRevisionCount: state.selectedTag && state.selectedTag !== tag ? state.tagRevisionCount + 1 : state.tagRevisionCount,
      };
      break;
    }
    case 'SUBMIT_PLAYER_RESPONSE':
      assertPhase(state, 'question2', action.type);
      next = submitHuman(state, 'question', action.text, at);
      break;
    case 'SUBMIT_TASK':
      assertPhase(state, 'task', action.type);
      next = attachAiMessages(submitHuman(state, 'task', action.text, at), 'task', at);
      break;
    case 'CAST_VOTE': {
      assertPhase(state, 'vote', action.type);
      const seatId = resolveSeatId(state, action.seatId);
      if (seatId === state.humanSeatId) throw new Error('The human player cannot vote for themselves');
      next = { ...state, votes: createAiVotes({ ...state, votes: { ...state.votes, [state.humanSeatId]: seatId } }) };
      next = attachAiMessages(next, 'vote', at);
      break;
    }
    case 'TIMEOUT':
      next = timeoutState(state, at);
      break;
    case 'RESET':
      next = createGame({ ...state.config, startedAt: at });
      return appendEvent(next, action.type, at);
  }

  return appendEvent(next, action.type, at);
}

export function toSnapshot(state: GameMachineState): GameSnapshotV1 {
  const { runtime: _runtime, ...serializableState } = state;
  return structuredClone({ schemaVersion: 1 as const, state: serializableState });
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isFiniteNumber);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string');
}

function isNumberRecord(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every(isFiniteNumber);
}

function isOptionalString(record: UnknownRecord, key: string): boolean {
  return record[key] === undefined || typeof record[key] === 'string';
}

function isPersona(value: unknown): value is Persona {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.description === 'string'
    && isStringArray(value.tags);
}

function isSeat(value: unknown): value is Seat {
  if (!isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.name !== 'string'
    || typeof value.isHuman !== 'boolean'
    || typeof value.isReady !== 'boolean') return false;
  if (value.isHuman) return value.persona === undefined || isPersona(value.persona);
  return isPersona(value.persona) && RECOVERABLE_PERSONA_IDS.has(value.persona.id);
}

function isMessage(value: unknown): value is Message {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.seatId === 'string'
    && typeof value.text === 'string'
    && isFiniteNumber(value.createdAt);
}

function isTiming(value: unknown): boolean {
  return isRecord(value)
    && isFiniteNumber(value.phaseStartedAt)
    && isFiniteNumber(value.elapsedMs)
    && (value.phaseEndsAt === undefined || isFiniteNumber(value.phaseEndsAt));
}

function isConsent(value: unknown): boolean {
  return isRecord(value)
    && typeof value.audioEnabled === 'boolean'
    && typeof value.dataCollectionAllowed === 'boolean';
}

function isGameResult(value: unknown): boolean {
  return isRecord(value)
    && typeof value.revealedSeatId === 'string'
    && isOptionalString(value, 'winnerSeatId')
    && isFiniteNumber(value.finalScore);
}

function isConfig(value: unknown): boolean {
  return isRecord(value)
    && typeof value.nickname === 'string'
    && typeof value.avatarId === 'string'
    && typeof value.consent === 'boolean'
    && isFiniteNumber(value.seed);
}

function isMachineEvent(value: unknown): boolean {
  return isRecord(value) && typeof value.type === 'string' && isFiniteNumber(value.atMs);
}

function isSubmissions(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const allowedKeys = new Set(['intro', 'probe', 'question', 'task']);
  return Object.entries(value).every(([key, text]) => allowedKeys.has(key) && typeof text === 'string');
}

function isScoreBreakdown(value: unknown): boolean {
  return isRecord(value)
    && isFiniteNumber(value.hiding)
    && isFiniteNumber(value.identification)
    && isFiniteNumber(value.completion)
    && isFiniteNumber(value.naturalness)
    && isFiniteNumber(value.total)
    && isStringArray(value.reasons);
}

function isProfileReadyResult(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.aiRecognition)) return false;
  return isNumberArray(value.decisionTimesMs)
    && isFiniteNumber(value.tagRevisionCount)
    && isFiniteNumber(value.aiRecognition.correct)
    && isFiniteNumber(value.aiRecognition.total);
}

function isRecoverableState(value: unknown): value is GameSnapshotV1['state'] {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.runtime !== undefined) return false;
  if (typeof value.phase !== 'string' || !PHASES.includes(value.phase as Phase)) return false;
  if (!Array.isArray(value.seats) || value.seats.length !== 6 || !value.seats.every(isSeat)) return false;
  if (!Array.isArray(value.messages) || !value.messages.every(isMessage)) return false;
  if (!isStringArray(value.tags) || !isStringRecord(value.votes)) return false;
  if (!isFiniteNumber(value.score) || !isFiniteNumber(value.randomSeed)) return false;
  if (!isTiming(value.timing) || !isConsent(value.consent)) return false;
  if (value.result !== undefined && !isGameResult(value.result)) return false;
  if (!isFiniteNumber(value.startedAt) || typeof value.humanSeatId !== 'string') return false;
  if (!isConfig(value.config)) return false;
  if (!Array.isArray(value.actions) || !value.actions.every(isMachineEvent)) return false;
  if (value.offeredProbeIds !== undefined && !isStringArray(value.offeredProbeIds)) return false;
  if (!isOptionalString(value, 'selectedProbeId')
    || !isOptionalString(value, 'selectedTargetSeatId')
    || !isOptionalString(value, 'questionerSeatId')
    || !isOptionalString(value, 'selectedTag')
    || !isOptionalString(value, 'selectedTaskId')
    || !isOptionalString(value, 'bestDisguisedAiId')) return false;
  if (!isSubmissions(value.submissions) || !isNumberRecord(value.suspicion)) return false;
  if (!isNumberArray(value.decisionTimesMs) || !isFiniteNumber(value.tagRevisionCount)) return false;
  if (value.scoreBreakdown !== undefined && !isScoreBreakdown(value.scoreBreakdown)) return false;
  if (value.profileReadyResult !== undefined && !isProfileReadyResult(value.profileReadyResult)) return false;

  const seatIds = value.seats.map((seat) => seat.id);
  const humanSeats = value.seats.filter((seat) => seat.isHuman);
  return new Set(seatIds).size === 6
    && humanSeats.length === 1
    && humanSeats[0].id === value.humanSeatId
    && value.messages.every((message) => seatIds.includes(message.seatId));
}

export function restoreSnapshot(snapshot: GameSnapshotV1): GameMachineState {
  const candidate: unknown = snapshot;
  if (!isRecord(candidate)
    || candidate.schemaVersion !== 1
    || !isRecord(candidate.state)
    || candidate.state.schemaVersion !== 1) {
    throw new Error('Unsupported game snapshot schema version');
  }
  if (!isRecoverableState(candidate.state)) {
    throw new Error('Invalid game snapshot');
  }
  const restored = structuredClone(candidate.state) as GameMachineState;
  return {
    ...restored,
    offeredProbeIds: Array.isArray(restored.offeredProbeIds) ? [...restored.offeredProbeIds] : [],
  };
}
