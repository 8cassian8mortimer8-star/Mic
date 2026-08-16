import type { PlayerSessionV1 } from '../game/types';

export interface ProfileMetric {
  value: number;
  label: string;
}

export interface AiRecognitionResult {
  correct: number;
  total: number;
}

export interface ProfileSession extends PlayerSessionV1 {
  decisionTimesMs?: readonly number[];
  tagRevisionCount?: number;
  aiRecognition?: AiRecognitionResult;
}

export interface PlayerProfile {
  decisionSpeed: ProfileMetric;
  concreteExpression: ProfileMetric;
  suspicionTendency: ProfileMetric;
  tagRevisionCount: ProfileMetric;
  aiRecognition: ProfileMetric;
  disclaimer: string;
}

export const PLAYER_PROFILE_DISCLAIMER = '仅供游戏娱乐，不构成任何人格或心理判断。';

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : minimum));
}

function nonNegativeInteger(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

function average(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function decisionSpeedLabel(value: number): string {
  if (value === 0) return '暂无数据';
  if (value <= 2_000) return '反应从容';
  if (value <= 5_000) return '思考细致';
  return '深思熟虑';
}

function hasConcreteExpression(text: string): boolean {
  return /\d|昨|今|明|早|晚|面|蛋|伞|门|饭|路|杯|车/u.test(text);
}

function concreteExpressionLabel(value: number): string {
  if (value === 0) return '暂无数据';
  if (value >= 60) return '表达具体';
  return '表达概括';
}

function suspicionTendencyLabel(value: number, hasMessages: boolean): string {
  if (!hasMessages) return '暂无数据';
  if (value <= 20) return '不易被怀疑';
  if (value <= 60) return '偶尔被怀疑';
  return '容易被怀疑';
}

function recognitionLabel(value: number, total: number): string {
  if (total === 0) return '暂无数据';
  if (value >= 75) return 'AI 识别出色';
  if (value >= 50) return 'AI 识别稳定';
  return 'AI 识别待提升';
}

export function buildPlayerProfile(session: ProfileSession): PlayerProfile {
  const humanSeat = session.state.seats.find((seat) => seat.isHuman);
  const playerMessages = humanSeat
    ? session.state.messages.filter((message) => message.seatId === humanSeat.id)
    : [];
  const decisionTimes = session.decisionTimesMs?.filter(Number.isFinite)
    ?? playerMessages.map((message, index) => message.createdAt - (index === 0
      ? session.state.timing.phaseStartedAt
      : playerMessages[index - 1].createdAt));
  const decisionSpeed = average(decisionTimes.map((value) => Math.max(0, value)));
  const concreteExpression = playerMessages.length === 0
    ? 0
    : Math.round(playerMessages.filter((message) => hasConcreteExpression(message.text)).length / playerMessages.length * 100);
  const aiSeats = session.state.seats.filter((seat) => !seat.isHuman);
  const aiVotesForHuman = humanSeat
    ? aiSeats.filter((seat) => session.state.votes[seat.id] === humanSeat.id).length
    : 0;
  const suspicionTendency = aiSeats.length === 0 ? 0 : Math.round(aiVotesForHuman / aiSeats.length * 100);
  const revisions = nonNegativeInteger(session.tagRevisionCount);
  const recognitionTotal = nonNegativeInteger(session.aiRecognition?.total);
  const recognitionCorrect = clamp(Math.trunc(session.aiRecognition?.correct ?? 0), 0, recognitionTotal);
  const aiRecognition = recognitionTotal === 0 ? 0 : Math.round(recognitionCorrect / recognitionTotal * 100);

  return {
    decisionSpeed: { value: decisionSpeed, label: decisionSpeedLabel(decisionSpeed) },
    concreteExpression: { value: concreteExpression, label: concreteExpressionLabel(concreteExpression) },
    suspicionTendency: {
      value: suspicionTendency,
      label: suspicionTendencyLabel(suspicionTendency, playerMessages.length > 0),
    },
    tagRevisionCount: { value: revisions, label: `标签调整 ${revisions} 次` },
    aiRecognition: { value: aiRecognition, label: recognitionLabel(aiRecognition, recognitionTotal) },
    disclaimer: PLAYER_PROFILE_DISCLAIMER,
  };
}
