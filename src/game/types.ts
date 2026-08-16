export const PHASES = [
  'lobby',
  'intro',
  'question1',
  'question2',
  'task',
  'vote',
  'reveal',
  'settlement',
] as const;

export type Phase = (typeof PHASES)[number];

export interface Persona {
  id: string;
  name: string;
  description: string;
  tags: string[];
  baseDisguiseStrength: number;
  voteBias: {
    suspicionWeight: number;
    humanBias: number;
    tagWeights: Record<string, number>;
  };
}

export interface Seat {
  id: string;
  name: string;
  persona?: Persona;
  isHuman: boolean;
  isReady: boolean;
}

export interface Message {
  id: string;
  seatId: string;
  text: string;
  createdAt: number;
}

export interface Probe {
  id: string;
  prompt: string;
  tags: string[];
}

export interface Task {
  id: string;
  prompt: string;
  tags: string[];
}

export interface GameTiming {
  phaseStartedAt: number;
  phaseEndsAt?: number;
  elapsedMs: number;
}

export interface ConsentState {
  audioEnabled: boolean;
  dataCollectionAllowed: boolean;
}

export interface GameResult {
  revealedSeatId: string;
  winnerSeatId?: string;
  finalScore: number;
}

export interface GameState {
  schemaVersion: 1;
  phase: Phase;
  seats: [Seat, Seat, Seat, Seat, Seat, Seat];
  messages: Message[];
  tags: string[];
  votes: Record<string, string>;
  score: number;
  randomSeed: number;
  timing: GameTiming;
  consent: ConsentState;
  result?: GameResult;
}

export type GameAction =
  | { type: 'setup'; state: GameState }
  | { type: 'submit'; message: Message }
  | { type: 'select-probe'; probeId: string }
  | { type: 'select-target'; seatId: string }
  | { type: 'select-tag'; tag: string }
  | { type: 'advance'; phase: Phase }
  | { type: 'vote'; voterSeatId: string; targetSeatId: string }
  | { type: 'reveal'; seatId: string }
  | { type: 'reset' }
  | { type: 'restore'; session: PlayerSessionV1 };

export interface PlayerSessionV1 {
  schemaVersion: 1;
  state: GameState;
}
