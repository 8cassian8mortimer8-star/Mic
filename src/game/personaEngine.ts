import { personaResponses, personas, type PersonaResponseVariants } from './content';
import { createSeededRandom, saltSeed } from './random';
import type { Message, Phase } from './types';

export interface PersonaRequest {
  personaId: string;
  phase: Phase;
  seed: number;
  context: readonly Message[];
  candidateSeatIds?: readonly string[];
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

export class PersonaEngine {
  async generate(request: PersonaRequest): Promise<PersonaOutput> {
    const persona = personas.find(({ id }) => id === request.personaId);
    const poolKey = phaseResponsePools[request.phase];

    if (!persona || !poolKey) {
      return FALLBACK_OUTPUT;
    }

    const variants = personaResponses[persona.id][poolKey];
    const random = createSeededRandom(saltSeed(request.seed, persona.id, request.phase));
    const text = variants[Math.floor(random() * variants.length)];
    const delayMs = clampDelay(800 + Math.floor(random() * 1401));
    const output: PersonaOutput = { text, delayMs };

    if (request.phase === 'question2') {
      output.suspicionDelta = Math.floor(random() * 5) - 2;
    }

    if (request.phase === 'vote' && request.candidateSeatIds?.length) {
      output.voteFor = request.candidateSeatIds[Math.floor(random() * request.candidateSeatIds.length)];
    }

    return output;
  }
}
