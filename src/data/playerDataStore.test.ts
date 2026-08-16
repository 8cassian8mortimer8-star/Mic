import { describe, expect, it } from 'vitest';
import { personas } from '../game/content';
import type { GameSnapshotV1 } from '../game/gameMachine';
import {
  CONSENT_POLICY_VERSION,
  createPlayerDataStore,
  exportSession,
  type PlayerSessionCollectionV1,
  type StorageLike,
} from './playerDataStore';

function createSession(): GameSnapshotV1 {
  return {
    schemaVersion: 1,
    state: {
      schemaVersion: 1,
      phase: 'question2',
      seats: [
        { id: 'seat-1', name: '联系 13812345678', isHuman: true, isReady: true },
        { id: 'seat-2', name: personas[0].name, persona: structuredClone(personas[0]), isHuman: false, isReady: true },
        { id: 'seat-3', name: personas[1].name, persona: structuredClone(personas[1]), isHuman: false, isReady: true },
        { id: 'seat-4', name: personas[2].name, persona: structuredClone(personas[2]), isHuman: false, isReady: true },
        { id: 'seat-5', name: personas[3].name, persona: structuredClone(personas[3]), isHuman: false, isReady: true },
        { id: 'seat-6', name: personas[4].name, persona: structuredClone(personas[4]), isHuman: false, isReady: true },
      ],
      messages: [{
        id: 'human-1',
        seatId: 'seat-1',
        text: '写信到 nested@example.com',
        createdAt: 1_020,
      }],
      tags: ['身份证 11010519491231002X'],
      votes: {},
      score: 2,
      randomSeed: 7,
      timing: { phaseStartedAt: 1_010, elapsedMs: 10 },
      consent: { audioEnabled: false, dataCollectionAllowed: true },
      startedAt: 1_000,
      humanSeatId: 'seat-1',
      config: {
        nickname: '备用邮箱 backup@example.com',
        avatarId: 'human_1',
        consent: true,
        seed: 7,
      },
      actions: [],
      offeredProbeIds: [],
      submissions: { question: '电话 13912345678' },
      suspicion: {},
      decisionTimesMs: [],
      tagRevisionCount: 0,
    },
  };
}

class TrackingStorage implements StorageLike {
  readonly values = new Map<string, string>();
  reads = 0;
  writes = 0;
  removals = 0;
  fail: keyof StorageLike | undefined;

  getItem(key: string): string | null {
    this.reads += 1;
    if (this.fail === 'getItem') throw new DOMException('blocked', 'SecurityError');
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes += 1;
    if (this.fail === 'setItem') throw new DOMException('full', 'QuotaExceededError');
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.removals += 1;
    if (this.fail === 'removeItem') throw new DOMException('blocked', 'SecurityError');
    this.values.delete(key);
  }
}

