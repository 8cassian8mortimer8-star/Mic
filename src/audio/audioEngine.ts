export type AudioEvent =
  | 'seat:occupied'
  | 'ai:thinking'
  | 'bubble:show'
  | 'probe:draw'
  | 'tag:placed'
  | 'vote:cast'
  | 'vote:countdown'
  | 'reveal:identity'
  | 'momentcard:generated'
  | 'settlement:result';

export type AudioEngineState = 'idle' | 'enabled' | 'muted' | 'disabled';

export interface AudioEngine {
  readonly state: AudioEngineState;
  play(event: AudioEvent): Promise<void>;
  setMuted(muted: boolean): void;
  stop(event: AudioEvent): void;
  stopLoops(): void;
  dispose(): Promise<void>;
}

interface AudioEngineOptions {
  AudioContext?: new () => unknown;
}

interface ToneDefinition {
  frequency: number;
  duration: number;
  gain: number;
  type: OscillatorType;
  loopMs?: number;
}

const TONES: Record<AudioEvent, ToneDefinition> = {
  'seat:occupied': { frequency: 220, duration: 0.09, gain: 0.035, type: 'sine' },
  'ai:thinking': { frequency: 330, duration: 0.08, gain: 0.02, type: 'triangle', loopMs: 650 },
  'bubble:show': { frequency: 440, duration: 0.06, gain: 0.025, type: 'sine' },
  'probe:draw': { frequency: 520, duration: 0.12, gain: 0.035, type: 'triangle' },
  'tag:placed': { frequency: 660, duration: 0.07, gain: 0.03, type: 'square' },
  'vote:cast': { frequency: 180, duration: 0.16, gain: 0.04, type: 'sine' },
  'vote:countdown': { frequency: 260, duration: 0.06, gain: 0.025, type: 'square', loopMs: 1_000 },
  'reveal:identity': { frequency: 740, duration: 0.18, gain: 0.045, type: 'triangle' },
  'momentcard:generated': { frequency: 580, duration: 0.14, gain: 0.035, type: 'sine' },
  'settlement:result': { frequency: 420, duration: 0.3, gain: 0.04, type: 'triangle' },
};

function getBrowserAudioContext(): (new () => unknown) | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: new () => AudioContext }).webkitAudioContext;
}

function isAudioContext(value: unknown): value is AudioContext {
  return typeof value === 'object'
    && value !== null
    && 'createOscillator' in value
    && 'createGain' in value
    && 'destination' in value;
}

export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  let context: AudioContext | undefined;
  let currentState: AudioEngineState = 'idle';
  let muted = false;
  const loops = new Map<AudioEvent, number>();

  function initialize(): AudioContext | undefined {
    if (context) return context;
    if (currentState === 'disabled') return undefined;

    const Constructor = options.AudioContext ?? getBrowserAudioContext();
    if (!Constructor) {
      currentState = 'disabled';
      return undefined;
    }

    try {
      const candidate = new Constructor();
      if (!isAudioContext(candidate)) {
        currentState = 'disabled';
        return undefined;
      }
      context = candidate;
      currentState = muted ? 'muted' : 'enabled';
      return context;
    } catch {
      currentState = 'disabled';
      return undefined;
    }
  }

  async function sound(event: AudioEvent): Promise<void> {
    if (muted || currentState === 'disabled') return;
    const audioContext = initialize();
    if (!audioContext) return;

    try {
      if (audioContext.state === 'suspended') await audioContext.resume();
      const tone = TONES[event];
      const now = audioContext.currentTime;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.frequency, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(tone.gain, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + tone.duration + 0.02);
    } catch {
      currentState = 'disabled';
      stopLoops();
    }
  }

  function stopLoops() {
    for (const handle of loops.values()) globalThis.clearInterval(handle);
    loops.clear();
  }

  function stop(event: AudioEvent) {
    const handle = loops.get(event);
    if (handle === undefined) return;
    globalThis.clearInterval(handle);
    loops.delete(event);
  }

  return {
    get state() {
      return currentState;
    },
    async play(event) {
      try {
        await sound(event);
        const loopMs = TONES[event].loopMs;
        if (loopMs && !muted && currentState === 'enabled' && !loops.has(event)) {
          loops.set(event, window.setInterval(() => { void sound(event); }, loopMs));
        }
      } catch {
        currentState = 'disabled';
        stopLoops();
      }
    },
    setMuted(nextMuted) {
      muted = nextMuted;
      if (muted) {
        stopLoops();
        if (currentState !== 'disabled') currentState = 'muted';
      } else if (context) {
        currentState = 'enabled';
      } else if (currentState !== 'disabled') {
        currentState = 'idle';
      }
    },
    stop,
    stopLoops,
    async dispose() {
      stopLoops();
      try {
        await context?.close();
      } catch {
        // Audio is decorative; browser shutdown failures must never block the game.
      }
      context = undefined;
    },
  };
}
