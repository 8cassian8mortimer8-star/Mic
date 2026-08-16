import { personaResponses, personas, type PersonaResponseVariants } from './content';
import { createSeededRandom, saltSeed } from './random';
import { chooseAiVote, type AiVoteCandidate } from './scoring';
import type { Message, Phase } from './types';

export interface PersonaRequest {
  personaId: string;
  phase: Phase;
  seed: number;
  context: readonly Message[];
  candidateSeatIds?: readonly string[];
  voteCandidates?: readonly AiVoteCandidate[];
}

export interface PersonaOutput {
  text: string;
  delayMs: number;
  suspicionDelta?: number;
  voteFor?: string;
}

type ResponsePoolKey = keyof PersonaResponseVariants;

const FALLBACK_OUTPUT: PersonaOutput = { text: '我先听听大家怎么说。', delayMs: 1200 };

const phaseResponsePools: Partial<Record<Phase, ResponsePoolKey>> = {
  intro: 'intro',
  question1: 'probe',
  question2: 'question',
  task: 'task',
  vote: 'vote',
};

function clampDelay(delayMs: number): number {
  return Math.max(800, Math.min(2200, delayMs));
}

function normalizeContextText(text: string): string {
  return text.trim().replace(/\s+/gu, ' ');
}

function summarizeContext(context: readonly Message[]): { fingerprint: string; latestText: string } {
  const recentMessages = context.slice(-8);
  const fingerprint = recentMessages.map((message) => [
    normalizeContextText(message.id),
    normalizeContextText(message.seatId),
    Number.isFinite(message.createdAt) ? Math.trunc(message.createdAt) : 0,
    normalizeContextText(message.text),
  ].join('|')).join('\u001f');
  const latestText = normalizeContextText(recentMessages.at(-1)?.text ?? '');

  return { fingerprint, latestText: Array.from(latestText).slice(0, 48).join('') };
}

export class PersonaEngine {
  async generate(request: PersonaRequest): Promise<PersonaOutput> {
    const persona = personas.find(({ id }) => id === request.personaId);
    const poolKey = phaseResponsePools[request.phase];

    if (!persona || !poolKey) {
      return FALLBACK_OUTPUT;
    }

    const variants = personaResponses[persona.id][poolKey];
    const context = summarizeContext(request.context);
    const random = createSeededRandom(saltSeed(request.seed, persona.id, request.phase, context.fingerprint));
    const selectedText = variants[Math.floor(random() * variants.length)];
    const text = context.latestText ? `刚才提到“${context.latestText}”，${selectedText}` : selectedText;
    const delayMs = clampDelay(800 + Math.floor(random() * 1401));
    const output: PersonaOutput = { text, delayMs };

    if (request.phase === 'question2') {
      output.suspicionDelta = Math.floor(random() * 5) - 2;
    }

    if (request.phase === 'vote') {
      const candidates = request.voteCandidates?.length
        ? request.voteCandidates
        : request.candidateSeatIds?.map((id) => ({ id, isHuman: false, suspicion: 0, tags: [] }));
      if (candidates?.length) {
        output.voteFor = chooseAiVote({ voter: persona, candidates, seed: request.seed });
      }
    }

    return output;
  }
}
