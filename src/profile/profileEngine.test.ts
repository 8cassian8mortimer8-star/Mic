import { describe, expect, it } from 'vitest';
import type { PlayerSessionV1 } from '../game/types';
import { buildPlayerProfile } from './profileEngine';

function createSeats(): PlayerSessionV1['state']['seats'] {
  return [
    { id: 'human', name: '玩家', isHuman: true, isReady: true },
    { id: 'ai-1', name: 'AI 1', isHuman: false, isReady: true },
    { id: 'ai-2', name: 'AI 2', isHuman: false, isReady: true },
    { id: 'ai-3', name: 'AI 3', isHuman: false, isReady: true },
    { id: 'ai-4', name: 'AI 4', isHuman: false, isReady: true },
    { id: 'ai-5', name: 'AI 5', isHuman: false, isReady: true },
  ];
}

describe('buildPlayerProfile', () => {
  it('builds entertainment-only, labeled metrics from a player session', () => {
    const profile = buildPlayerProfile({
      schemaVersion: 1,
      state: {
        schemaVersion: 1,
        phase: 'settlement',
        seats: [
          { id: 'human', name: '玩家', isHuman: true, isReady: true },
          { id: 'ai-1', name: 'AI 1', isHuman: false, isReady: true },
          { id: 'ai-2', name: 'AI 2', isHuman: false, isReady: true },
          { id: 'ai-3', name: 'AI 3', isHuman: false, isReady: true },
          { id: 'ai-4', name: 'AI 4', isHuman: false, isReady: true },
          { id: 'ai-5', name: 'AI 5', isHuman: false, isReady: true },
        ],
        messages: [
          { id: 'm-1', seatId: 'human', text: '昨晚煮面还把蛋煎糊了。', createdAt: 1_500 },
          { id: 'm-2', seatId: 'human', text: '我会先把湿伞放在门口。', createdAt: 3_500 },
        ],
        tags: ['daily', 'detail'],
        votes: { 'ai-1': 'human', 'ai-2': 'ai-3' },
        score: 0,
        randomSeed: 1,
        timing: { phaseStartedAt: 0, elapsedMs: 5_000 },
        consent: { audioEnabled: false, dataCollectionAllowed: false },
      },
      tagRevisionCount: 2,
      aiRecognition: { correct: 3, total: 4 },
    });

    expect(profile.disclaimer).toBe('仅供游戏娱乐，不构成任何人格或心理判断。');
    expect(profile.decisionSpeed).toMatchObject({ value: 1750, label: '反应从容' });
    expect(profile.concreteExpression).toMatchObject({ label: '表达具体' });
    expect(profile.suspicionTendency).toMatchObject({ label: '不易被怀疑' });
    expect(profile.tagRevisionCount).toMatchObject({ value: 2, label: '标签调整 2 次' });
    expect(profile.aiRecognition).toMatchObject({ value: 75, label: 'AI 识别出色' });
  });

  it('uses safe zero-value defaults when a session has no player activity', () => {
    const profile = buildPlayerProfile({
      schemaVersion: 1,
      state: {
        schemaVersion: 1,
        phase: 'lobby',
        seats: [
          { id: 'human', name: '玩家', isHuman: true, isReady: false },
          { id: 'ai-1', name: 'AI 1', isHuman: false, isReady: false },
          { id: 'ai-2', name: 'AI 2', isHuman: false, isReady: false },
          { id: 'ai-3', name: 'AI 3', isHuman: false, isReady: false },
          { id: 'ai-4', name: 'AI 4', isHuman: false, isReady: false },
          { id: 'ai-5', name: 'AI 5', isHuman: false, isReady: false },
        ],
        messages: [],
        tags: [],
        votes: {},
        score: 0,
        randomSeed: 1,
        timing: { phaseStartedAt: 0, elapsedMs: 0 },
        consent: { audioEnabled: false, dataCollectionAllowed: false },
      },
    });

    expect(profile.decisionSpeed.value).toBe(0);
    expect(profile.concreteExpression.value).toBe(0);
    expect(profile.suspicionTendency.value).toBe(0);
    expect(profile.tagRevisionCount.value).toBe(0);
    expect(profile.aiRecognition.value).toBe(0);
  });

  it('normalizes non-finite optional metrics before producing display values', () => {
    const profile = buildPlayerProfile({
      schemaVersion: 1,
      state: {
        schemaVersion: 1,
        phase: 'settlement',
        seats: createSeats(),
        messages: [{ id: 'm-1', seatId: 'human', text: '今晚吃面。', createdAt: 1_000 }],
        tags: [],
        votes: {},
        score: 0,
        randomSeed: 1,
        timing: { phaseStartedAt: 0, elapsedMs: 1_000 },
        consent: { audioEnabled: false, dataCollectionAllowed: false },
      },
      decisionTimesMs: [Number.NaN, Number.POSITIVE_INFINITY],
      tagRevisionCount: Number.NaN,
      aiRecognition: { correct: 1, total: Number.NaN },
    });

    expect(profile.decisionSpeed).toEqual({ value: 0, label: '暂无数据' });
    expect(profile.tagRevisionCount).toEqual({ value: 0, label: '标签调整 0 次' });
    expect(profile.aiRecognition).toEqual({ value: 0, label: '暂无数据' });
  });

  it.each([
    { votesForHuman: 1, value: 20, label: '不易被怀疑' },
    { votesForHuman: 3, value: 60, label: '偶尔被怀疑' },
    { votesForHuman: 4, value: 80, label: '容易被怀疑' },
  ])('labels $value% suspicion as $label', ({ votesForHuman, value, label }) => {
    const seats = createSeats();
    const aiSeats = seats.filter((seat) => !seat.isHuman);
    const profile = buildPlayerProfile({
      schemaVersion: 1,
      state: {
        schemaVersion: 1,
        phase: 'settlement',
        seats,
        messages: [{ id: 'm-1', seatId: 'human', text: '今晚吃面。', createdAt: 1_000 }],
        tags: [],
        votes: Object.fromEntries(aiSeats.slice(0, votesForHuman).map((seat) => [seat.id, 'human'])),
        score: 0,
        randomSeed: 1,
        timing: { phaseStartedAt: 0, elapsedMs: 1_000 },
        consent: { audioEnabled: false, dataCollectionAllowed: false },
      },
    });

    expect(profile.suspicionTendency).toEqual({ value, label });
  });
});
