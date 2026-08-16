import { restoreSnapshot, toSnapshot, type GameSnapshotV1 } from '../game/gameMachine';
import { redactPersonalData } from './privacy';

const SESSION_STORAGE_KEY = 'whos-real:player-session:v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoreResult {
  ok: boolean;
  mode: 'persistent' | 'memory';
  error?: string;
}

export interface LoadSessionResult extends StoreResult {
  session?: GameSnapshotV1;
}

export interface PlayerDataStore {
  saveSession(session: GameSnapshotV1, consent: boolean): StoreResult;
  loadSession(): LoadSessionResult;
  deleteSession(): StoreResult;
  clearAll(): StoreResult;
}

export interface PlayerDataStoreOptions {
  persistent?: boolean;
}

const STORAGE_UNAVAILABLE = 'Persistent storage unavailable; using memory instead.';
const STORED_SESSION_INVALID = 'Stored session is invalid; using memory instead.';

function cloneSession(session: GameSnapshotV1): GameSnapshotV1 {
  return structuredClone(session);
}

function parseGameSnapshotV1(value: unknown): GameSnapshotV1 | undefined {
  try {
    return toSnapshot(restoreSnapshot(value as GameSnapshotV1));
  } catch {
    return undefined;
  }
}

export function createPlayerDataStore(
  storage: StorageLike,
  { persistent: persistentCapable = true }: PlayerDataStoreOptions = {},
): PlayerDataStore {
  const memory = new Map<string, GameSnapshotV1>();
  let persistenceAllowed = persistentCapable;

  function memoryResult(error?: string): StoreResult {
    return { ok: true, mode: 'memory', ...(error ? { error } : {}) };
  }

  function removeStoredSession(): StoreResult {
    memory.delete(SESSION_STORAGE_KEY);
    if (!persistentCapable) return memoryResult();

    try {
      storage.removeItem(SESSION_STORAGE_KEY);
      return { ok: true, mode: 'persistent' };
    } catch {
      persistenceAllowed = false;
      return memoryResult(STORAGE_UNAVAILABLE);
    }
  }

  return {
    saveSession(session, consent) {
      const snapshot = cloneSession(session);
      memory.set(SESSION_STORAGE_KEY, snapshot);
      persistenceAllowed = persistentCapable && consent;

      if (!persistenceAllowed) return memoryResult();

      try {
        storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(snapshot));
        return { ok: true, mode: 'persistent' };
      } catch {
        persistenceAllowed = false;
        return memoryResult(STORAGE_UNAVAILABLE);
      }
    },

    loadSession() {
      const inMemory = memory.get(SESSION_STORAGE_KEY);
      if (!persistenceAllowed) {
        return {
          ok: true,
          mode: 'memory',
          session: inMemory ? cloneSession(inMemory) : undefined,
        };
      }

      try {
        const serialized = storage.getItem(SESSION_STORAGE_KEY);
        if (serialized === null) {
          memory.delete(SESSION_STORAGE_KEY);
          return { ok: true, mode: 'persistent', session: undefined };
        }
        const parsed: unknown = JSON.parse(serialized);
        const parsedSession = parseGameSnapshotV1(parsed);
        if (!parsedSession) {
          return {
            ok: true,
            mode: 'memory',
            session: inMemory ? cloneSession(inMemory) : undefined,
            error: STORED_SESSION_INVALID,
          };
        }
        const session = cloneSession(parsedSession);
        memory.set(SESSION_STORAGE_KEY, session);
        return { ok: true, mode: 'persistent', session: cloneSession(session) };
      } catch {
        persistenceAllowed = false;
        return {
          ...memoryResult(STORAGE_UNAVAILABLE),
          session: inMemory ? cloneSession(inMemory) : undefined,
        };
      }
    },

    deleteSession: removeStoredSession,
    clearAll: removeStoredSession,
  };
}

