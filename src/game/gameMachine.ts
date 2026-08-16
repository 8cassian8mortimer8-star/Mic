import { personas, probes, quickReplies, tasks } from './content';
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

export type AiTurnPurpose = 'intro' | 'probe' | 'question' | 'task' | 'vote';

interface AiTurnBase {
  id: string;
  seatId: string;
  personaId: string;
  phase: Extract<Phase, 'intro' | 'question1' | 'question2' | 'task' | 'vote'>;
  purpose: AiTurnPurpose;
  requestedAt: number;
  contextMessageCount: number;
  candidateSeatIds?: string[];
}

export interface PendingAiTurn extends AiTurnBase {
  status: 'pending';
}

export interface ResolvedAiTurn extends AiTurnBase {
  status: 'resolved';
  output: PersonaOutput;
  resolvedAt: number;
  degraded: boolean;
}

export type AiTurn = PendingAiTurn | ResolvedAiTurn;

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
  answerPerformance: Record<string, number>;
  aiTurns: AiTurn[];
  decisionTimesMs: number[];
  tagRevisionCount: number;
  bestDisguisedAiId?: string;
  scoreBreakdown?: ScoreBreakdown;
  profileReadyResult?: ProfileReadyResult;
  runtime?: { timerHandle: number };
}

export interface GameSnapshotV1 {
  schemaVersion: 1;
  state: Omit<GameMachineState, 'runtime' | 'answerPerformance' | 'aiTurns'>
    & Partial<Pick<GameMachineState, 'answerPerformance' | 'aiTurns'>>;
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
  | ({ type: 'RESOLVE_AI_RESPONSE'; requestId: string; output: PersonaOutput } & TimedAction)
  | ({ type: 'RESOLVE_AI_FAILURE'; requestId: string; output: PersonaOutput } & TimedAction)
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

const RECOVERABLE_PERSONA_IDS = new Set(personas.map((persona) => persona.id));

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
    answerPerformance: Object.fromEntries(seats.filter((seat) => !seat.isHuman).map((seat) => [seat.id, 0])),
    aiTurns: [],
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

function queueAiTurns(
  state: GameMachineState,
  seats: readonly Seat[],
  phase: AiTurnBase['phase'],
  purpose: AiTurnPurpose,
  at: number,
): GameMachineState {
  const contextMessageCount = state.messages.length;
  const candidateSeatIds = purpose === 'vote'
    ? state.seats.map((seat) => seat.id)
    : undefined;
  const queued = seats.map((seat, index): PendingAiTurn => ({
    id: `${phase}:${purpose}:${seat.id}:${state.actions.length}:${state.aiTurns.length + index}`,
    seatId: seat.id,
    personaId: seat.persona!.id,
    phase,
    purpose,
    requestedAt: at,
    contextMessageCount,
    ...(candidateSeatIds ? { candidateSeatIds: candidateSeatIds.filter((id) => id !== seat.id) } : {}),
    status: 'pending',
  }));
  return { ...state, aiTurns: [...state.aiTurns, ...queued] };
}

function pendingTurnsForPhase(state: GameMachineState): PendingAiTurn[] {
  return state.aiTurns.filter((turn): turn is PendingAiTurn => (
    turn.status === 'pending' && turn.phase === state.phase
  ));
}

function resolveAiTurn(
  state: GameMachineState,
  requestId: string,
  output: PersonaOutput,
  degraded: boolean,
  at: number,
): GameMachineState {
  const turn = state.aiTurns.find((candidate): candidate is PendingAiTurn => (
    candidate.id === requestId && candidate.status === 'pending'
  ));
  if (!turn) throw new Error(`Unknown or already resolved AI request: ${requestId}`);
  const resolvedOutput = turn.purpose === 'vote' && !turn.candidateSeatIds?.includes(output.voteFor ?? '')
    ? { ...output, voteFor: turn.candidateSeatIds?.[0] }
    : output;
  let next = addMessage(state, turn.seatId, resolvedOutput.text, at);
  const aiTurns = next.aiTurns.map((candidate): AiTurn => candidate.id === requestId
    ? { ...turn, status: 'resolved', output: resolvedOutput, resolvedAt: at, degraded }
    : candidate);
  next = { ...next, aiTurns };

  if (turn.purpose === 'probe') {
    next = { ...next, submissions: { ...next.submissions, probe: resolvedOutput.text } };
  }
  if (turn.purpose === 'vote' && resolvedOutput.voteFor) {
    next = { ...next, votes: { ...next.votes, [turn.seatId]: resolvedOutput.voteFor } };
  }
  if (turn.purpose === 'probe' || turn.purpose === 'task') {
    const suspicionDelta = scoreSuspicion({ responseMs: resolvedOutput.delayMs, text: resolvedOutput.text });
    next = {
      ...next,
      suspicion: {
        ...next.suspicion,
        [turn.seatId]: (next.suspicion[turn.seatId] ?? 0) + suspicionDelta,
      },
      answerPerformance: {
        ...next.answerPerformance,
        [turn.seatId]: (next.answerPerformance[turn.seatId] ?? 0) + Math.max(-3, Math.min(3, 1 - suspicionDelta)),
      },
    };
  }
  if (Number.isFinite(resolvedOutput.suspicionDelta)) {
    next = {
      ...next,
      suspicion: {
        ...next.suspicion,
        [turn.seatId]: (next.suspicion[turn.seatId] ?? 0) + resolvedOutput.suspicionDelta!,
      },
    };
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
  if (pendingTurnsForPhase(state).length > 0) return false;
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
  return queueAiTurns(state, [target], 'question1', 'probe', at);
}

function settleVote(state: GameMachineState): GameMachineState {
  const humanGuess = state.votes[state.humanSeatId];
  const bestDisguisedAiId = rankBestDisguisedAi({
    candidates: state.seats
      .filter((seat) => !seat.isHuman)
      .map((seat) => ({
        id: seat.id,
        suspicion: state.suspicion[seat.id] ?? 0,
        baseDisguiseStrength: seat.persona?.baseDisguiseStrength ?? 0,
        answerPerformance: state.answerPerformance[seat.id] ?? 0,
        playerTag: seat.id === state.selectedTargetSeatId ? state.selectedTag : undefined,
      })),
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
    next = queueAiTurns(next, [questioner], 'question2', 'question', at);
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
      return queueAiTurns(submitHuman(state, 'intro', selectDeterministic(
        quickReplies.intro.map((text, index) => ({ id: String(index), text })), state, 'timeout-intro',
      ).text, at), state.seats.filter((seat) => !seat.isHuman), 'intro', 'intro', at);
    case 'question1': {
      let next = state;
      if (next.offeredProbeIds.length === 0) {
        next = { ...next, offeredProbeIds: sampleDeterministic(probes, 3, next, 'timeout-probes').map((probe) => probe.id) };
      }
      if (!next.selectedProbeId) next = { ...next, selectedProbeId: next.offeredProbeIds[0] };
      if (!next.selectedTargetSeatId) next = { ...next, selectedTargetSeatId: next.seats.find((seat) => !seat.isHuman)!.id };
      if (next.submissions.probe === undefined && pendingTurnsForPhase(next).length === 0) {
        next = answerSelectedProbe(next, at);
      }
      return { ...next, selectedTag: next.selectedTag ?? 'neutral', tags: next.tags.includes('neutral') ? next.tags : [...next.tags, 'neutral'] };
    }
    case 'question2':
      return submitHuman(state, 'question', selectDeterministic(
        quickReplies.question.map((text, index) => ({ id: String(index), text })), state, 'timeout-question',
      ).text, at);
    case 'task':
      return queueAiTurns(submitHuman(state, 'task', selectDeterministic(
        quickReplies.task.map((text, index) => ({ id: String(index), text })), state, 'timeout-task',
      ).text, at), state.seats.filter((seat) => !seat.isHuman), 'task', 'task', at);
    case 'vote': {
      const neutralTarget = state.seats.find((seat) => !seat.isHuman)!.id;
      const withHumanVote = { ...state, votes: { ...state.votes, [state.humanSeatId]: neutralTarget } };
      return queueAiTurns(withHumanVote, state.seats.filter((seat) => !seat.isHuman), 'vote', 'vote', at);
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
      next = queueAiTurns(
        submitHuman(state, 'intro', action.text, at),
        state.seats.filter((seat) => !seat.isHuman),
        'intro',
        'intro',
        at,
      );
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
      next = queueAiTurns(
        submitHuman(state, 'task', action.text, at),
        state.seats.filter((seat) => !seat.isHuman),
        'task',
        'task',
        at,
      );
      break;
    case 'CAST_VOTE': {
      assertPhase(state, 'vote', action.type);
      const seatId = resolveSeatId(state, action.seatId);
      if (seatId === state.humanSeatId) throw new Error('The human player cannot vote for themselves');
      next = { ...state, votes: { ...state.votes, [state.humanSeatId]: seatId } };
      next = queueAiTurns(next, state.seats.filter((seat) => !seat.isHuman), 'vote', 'vote', at);
      break;
    }
    case 'RESOLVE_AI_RESPONSE':
      next = resolveAiTurn(state, action.requestId, action.output, false, at);
      break;
    case 'RESOLVE_AI_FAILURE': {
      next = resolveAiTurn(state, action.requestId, action.output, true, at);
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
  if (!isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.name !== 'string'
    || typeof value.description !== 'string'
    || !isStringArray(value.tags)) return false;
  if (value.baseDisguiseStrength !== undefined && !isFiniteNumber(value.baseDisguiseStrength)) return false;
  if (value.voteBias !== undefined) {
    if (!isRecord(value.voteBias)
      || !isFiniteNumber(value.voteBias.suspicionWeight)
      || !isFiniteNumber(value.voteBias.humanBias)
      || !isNumberRecord(value.voteBias.tagWeights)) return false;
  }
  return true;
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

function isPersonaOutput(value: unknown): boolean {
  return isRecord(value)
    && typeof value.text === 'string'
    && value.text.trim().length > 0
    && Array.from(value.text).length <= 500
    && isFiniteNumber(value.delayMs)
    && value.delayMs >= 800
    && value.delayMs <= 2_200
    && (value.suspicionDelta === undefined
      || (isFiniteNumber(value.suspicionDelta) && value.suspicionDelta >= -5 && value.suspicionDelta <= 5))
    && (value.voteFor === undefined || typeof value.voteFor === 'string');
}

function isAiTurn(value: unknown): boolean {
  if (!isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.seatId !== 'string'
    || typeof value.personaId !== 'string'
    || !['intro', 'question1', 'question2', 'task', 'vote'].includes(String(value.phase))
    || !['intro', 'probe', 'question', 'task', 'vote'].includes(String(value.purpose))
    || !isFiniteNumber(value.requestedAt)
    || !isFiniteNumber(value.contextMessageCount)
    || !Number.isInteger(value.contextMessageCount)
    || value.contextMessageCount < 0
    || (value.candidateSeatIds !== undefined && !isStringArray(value.candidateSeatIds))) return false;
  if (value.status === 'pending') return true;
  return value.status === 'resolved'
    && isPersonaOutput(value.output)
    && isFiniteNumber(value.resolvedAt)
    && typeof value.degraded === 'boolean';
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
  if (value.answerPerformance !== undefined && !isNumberRecord(value.answerPerformance)) return false;
  if (value.aiTurns !== undefined && (!Array.isArray(value.aiTurns) || !value.aiTurns.every(isAiTurn))) return false;
  if (!isNumberArray(value.decisionTimesMs) || !isFiniteNumber(value.tagRevisionCount)) return false;
  if (value.scoreBreakdown !== undefined && !isScoreBreakdown(value.scoreBreakdown)) return false;
  if (value.profileReadyResult !== undefined && !isProfileReadyResult(value.profileReadyResult)) return false;

  const recoverableSeats = value.seats as Seat[];
  const recoverableMessages = value.messages as Message[];
  const seatIds = recoverableSeats.map((seat) => seat.id);
  const humanSeats = recoverableSeats.filter((seat) => seat.isHuman);
  const aiSeatsById = new Map(recoverableSeats.filter((seat) => !seat.isHuman).map((seat) => [seat.id, seat]));
  const aiTurns = (value.aiTurns ?? []) as AiTurn[];
  const expectedPurpose: Record<AiTurnBase['phase'], AiTurnPurpose> = {
    intro: 'intro',
    question1: 'probe',
    question2: 'question',
    task: 'task',
    vote: 'vote',
  };
  const aiTurnsAreConsistent = new Set(aiTurns.map((turn) => turn.id)).size === aiTurns.length
    && aiTurns.every((turn) => {
      const seat = aiSeatsById.get(turn.seatId);
      if (!seat?.persona
        || seat.persona.id !== turn.personaId
        || expectedPurpose[turn.phase] !== turn.purpose
        || turn.contextMessageCount > recoverableMessages.length) return false;
      if (turn.purpose !== 'vote') return turn.candidateSeatIds === undefined;
      const candidates = turn.candidateSeatIds ?? [];
      if (candidates.length !== recoverableSeats.length - 1
        || new Set(candidates).size !== candidates.length
        || candidates.includes(turn.seatId)
        || !candidates.every((seatId) => seatIds.includes(seatId))) return false;
      return turn.status !== 'resolved' || candidates.includes(turn.output.voteFor ?? '');
    });
  return new Set(seatIds).size === 6
    && humanSeats.length === 1
    && humanSeats[0].id === value.humanSeatId
    && recoverableMessages.every((message) => seatIds.includes(message.seatId))
    && aiTurnsAreConsistent;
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
  const canonicalPersonas = new Map(personas.map((persona) => [persona.id, persona]));
  return {
    ...restored,
    seats: asSeats(restored.seats.map((seat) => seat.isHuman
      ? seat
      : { ...seat, persona: structuredClone(canonicalPersonas.get(seat.persona!.id)!) })),
    offeredProbeIds: Array.isArray(restored.offeredProbeIds) ? [...restored.offeredProbeIds] : [],
    answerPerformance: isNumberRecord(restored.answerPerformance) ? { ...restored.answerPerformance } : {},
    aiTurns: Array.isArray(restored.aiTurns) ? [...restored.aiTurns] : [],
  };
}