describe('createPlayerDataStore', () => {
  it('stores a random-id PlayerSessionV1 envelope with auditable consent metadata', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    const session = createSession();

    const saved = store.saveSession(session, true);
    const collection = JSON.parse([...storage.values.values()][0]) as PlayerSessionCollectionV1;

    expect(saved).toMatchObject({ ok: true, mode: 'persistent', sessionId: expect.any(String) });
    expect(collection).toMatchObject({
      schemaVersion: 1,
      sessions: [{
        schemaVersion: 1,
        sessionId: saved.sessionId,
        consent: {
          policyVersion: CONSENT_POLICY_VERSION,
          grantedAt: expect.any(Number),
        },
        snapshot: session,
      }],
    });
    expect(collection.sessions[0].sessionId).toMatch(/^[0-9a-f-]{20,}$/i);
    expect(collection.sessions[0].consent.withdrawnAt).toBeUndefined();
  });

  it('does not touch persistent storage without consent and keeps the session recoverable in memory', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    const session = createSession();

    expect(store.saveSession(session, false)).toEqual({ ok: true, mode: 'memory' });
    expect(storage.writes).toBe(0);
    expect(store.loadSession()).toMatchObject({ ok: true, mode: 'memory', session });
    expect(storage.reads).toBe(0);
  });

  it('persists an explicitly consented versioned session and restores it', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    const session = createSession();

    expect(store.saveSession(session, true)).toMatchObject({
      ok: true,
      mode: 'persistent',
      sessionId: expect.any(String),
    });
    expect(JSON.parse([...storage.values.values()][0])).toMatchObject({ schemaVersion: 1 });
    expect(store.loadSession()).toMatchObject({ ok: true, mode: 'persistent', session });
  });

  it('keeps every operation in memory when persistent storage is not available', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage, { persistent: false });
    const session = createSession();

    expect(store.saveSession(session, true)).toMatchObject({ ok: true, mode: 'memory' });
    expect(store.loadSession()).toMatchObject({ ok: true, mode: 'memory', session });
    expect(store.deleteSession()).toEqual({ ok: true, mode: 'memory' });
    expect(store.loadSession()).toEqual({ ok: true, mode: 'memory', session: undefined });
    expect(store.clearAll()).toEqual({ ok: true, mode: 'memory' });
    expect(storage.reads).toBe(0);
    expect(storage.writes).toBe(0);
    expect(storage.removals).toBe(0);
  });

  it('recovers a consented in-progress session from a new store instance', () => {
    const storage = new TrackingStorage();
    const session = createSession();
    createPlayerDataStore(storage).saveSession(session, true);

    expect(createPlayerDataStore(storage).loadSession())
      .toMatchObject({ ok: true, mode: 'persistent', session });
  });

  it('falls back to memory when persistent writes or reads throw', () => {
    const writeStorage = new TrackingStorage();
    writeStorage.fail = 'setItem';
    const writeStore = createPlayerDataStore(writeStorage);
    const session = createSession();

    expect(writeStore.saveSession(session, true)).toMatchObject({ ok: true, mode: 'memory' });
    expect(writeStore.loadSession()).toMatchObject({ ok: true, mode: 'memory', session });

    const readStorage = new TrackingStorage();
    const readStore = createPlayerDataStore(readStorage);
    expect(readStore.saveSession(session, true)).toMatchObject({ ok: true, mode: 'persistent' });
    readStorage.fail = 'getItem';
    expect(readStore.loadSession()).toMatchObject({ ok: true, mode: 'memory', session });
  });

  it('does not revive a stale memory copy after persistent data was removed externally', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    store.saveSession(createSession(), true);
    storage.values.clear();

    expect(store.loadSession()).toMatchObject({ ok: true, mode: 'persistent', session: undefined });
    storage.fail = 'getItem';
    expect(store.loadSession()).toMatchObject({ ok: true, mode: 'memory', session: undefined });
  });

  it('rejects malformed versioned data from persistent storage', () => {
    const storage = new TrackingStorage();
    createPlayerDataStore(storage).saveSession(createSession(), true);
    const key = [...storage.values.keys()][0];
    storage.values.set(key, JSON.stringify({ schemaVersion: 1, state: { schemaVersion: 1 } }));

    expect(createPlayerDataStore(storage).loadSession()).toMatchObject({
      ok: false,
      mode: 'persistent',
      session: undefined,
      error: expect.any(String),
    });
  });

  it('rejects snapshots that look versioned but omit required recoverable state', () => {
    const requiredFields = ['messages', 'timing', 'config'] as const;

    for (const field of requiredFields) {
      const storage = new TrackingStorage();
      createPlayerDataStore(storage).saveSession(createSession(), true);
      const key = [...storage.values.keys()][0];
      const malformed = structuredClone(createSession()) as unknown as {
        state: Partial<GameSnapshotV1['state']>;
      };
      delete malformed.state[field];
      storage.values.set(key, JSON.stringify(malformed));

      expect(createPlayerDataStore(storage).loadSession()).toMatchObject({
        ok: false,
        mode: 'persistent',
        session: undefined,
        error: expect.any(String),
      });
    }
  });

  it('rejects a persisted snapshot when an AI seat has no persona without later throwing', () => {
    const storage = new TrackingStorage();
    const invalid = createSession();
    delete invalid.state.seats[1].persona;
    createPlayerDataStore(storage).saveSession(invalid, true);
    const store = createPlayerDataStore(storage);

    expect(store.loadSession()).toMatchObject({
      ok: false,
      mode: 'persistent',
      session: undefined,
      error: expect.any(String),
    });
    expect(() => store.loadSession()).not.toThrow();
  });

  it('rejects a persisted snapshot with an unknown AI persona ID without later throwing', () => {
    const storage = new TrackingStorage();
    const invalid = createSession();
    invalid.state.seats[1].persona = {
      ...invalid.state.seats[1].persona!,
      id: 'ai_unknown',
    };
    createPlayerDataStore(storage).saveSession(invalid, true);
    const store = createPlayerDataStore(storage);

    expect(store.loadSession()).toMatchObject({
      ok: false,
      mode: 'persistent',
      session: undefined,
      error: expect.any(String),
    });
    expect(() => store.loadSession()).not.toThrow();
  });

  it('deletes one session and clears all app data in persistent and memory modes', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    const session = createSession();
    store.saveSession(session, true);

    expect(store.deleteSession()).toMatchObject({ ok: true, mode: 'persistent' });
    expect(store.loadSession()).toMatchObject({ ok: true, session: undefined });

    store.saveSession(session, true);
    storage.fail = 'removeItem';
    expect(store.clearAll()).toMatchObject({ ok: true, mode: 'memory' });
    expect(store.loadSession()).toMatchObject({ ok: true, mode: 'memory', session: undefined });
  });

  it('keeps multiple games, deletes one by id, and reserves clearAll for every game', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    const first = createSession();
    const second = createSession();
    second.state.randomSeed = 99;
    second.state.startedAt = 2_000;

    const firstSaved = store.saveSession(first, true);
    const secondSaved = store.saveSession(second, true);
    expect(firstSaved.sessionId).not.toBe(secondSaved.sessionId);
    expect(store.listSessions()).toHaveLength(2);

    expect(store.deleteSession(firstSaved.sessionId!)).toMatchObject({ ok: true, mode: 'persistent' });
    expect(store.listSessions().map((session) => session.sessionId)).toEqual([secondSaved.sessionId]);
    expect(store.loadSession().session?.state.randomSeed).toBe(99);

    expect(store.clearAll()).toMatchObject({ ok: true, mode: 'persistent' });
    expect(store.listSessions()).toEqual([]);
    expect(storage.values.size).toBe(0);
  });

  it('records consent withdrawal and refuses later persistent writes for that session', () => {
    const storage = new TrackingStorage();
    const store = createPlayerDataStore(storage);
    const session = createSession();
    const saved = store.saveSession(session, true);
    const writesBeforeWithdrawal = storage.writes;

    expect(store.withdrawConsent(saved.sessionId!)).toMatchObject({ ok: true, mode: 'persistent' });
    expect(storage.writes).toBe(writesBeforeWithdrawal + 1);
    expect(store.listSessions()[0].consent.withdrawnAt).toEqual(expect.any(Number));

    const writesAfterWithdrawal = storage.writes;
    expect(store.saveSession(session, true)).toMatchObject({ ok: true, mode: 'memory' });
    expect(storage.writes).toBe(writesAfterWithdrawal);
  });

  it('distinguishes unsupported and malformed archives without throwing', () => {
    const storage = new TrackingStorage();
    const key = 'whos-real:player-session:v1';
    storage.values.set(key, JSON.stringify({ schemaVersion: 99, sessions: [] }));
    expect(createPlayerDataStore(storage).loadSession()).toMatchObject({
      ok: false,
      mode: 'persistent',
      errorCode: 'unsupported-version',
      session: undefined,
    });

    storage.values.set(key, '{not-json');
    expect(createPlayerDataStore(storage).loadSession()).toMatchObject({
      ok: false,
      mode: 'persistent',
      errorCode: 'invalid-data',
      session: undefined,
    });
  });
});

