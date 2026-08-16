import { restoreSnapshot, toSnapshot, type GameSnapshotV1 } from '../game/gameMachine';
import { redactPersonalData } from './privacy';

export const SESSION_STORAGE_KEY = 'whos-real:player-session:v1';
export const CONSENT_POLICY_VERSION = '2026-08-16';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoreResult {
  ok: boolean;
  mode: 'persistent' | 'memory';
  error?: string;
  errorCode?: 'unsupported-version' | 'invalid-data' | 'storage-unavailable';
  sessionId?: string;
}

export interface LoadSessionResult extends StoreResult {
  session?: GameSnapshotV1;
  playerSession?: PlayerSessionV1;
}

export interface PlayerSessionV1 {
  schemaVersion: 1;
  sessionId: string;
  gameKey: string;
  consent: {
    policyVersion: typeof CONSENT_POLICY_VERSION;
    grantedAt: number;
    withdrawnAt?: number;
  };
  savedAt: number;
  snapshot: GameSnapshotV1;
}

export interface PlayerSessionCollectionV1 {
  schemaVersion: 1;
  sessions: PlayerSessionV1[];
}

export interface PlayerDataStore {
  saveSession(session: GameSnapshotV1, consent: boolean): StoreResult;
  loadSession(): LoadSessionResult;
  listSessions(): PlayerSessionV1[];
  withdrawConsent(sessionId: string): StoreResult;
  deleteSession(sessionId?: string): StoreResult;
  clearAll(): StoreResult;
}

export interface PlayerDataStoreOptions {
  persistent?: boolean;
}

const STORAGE_UNAVAILABLE = 'Persistent storage unavailable; using memory instead.';
const STORED_SESSION_INVALID = 'Stored session is invalid.';
const STORED_SESSION_UNSUPPORTED = 'Stored session uses an unsupported schema version.';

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

function createSessionId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const randomHex = () => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0');
  return `${randomHex()}${randomHex()}-${randomHex()}-${randomHex()}-${randomHex()}-${randomHex()}${randomHex()}${randomHex()}`;
}