interface ExportedPersonaV1 {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

interface ExportedSeatV1 {
  id: string;
  name: string;
  persona?: ExportedPersonaV1;
  isHuman: boolean;
  isReady: boolean;
}

interface ExportedMessageV1 {
  id: string;
  seatId: string;
  text: string;
  createdAt: number;
}

interface ExportedGameStateV1 {
  schemaVersion: 1;
  phase: GameSnapshotV1['state']['phase'];
  seats: ExportedSeatV1[];
  messages: ExportedMessageV1[];
  tags: string[];
  votes: Record<string, string>;
  score: number;
  randomSeed: number;
  timing: { phaseStartedAt: number; phaseEndsAt?: number; elapsedMs: number };
  consent: { audioEnabled: boolean; dataCollectionAllowed: boolean };
  result?: { revealedSeatId: string; winnerSeatId?: string; finalScore: number };
  startedAt: number;
  humanSeatId: string;
  config: { nickname: string; avatarId: string; consent: boolean; seed: number };
  actions: Array<{ type: GameSnapshotV1['state']['actions'][number]['type']; atMs: number }>;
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
  scoreBreakdown?: {
    hiding: number;
    identification: number;
    completion: number;
    naturalness: number;
    total: number;
    reasons: string[];
  };
  profileReadyResult?: {
    decisionTimesMs: number[];
    tagRevisionCount: number;
    aiRecognition: { correct: number; total: number };
  };
}

interface ExportedGameSnapshotV1 {
  schemaVersion: 1;
  state: ExportedGameStateV1;
}

function serializePersona(persona: NonNullable<GameSnapshotV1['state']['seats'][number]['persona']>): ExportedPersonaV1 {
  return {
    id: persona.id,
    name: redactPersonalData(persona.name),
    description: redactPersonalData(persona.description),
    tags: persona.tags.map(redactPersonalData),
  };
}

function serializeSeat(seat: GameSnapshotV1['state']['seats'][number]): ExportedSeatV1 {
  return {
    id: seat.id,
    name: redactPersonalData(seat.name),
    ...(seat.persona ? { persona: serializePersona(seat.persona) } : {}),
    isHuman: seat.isHuman,
    isReady: seat.isReady,
  };
}

function serializeMessage(message: GameSnapshotV1['state']['messages'][number]): ExportedMessageV1 {
  return {
    id: message.id,
    seatId: message.seatId,
    text: redactPersonalData(message.text),
    createdAt: message.createdAt,
  };
}

function serializeSubmissions(
  submissions: GameSnapshotV1['state']['submissions'],
): ExportedGameStateV1['submissions'] {
  return {
    ...(submissions.intro === undefined ? {} : { intro: redactPersonalData(submissions.intro) }),
    ...(submissions.probe === undefined ? {} : { probe: redactPersonalData(submissions.probe) }),
    ...(submissions.question === undefined ? {} : { question: redactPersonalData(submissions.question) }),
    ...(submissions.task === undefined ? {} : { task: redactPersonalData(submissions.task) }),
  };
}

function serializeScoreBreakdown(
  scoreBreakdown: NonNullable<GameSnapshotV1['state']['scoreBreakdown']>,
): NonNullable<ExportedGameStateV1['scoreBreakdown']> {
  return {
    hiding: scoreBreakdown.hiding,
    identification: scoreBreakdown.identification,
    completion: scoreBreakdown.completion,
    naturalness: scoreBreakdown.naturalness,
    total: scoreBreakdown.total,
    reasons: scoreBreakdown.reasons.map(redactPersonalData),
  };
}

function serializeProfileReadyResult(
  profile: NonNullable<GameSnapshotV1['state']['profileReadyResult']>,
): NonNullable<ExportedGameStateV1['profileReadyResult']> {
  return {
    decisionTimesMs: [...profile.decisionTimesMs],
    tagRevisionCount: profile.tagRevisionCount,
    aiRecognition: {
      correct: profile.aiRecognition.correct,
      total: profile.aiRecognition.total,
    },
  };
}

function documentedSessionFields(session: GameSnapshotV1): ExportedGameSnapshotV1 {
  const state = session.state;
  return {
    schemaVersion: 1,
    state: {
      schemaVersion: 1,
      phase: state.phase,
      seats: state.seats.map(serializeSeat),
      messages: state.messages.map(serializeMessage),
      tags: state.tags.map(redactPersonalData),
      votes: Object.fromEntries(Object.entries(state.votes).map(([seatId, targetId]) => [seatId, targetId])),
      score: state.score,
      randomSeed: state.randomSeed,
      timing: {
        phaseStartedAt: state.timing.phaseStartedAt,
        ...(state.timing.phaseEndsAt === undefined ? {} : { phaseEndsAt: state.timing.phaseEndsAt }),
        elapsedMs: state.timing.elapsedMs,
      },
      consent: {
        audioEnabled: state.consent.audioEnabled,
        dataCollectionAllowed: state.consent.dataCollectionAllowed,
      },
      ...(state.result ? {
        result: {
          revealedSeatId: state.result.revealedSeatId,
          ...(state.result.winnerSeatId === undefined ? {} : { winnerSeatId: state.result.winnerSeatId }),
          finalScore: state.result.finalScore,
        },
      } : {}),
      startedAt: state.startedAt,
      humanSeatId: state.humanSeatId,
      config: {
        nickname: redactPersonalData(state.config.nickname),
        avatarId: state.config.avatarId,
        consent: state.config.consent,
        seed: state.config.seed,
      },
      actions: state.actions.map((action) => ({ type: action.type, atMs: action.atMs })),
      offeredProbeIds: [...state.offeredProbeIds],
      ...(state.selectedProbeId === undefined ? {} : { selectedProbeId: state.selectedProbeId }),
      ...(state.selectedTargetSeatId === undefined ? {} : { selectedTargetSeatId: state.selectedTargetSeatId }),
      ...(state.questionerSeatId === undefined ? {} : { questionerSeatId: state.questionerSeatId }),
      ...(state.selectedTag === undefined ? {} : { selectedTag: redactPersonalData(state.selectedTag) }),
      ...(state.selectedTaskId === undefined ? {} : { selectedTaskId: state.selectedTaskId }),
      submissions: serializeSubmissions(state.submissions),
      suspicion: Object.fromEntries(Object.entries(state.suspicion).map(([seatId, score]) => [seatId, score])),
      decisionTimesMs: [...state.decisionTimesMs],
      tagRevisionCount: state.tagRevisionCount,
      ...(state.bestDisguisedAiId === undefined ? {} : { bestDisguisedAiId: state.bestDisguisedAiId }),
      ...(state.scoreBreakdown === undefined ? {} : {
        scoreBreakdown: serializeScoreBreakdown(state.scoreBreakdown),
      }),
      ...(state.profileReadyResult === undefined ? {} : {
        profileReadyResult: serializeProfileReadyResult(state.profileReadyResult),
      }),
    },
  };
}

export function exportSession(session: GameSnapshotV1): string {
  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    fieldDictionary: {
      schemaVersion: 'Export format version.',
      exportedAt: 'UTC time when this local export was created.',
      session: 'Recoverable versioned game session with personal data redacted.',
    },
    session: documentedSessionFields(session),
  };

  return JSON.stringify(payload, null, 2);
}
