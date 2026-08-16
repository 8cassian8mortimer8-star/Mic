import { createSeededRandom, saltSeed } from './random';
import type { Persona } from './types';

export interface SuspicionInput {
  responseMs: number;
  text: string;
}

export interface SuspicionAnalysis {
  score: number;
  reasons: string[];
}

export interface ScoreInput {
  aiVotesForHuman: number;
  guessedBestAi: boolean;
  completed: boolean;
  naturalness: number;
}

export interface ScoreBreakdown {
  hiding: number;
  identification: number;
  completion: number;
  naturalness: number;
  total: number;
  reasons: string[];
}

export interface DisguisedAiCandidate {
  id: string;
  suspicion: number;
  baseDisguiseStrength?: number;
  answerPerformance?: number;
  playerTag?: string;
}

export interface BestDisguisedAiInput {
  candidates: readonly DisguisedAiCandidate[];
}

export interface AiVoteCandidate {
  id: string;
  isHuman: boolean;
  suspicion: number;
  tags: readonly string[];
}

export interface AiVoteInput {
  voter: Persona;
  candidates: readonly AiVoteCandidate[];
  seed: number;
}

export const SUSPICION_WEIGHTS = {
  quickResponse: 2,
  measuredResponse: -1,
  veryShortText: 1,
} as const;

const QUICK_RESPONSE_MS = 800;
const MEASURED_RESPONSE_MS = 3_000;
const MIN_SUBSTANTIVE_TEXT_LENGTH = 6;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : minimum));
}

export function analyzeSuspicion(input: SuspicionInput): SuspicionAnalysis {
  const reasons: string[] = [];
  let score = 0;
  const responseMs = Number.isFinite(input.responseMs) ? input.responseMs : 0;
  const textLength = Array.from(input.text.trim()).length;

  if (responseMs < QUICK_RESPONSE_MS) {
    score += SUSPICION_WEIGHTS.quickResponse;
    reasons.push('回应过快');
  } else if (responseMs >= MEASURED_RESPONSE_MS) {
    score += SUSPICION_WEIGHTS.measuredResponse;
    reasons.push('回应节奏自然');
  }

  if (textLength < MIN_SUBSTANTIVE_TEXT_LENGTH) {
    score += SUSPICION_WEIGHTS.veryShortText;
    reasons.push('表达过短');
  }

  if (reasons.length === 0) {
    reasons.push('没有明显怀疑信号');
  }

  return { score, reasons };
}

export function scoreSuspicion(input: SuspicionInput): number {
  return analyzeSuspicion(input).score;
}

export function calculateScore(input: ScoreInput): ScoreBreakdown {
  const aiVotesForHuman = clamp(input.aiVotesForHuman, 0, 5);
  const hiding = 50 - aiVotesForHuman * 10;
  const identification = input.guessedBestAi ? 30 : 0;
  const completion = input.completed ? 10 : 0;
  const naturalness = clamp(input.naturalness, 0, 10);
  const total = clamp(hiding + identification + completion + naturalness, 0, 100);

  return {
    hiding,
    identification,
    completion,
    naturalness,
    total,
    reasons: [
      `隐藏成功 +${hiding}`,
      `识别 AI +${identification}`,
      `完成对局 +${completion}`,
      `自然表达 +${naturalness}`,
    ],
  };
}

export function rankBestDisguisedAi(input: BestDisguisedAiInput): string {
  let bestCandidate: DisguisedAiCandidate | undefined;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const candidate of input.candidates) {
    const tagCorrection = candidate.playerTag === 'natural'
      ? 4
      : candidate.playerTag === 'scripted'
        ? -4
        : candidate.playerTag === 'cautious'
          ? -1
          : 0;
    const disguiseScore = (candidate.baseDisguiseStrength ?? 0)
      + (candidate.answerPerformance ?? 0)
      - candidate.suspicion
      + tagCorrection;
    if (!bestCandidate || disguiseScore > bestScore) {
      bestCandidate = candidate;
      bestScore = disguiseScore;
    }
  }

  return bestCandidate?.id ?? '';
}

export function chooseAiVote(input: AiVoteInput): string {
  let selected = input.candidates[0];
  let selectedScore = Number.NEGATIVE_INFINITY;

  for (const candidate of input.candidates) {
    const random = createSeededRandom(saltSeed(input.seed, 'ai-vote', input.voter.id, candidate.id));
    const tagPreference = candidate.tags.reduce(
      (total, tag) => total + (input.voter.voteBias.tagWeights[tag] ?? 0),
      0,
    );
    const score = candidate.suspicion * input.voter.voteBias.suspicionWeight
      + (candidate.isHuman ? input.voter.voteBias.humanBias : 0)
      + tagPreference
      + random() * 0.75;
    if (!selected || score > selectedScore) {
      selected = candidate;
      selectedScore = score;
    }
  }

  return selected?.id ?? '';
}