function gameKey(snapshot: GameSnapshotV1): string {
  return [snapshot.state.startedAt, snapshot.state.randomSeed, snapshot.state.humanSeatId].join(':');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type ParseArchiveResult =
  | { ok: true; archive?: PlayerSessionCollectionV1 }
  | { ok: false; errorCode: 'unsupported-version' | 'invalid-data'; error: string };

function parseConsent(value: unknown): PlayerSessionV1['consent'] | undefined {
  if (!isRecord(value)
    || value.policyVersion !== CONSENT_POLICY_VERSION
    || typeof value.grantedAt !== 'number'
    || !Number.isFinite(value.grantedAt)
    || (value.withdrawnAt !== undefined
      && (typeof value.withdrawnAt !== 'number' || !Number.isFinite(value.withdrawnAt)))) return undefined;
  return {
    policyVersion: CONSENT_POLICY_VERSION,
    grantedAt: value.grantedAt,
    ...(typeof value.withdrawnAt === 'number' ? { withdrawnAt: value.withdrawnAt } : {}),
  };
}

function normalizePlayerSession(value: unknown): PlayerSessionV1 | undefined {
  if (!isRecord(value)
    || value.schemaVersion !== 1
    || typeof value.sessionId !== 'string'
    || typeof value.gameKey !== 'string'
    || typeof value.savedAt !== 'number'
    || !Number.isFinite(value.savedAt)) return undefined;
  const consent = parseConsent(value.consent);
  const snapshot = parseGameSnapshotV1(value.snapshot);
  if (!consent || !snapshot || gameKey(snapshot) !== value.gameKey) return undefined;
  return {
    schemaVersion: 1,
    sessionId: value.sessionId,
    gameKey: value.gameKey,
    consent,
    savedAt: value.savedAt,
    snapshot,
  };
}

function clonePlayerSession(session: PlayerSessionV1): PlayerSessionV1 {
  return structuredClone(session);
}

export function createPlayerDataStore(
  storage: StorageLike,
  { persistent: persistentCapable = true }: PlayerDataStoreOptions = {},
): PlayerDataStore {
  const memorySnapshots = new Map<string, GameSnapshotV1>();
  const memorySessions = new Map<string, PlayerSessionV1>();
  const legacyIds = new Map<string, string>();
  let persistenceAllowed = persistentCapable;

  function memoryResult(error?: string, sessionId?: string): StoreResult {
    return {
      ok: true,
      mode: 'memory',
      ...(error ? { error, errorCode: 'storage-unavailable' as const } : {}),
      ...(sessionId ? { sessionId } : {}),
    };
  }

  function invalidResult(errorCode: 'unsupported-version' | 'invalid-data', error: string): StoreResult {
    return { ok: false, mode: 'persistent', errorCode, error };
  }

  function legacyEnvelope(snapshot: GameSnapshotV1): PlayerSessionV1 {
    const key = gameKey(snapshot);
    const sessionId = legacyIds.get(key) ?? createSessionId();
    legacyIds.set(key, sessionId);
    return {
      schemaVersion: 1,
      sessionId,
      gameKey: key,
      consent: {
        policyVersion: CONSENT_POLICY_VERSION,
        grantedAt: snapshot.state.startedAt,
      },
      savedAt: snapshot.state.startedAt + snapshot.state.timing.elapsedMs,
      snapshot: cloneSession(snapshot),
    };
  }

  function parseArchive(serialized: string): ParseArchiveResult {
    let value: unknown;
    try {
      value = JSON.parse(serialized);
    } catch {
      return { ok: false, errorCode: 'invalid-data', error: STORED_SESSION_INVALID };
    }
    if (!isRecord(value)) {
      return { ok: false, errorCode: 'invalid-data', error: STORED_SESSION_INVALID };
    }
    if (value.schemaVersion !== 1) {
      return { ok: false, errorCode: 'unsupported-version', error: STORED_SESSION_UNSUPPORTED };
    }
    if (Array.isArray(value.sessions)) {
      const sessions = value.sessions.map(normalizePlayerSession);
      if (sessions.some((session) => session === undefined)) {
        return { ok: false, errorCode: 'invalid-data', error: STORED_SESSION_INVALID };
      }
      return { ok: true, archive: { schemaVersion: 1, sessions: sessions as PlayerSessionV1[] } };
    }
    const legacySnapshot = parseGameSnapshotV1(value);
    if (!legacySnapshot) {
      return { ok: false, errorCode: 'invalid-data', error: STORED_SESSION_INVALID };
    }
    return { ok: true, archive: { schemaVersion: 1, sessions: [legacyEnvelope(legacySnapshot)] } };
  }

  function readArchive(): ParseArchiveResult & { unavailable?: boolean } {
    if (!persistentCapable || !persistenceAllowed) return { ok: true };
    try {
      const serialized = storage.getItem(SESSION_STORAGE_KEY);
      if (serialized === null) return { ok: true };
      return parseArchive(serialized);
    } catch {
      persistenceAllowed = false;
      return { ok: true, unavailable: true };
    }
  }

  function cacheArchive(archive?: PlayerSessionCollectionV1): void {
    memorySessions.clear();
    if (!archive) {
      memorySnapshots.clear();
      return;
    }
    for (const session of archive.sessions) {
      memorySessions.set(session.sessionId, clonePlayerSession(session));
      memorySnapshots.set(session.gameKey, cloneSession(session.snapshot));
    }
  }

  function writeArchive(archive: PlayerSessionCollectionV1, sessionId?: string): StoreResult {
    cacheArchive(archive);
    if (!persistentCapable || !persistenceAllowed) return memoryResult(undefined, sessionId);
    try {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(archive));
      return { ok: true, mode: 'persistent', ...(sessionId ? { sessionId } : {}) };
    } catch {
      persistenceAllowed = false;
      return memoryResult(STORAGE_UNAVAILABLE, sessionId);
    }
  }

  function latestMemorySnapshot(): GameSnapshotV1 | undefined {
    const session = [...memorySessions.values()]
      .filter(({ consent }) => consent.withdrawnAt === undefined)
      .sort((left, right) => right.savedAt - left.savedAt)
      .find(({ snapshot }) => snapshot.state.phase !== 'settlement');
    if (session) return cloneSession(session.snapshot);
    return [...memorySnapshots.values()].at(-1);
  }

  function removeStoredSession(sessionId?: string): StoreResult {
    const targetId = sessionId ?? [...memorySessions.values()].sort((a, b) => b.savedAt - a.savedAt)[0]?.sessionId;
    if (targetId) {
      const target = memorySessions.get(targetId);
      memorySessions.delete(targetId);
      if (target) memorySnapshots.delete(target.gameKey);
    } else {
      memorySnapshots.clear();
    }
    if (!persistentCapable || !persistenceAllowed) return memoryResult();

    try {
      const parsed = readArchive();
      if (!parsed.ok) return invalidResult(parsed.errorCode, parsed.error);
      const sessions = parsed.archive?.sessions ?? [];
      const nextSessions = targetId ? sessions.filter((session) => session.sessionId !== targetId) : [];
      if (nextSessions.length === 0) storage.removeItem(SESSION_STORAGE_KEY);
      else storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, sessions: nextSessions }));
      cacheArchive(nextSessions.length ? { schemaVersion: 1, sessions: nextSessions } : undefined);
      return { ok: true, mode: 'persistent', ...(targetId ? { sessionId: targetId } : {}) };
    } catch {
      persistenceAllowed = false;
      return memoryResult(STORAGE_UNAVAILABLE);
    }
  }

  return {
    saveSession(session, consent) {
      const snapshot = cloneSession(session);
      const key = gameKey(snapshot);
      memorySnapshots.set(key, snapshot);
      if (!consent) {
        persistenceAllowed = false;
        return memoryResult();
      }

      const parsed = readArchive();
      if (!parsed.ok) return { ...invalidResult(parsed.errorCode, parsed.error), mode: 'memory' };
      const archive = parsed.archive ?? { schemaVersion: 1 as const, sessions: [] };
      const existing = archive.sessions.find((candidate) => candidate.gameKey === key)
        ?? [...memorySessions.values()].find((candidate) => candidate.gameKey === key);
      if (existing?.consent.withdrawnAt !== undefined) {
        return memoryResult('Consent was withdrawn; persistent session was not updated.', existing.sessionId);
      }
      const now = Date.now();
      const playerSession: PlayerSessionV1 = {
        schemaVersion: 1,
        sessionId: existing?.sessionId ?? createSessionId(),
        gameKey: key,
        consent: existing?.consent ?? {
          policyVersion: CONSENT_POLICY_VERSION,
          grantedAt: now,
        },
        savedAt: now,
        snapshot,
      };
      const sessions = archive.sessions.filter((candidate) => candidate.gameKey !== key);
      sessions.push(playerSession);
      return writeArchive({ schemaVersion: 1, sessions }, playerSession.sessionId);
    },

    loadSession() {
      const parsed = readArchive();
      if (!parsed.ok) {
        return { ...invalidResult(parsed.errorCode, parsed.error), session: undefined };
      }
      if (parsed.unavailable || !persistentCapable || !persistenceAllowed) {
        const session = latestMemorySnapshot();
        return {
          ok: true,
          mode: 'memory',
          session: session ? cloneSession(session) : undefined,
          ...(parsed.unavailable ? { error: STORAGE_UNAVAILABLE, errorCode: 'storage-unavailable' as const } : {}),
        };
      }
      cacheArchive(parsed.archive);
      const playerSession = [...(parsed.archive?.sessions ?? [])]
        .filter(({ consent: storedConsent }) => storedConsent.withdrawnAt === undefined)
        .filter(({ snapshot }) => snapshot.state.phase !== 'settlement')
        .sort((left, right) => right.savedAt - left.savedAt)[0];
      return {
        ok: true,
        mode: 'persistent',
        session: undefined,
        ...(playerSession ? {
          sessionId: playerSession.sessionId,
          session: cloneSession(playerSession.snapshot),
          playerSession: clonePlayerSession(playerSession),
        } : {}),
      };
    },

    listSessions() {
      const parsed = readArchive();
      if (parsed.ok && !parsed.unavailable) cacheArchive(parsed.archive);
      return [...memorySessions.values()]
        .sort((left, right) => left.savedAt - right.savedAt)
        .map(clonePlayerSession);
    },

    withdrawConsent(sessionId) {
      const parsed = readArchive();
      if (!parsed.ok) return invalidResult(parsed.errorCode, parsed.error);
      const archive = parsed.archive ?? { schemaVersion: 1 as const, sessions: [] };
      const target = archive.sessions.find((session) => session.sessionId === sessionId);
      if (!target) return memoryResult();
      const sessions = archive.sessions.map((session) => session.sessionId === sessionId ? {
        ...session,
        consent: { ...session.consent, withdrawnAt: Date.now() },
        savedAt: Date.now(),
      } : session);
      return writeArchive({ schemaVersion: 1, sessions }, sessionId);
    },

    deleteSession: removeStoredSession,
    clearAll() {
      memorySnapshots.clear();
      memorySessions.clear();
      if (!persistentCapable || !persistenceAllowed) return memoryResult();
      try {
        storage.removeItem(SESSION_STORAGE_KEY);
        return { ok: true, mode: 'persistent' };
      } catch {
        persistenceAllowed = false;
        return memoryResult(STORAGE_UNAVAILABLE);
      }
    },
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
