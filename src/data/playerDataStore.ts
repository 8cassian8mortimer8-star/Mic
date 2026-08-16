import { restoreSnapshot, type GameSnapshotV1 } from '../game/gameMachine';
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

const STORAGE_UNAVAILABLE = 'Persistent storage unavailable; using memory instead.';
const STORED_SESSION_INVALID = 'Stored session is invalid; using memory instead.';

function cloneSession(session: GameSnapshotV1): GameSnapshotV1 {
  return structuredClone(session);
}

function isGameSnapshotV1(value: unknown): value is GameSnapshotV1 {
  if (typeof value !== 'object' || value === null) return false;
  const snapshot = value as { schemaVersion?: unknown; state?: { schemaVersion?: unknown } };
  if (snapshot.schemaVersion !== 1 || snapshot.state?.schemaVersion !== 1) return false;
  try {
    restoreSnapshot(value as GameSnapshotV1);
    return true;
  } catch {
    return false;
  }
}

export function createPlayerDataStore(storage: StorageLike): PlayerDataStore {
  const memory = new Map<string, GameSnapshotV1>();
  let persistenceAllowed = true;

  function memoryResult(error?: string): StoreResult {
    return { ok: true, mode: 'memory', ...(error ? { error } : {}) };
  }

  function removeStoredSession(): StoreResult {
    memory.delete(SESSION_STORAGE_KEY);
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
      persistenceAllowed = consent;

      if (!consent) return memoryResult();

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
        if (!isGameSnapshotV1(parsed)) {
          return {
            ok: true,
            mode: 'memory',
            session: inMemory ? cloneSession(inMemory) : undefined,
            error: STORED_SESSION_INVALID,
          };
        }
        const session = cloneSession(parsed);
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

function redactRecursively(value: unknown): unknown {
  if (typeof value === 'string') return redactPersonalData(value);
  if (Array.isArray(value)) return value.map(redactRecursively);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [key, redactRecursively(nestedValue)]),
  );
}

function documentedSessionFields(session: GameSnapshotV1): GameSnapshotV1 {
  const state = session.state;
  return {
    schemaVersion: 1,
    state: {
      schemaVersion: 1,
      phase: state.phase,
      seats: state.seats,
      messages: state.messages,
      tags: state.tags,
      votes: state.votes,
      score: state.score,
      randomSeed: state.randomSeed,
      timing: state.timing,
      consent: state.consent,
      result: state.result,
      startedAt: state.startedAt,
      humanSeatId: state.humanSeatId,
      config: state.config,
      actions: state.actions,
      offeredProbeIds: state.offeredProbeIds,
      selectedProbeId: state.selectedProbeId,
      selectedTargetSeatId: state.selectedTargetSeatId,
      questionerSeatId: state.questionerSeatId,
      selectedTag: state.selectedTag,
      selectedTaskId: state.selectedTaskId,
      submissions: state.submissions,
      suspicion: state.suspicion,
      decisionTimesMs: state.decisionTimesMs,
      tagRevisionCount: state.tagRevisionCount,
      bestDisguisedAiId: state.bestDisguisedAiId,
      scoreBreakdown: state.scoreBreakdown,
      profileReadyResult: state.profileReadyResult,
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
    session: redactRecursively(documentedSessionFields(session)),
  };

  return JSON.stringify(payload, null, 2);
}
