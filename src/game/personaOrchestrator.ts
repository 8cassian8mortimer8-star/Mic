import type { PersonaOutput, PersonaRequest } from './personaEngine';

export interface PersonaGenerator {
  generate(request: PersonaRequest): Promise<PersonaOutput>;
}

export type PersonaDelay = (delayMs: number) => Promise<void>;

export interface PersonaResolution {
  output: PersonaOutput;
  degraded: boolean;
}

const FALLBACK_DELAY_MS = 1_200;
const MAX_OUTPUT_LENGTH = 500;

function firstSafeVoteTarget(request: PersonaRequest): string | undefined {
  return request.voteCandidates?.[0]?.id ?? request.candidateSeatIds?.[0];
}

function fallbackOutput(request: PersonaRequest): PersonaOutput {
  return {
    text: '我先听听大家怎么说。',
    delayMs: FALLBACK_DELAY_MS,
    ...(request.phase === 'vote' && firstSafeVoteTarget(request)
      ? { voteFor: firstSafeVoteTarget(request) }
      : {}),
  };
}

function isValidOutput(output: unknown, request: PersonaRequest): output is PersonaOutput {
  if (typeof output !== 'object' || output === null) return false;
  const candidate = output as Partial<PersonaOutput>;
  const textLength = typeof candidate.text === 'string' ? Array.from(candidate.text.trim()).length : 0;
  if (textLength === 0 || textLength > MAX_OUTPUT_LENGTH) return false;
  if (!Number.isFinite(candidate.delayMs) || candidate.delayMs! < 800 || candidate.delayMs! > 2_200) return false;
  if (candidate.suspicionDelta !== undefined
    && (!Number.isFinite(candidate.suspicionDelta)
      || candidate.suspicionDelta < -5
      || candidate.suspicionDelta > 5)) return false;
  if (request.phase === 'vote') {
    const allowed = request.voteCandidates?.map(({ id }) => id) ?? request.candidateSeatIds ?? [];
    if (typeof candidate.voteFor !== 'string' || !allowed.includes(candidate.voteFor)) return false;
  }
  return true;
}

const browserDelay: PersonaDelay = (delayMs) => new Promise((resolve) => {
  window.setTimeout(resolve, delayMs);
});

export async function resolvePersonaRequest(
  engine: PersonaGenerator,
  request: PersonaRequest,
  wait: PersonaDelay = browserDelay,
): Promise<PersonaResolution> {
  let output: PersonaOutput;
  let degraded = false;

  try {
    const generated: unknown = await engine.generate(request);
    if (!isValidOutput(generated, request)) throw new Error('Invalid PersonaEngine output');
    output = generated;
  } catch {
    output = fallbackOutput(request);
    degraded = true;
  }

  await wait(output.delayMs);
  return { output, degraded };
}