describe('exportSession', () => {
  it('exports only documented fields and recursively redacts player text', () => {
    const session = createSession();
    const input = {
      ...session,
      state: { ...session.state, runtime: { timerHandle: 99 } },
      secret: 'must-not-export@example.com',
    } as GameSnapshotV1;
    const before = Date.now();

    const exported = JSON.parse(exportSession(input)) as Record<string, unknown>;

    expect(Date.parse(exported.exportedAt as string)).toBeGreaterThanOrEqual(before);
    expect(exported).toMatchObject({
      schemaVersion: 1,
      fieldDictionary: {
        schemaVersion: expect.any(String),
        exportedAt: expect.any(String),
        session: expect.any(String),
      },
      session: {
        schemaVersion: 1,
        state: {
          tags: ['身份证 [REDACTED]'],
          config: { nickname: '备用邮箱 [REDACTED]' },
          submissions: { question: '电话 [REDACTED]' },
        },
      },
    });
    const exportedSession = exported.session as GameSnapshotV1;
    expect(exportedSession.state.seats[0].name).toBe('联系 [REDACTED]');
    expect(exportedSession.state.messages[0].text).toBe('写信到 [REDACTED]');
    expect(JSON.stringify(exported)).not.toContain('nested@example.com');
    expect(JSON.stringify(exported)).not.toContain('runtime');
    expect(JSON.stringify(exported)).not.toContain('must-not-export@example.com');
    expect(session.state.messages[0].text).toContain('nested@example.com');
  });

  it('drops unknown fields nested inside every exported object boundary', () => {
    const input = structuredClone(createSession()) as GameSnapshotV1;
    Object.assign(input.state.seats[0], { privateNote: 'seat-must-not-export' });
    Object.assign(input.state.messages[0], { metadata: { note: 'message-must-not-export' } });
    Object.assign(input.state.config, { privateNote: 'config-must-not-export' });
    input.state.actions = [{
      type: 'ADVANCE',
      atMs: 20,
      internal: 'action-must-not-export',
    } as GameSnapshotV1['state']['actions'][number]];
    input.state.profileReadyResult = {
      decisionTimesMs: [20],
      tagRevisionCount: 1,
      aiRecognition: { correct: 1, total: 1, privateNote: 'profile-must-not-export' },
    } as GameSnapshotV1['state']['profileReadyResult'];

    const exported = JSON.parse(exportSession(input)) as {
      session: GameSnapshotV1;
    };

    expect(exported.session.state.seats[0]).not.toHaveProperty('privateNote');
    expect(exported.session.state.messages[0]).not.toHaveProperty('metadata');
    expect(exported.session.state.config).not.toHaveProperty('privateNote');
    expect(exported.session.state.actions[0]).not.toHaveProperty('internal');
    expect(exported.session.state.profileReadyResult?.aiRecognition).not.toHaveProperty('privateNote');
    expect(JSON.stringify(exported)).not.toContain('must-not-export');
  });
});
