import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { createAudioEngine, type AudioEvent } from './audio/audioEngine';
import { ActionPanel } from './components/ActionPanel';
import { ConsentScreen } from './components/ConsentScreen';
import { DialogueStage } from './components/DialogueStage';
import { LobbyScreen, type PlayerSetup } from './components/LobbyScreen';
import { PhaseHeader } from './components/PhaseHeader';
import { RevealStage } from './components/RevealStage';
import { RecoveryScreen } from './components/RecoveryScreen';
import { SeatLab } from './components/SeatLab';
import { SettlementScreen } from './components/SettlementScreen';
import {
  createPlayerDataStore,
  type StoreResult,
  type StorageLike,
} from './data/playerDataStore';
import {
  createGame,
  canAdvance,
  gameReducer,
  toSnapshot,
  type GameMachineAction,
  type GameMachineState,
} from './game/gameMachine';
import { PersonaEngine } from './game/personaEngine';
import {
  resolvePersonaRequest,
  type PersonaDelay,
  type PersonaGenerator,
} from './game/personaOrchestrator';

// 3D 酒馆视图按需懒加载（仅切到 3D 时才载入 three.js，保住 2D 与离线默认路径）
const TavernView = lazy(() =>
  import('./scene3d/TavernView').then((module) => ({ default: module.TavernView })),
);

interface AppProps {
  storage?: StorageLike;
  personaEngine?: PersonaGenerator;
  personaDelay?: PersonaDelay;
  audioEngine?: ReturnType<typeof createAudioEngine>;
}

function createMemoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

interface BrowserStorageSelection {
  storage: StorageLike;
  persistent: boolean;
}

function getSafeBrowserStorage(): BrowserStorageSelection {
  try {
    return { storage: window.localStorage, persistent: true };
  } catch {
    return { storage: createMemoryStorage(), persistent: false };
  }
}

function isAwaitingHumanInput(game: GameMachineState): boolean {
  switch (game.phase) {
    case 'intro': return game.submissions.intro === undefined;
    case 'question1': return game.selectedTag === undefined
      && !game.aiTurns.some((turn) => turn.status === 'pending' && turn.phase === 'question1');
    case 'question2': return game.submissions.question === undefined
      && !game.aiTurns.some((turn) => turn.status === 'pending' && turn.phase === 'question2');
    case 'task': return game.submissions.task === undefined;
    case 'vote': return game.votes[game.humanSeatId] === undefined;
    default: return false;
  }
}

export function App({ storage, personaEngine, personaDelay, audioEngine }: AppProps) {
  const [recovery, setRecovery] = useState<
    | { status: 'checking' | 'none' | 'error' }
    | { status: 'available'; snapshot: ReturnType<typeof toSnapshot>; sessionId?: string }
  >({ status: 'checking' });
  const [consent, setConsent] = useState<boolean>();
  const [game, setGame] = useState<GameMachineState>();
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [aiStatus, setAiStatus] = useState('AI 已就绪');
  const [audioMuted, setAudioMuted] = useState(false);
  const [persistenceResult, setPersistenceResult] = useState<StoreResult>();
  const drafts = useRef<Record<string, string>>({});
  const inFlightAiTurns = useRef(new Set<string>());
  const thinkingAudioActive = useRef(false);
  const dataStore = useMemo(() => {
    const selection = storage
      ? { storage, persistent: true }
      : getSafeBrowserStorage();
    return createPlayerDataStore(selection.storage, { persistent: selection.persistent });
  }, [storage]);
  const engine = useMemo(() => personaEngine ?? new PersonaEngine(), [personaEngine]);
  const audio = useMemo(() => audioEngine ?? createAudioEngine(), [audioEngine]);

  useEffect(() => {
    const loaded = dataStore.loadSession();
    if (!loaded.ok) {
      setRecovery({ status: 'error' });
    } else if (loaded.session) {
      setRecovery({ status: 'available', snapshot: loaded.session, sessionId: loaded.sessionId });
    } else {
      setRecovery({ status: 'none' });
    }
  }, [dataStore]);

  useEffect(() => () => {
    void audio.dispose();
  }, [audio]);

  useEffect(() => {
    if (game) setPersistenceResult(dataStore.saveSession(toSnapshot(game), game.config.consent));
  }, [dataStore, game]);

  useEffect(() => {
    if (!game) return;
    for (const turn of game.aiTurns.filter((candidate) => candidate.status === 'pending')) {
      if (inFlightAiTurns.current.has(turn.id)) continue;
      const seat = game.seats.find((candidate) => candidate.id === turn.seatId);
      if (!seat?.persona) continue;
      inFlightAiTurns.current.add(turn.id);
      const request = {
        personaId: turn.personaId,
        phase: turn.phase,
        seed: game.randomSeed,
        context: game.messages.slice(0, turn.contextMessageCount),
        ...(turn.candidateSeatIds ? {
          candidateSeatIds: turn.candidateSeatIds,
          voteCandidates: turn.candidateSeatIds.map((candidateId) => {
            const candidate = game.seats.find(({ id }) => id === candidateId)!;
            return {
              id: candidate.id,
              isHuman: candidate.isHuman,
              suspicion: game.suspicion[candidate.id] ?? 0,
              tags: [
                ...(candidate.persona?.tags ?? []),
                ...(candidate.id === game.selectedTargetSeatId && game.selectedTag ? [game.selectedTag] : []),
              ],
            };
          }),
        } : {}),
      };

      void resolvePersonaRequest(engine, request, personaDelay).then(({ output, degraded }) => {
        setGame((current) => {
          if (!current?.aiTurns.some((candidate) => candidate.id === turn.id && candidate.status === 'pending')) {
            return current;
          }
          return gameReducer(current, {
            type: degraded ? 'RESOLVE_AI_FAILURE' : 'RESOLVE_AI_RESPONSE',
            requestId: turn.id,
            output,
          });
        });
      }).finally(() => {
        inFlightAiTurns.current.delete(turn.id);
      });
    }
  }, [engine, game, personaDelay]);

  const pendingAiCount = game?.aiTurns.filter((turn) => turn.status === 'pending').length ?? 0;
  useEffect(() => {
    if (pendingAiCount > 0) {
      setAiStatus('AI 正在组织回应…');
      if (!thinkingAudioActive.current) {
        thinkingAudioActive.current = true;
        void audio.play('ai:thinking');
      }
      return;
    }
    if (thinkingAudioActive.current) {
      thinkingAudioActive.current = false;
      audio.stop('ai:thinking');
    }
    const currentPhaseTurns = game?.aiTurns.filter((turn) => turn.phase === game.phase) ?? [];
    if (currentPhaseTurns.length > 0) {
      setAiStatus(currentPhaseTurns.some((turn) => turn.status === 'resolved' && turn.degraded)
        ? 'AI 回应暂不可用，游戏仍可继续'
        : 'AI 回应已加入对话');
    }
  }, [audio, game?.aiTurns, game?.phase, pendingAiCount]);

  useEffect(() => {
    const deadline = game?.timing.phaseEndsAt;
    if (!game || deadline === undefined || canAdvance(game) || !isAwaitingHumanInput(game)) return;

    const timer = window.setTimeout(() => {
      const draft = drafts.current[game.phase]?.trim();
      if (draft && game.phase === 'intro') {
        dispatch({ type: 'SUBMIT_INTRO', text: draft });
      } else if (draft && game.phase === 'question2') {
        dispatch({ type: 'SUBMIT_PLAYER_RESPONSE', text: draft });
      } else if (draft && game.phase === 'task') {
        dispatch({ type: 'SUBMIT_TASK', text: draft });
      } else {
        dispatch({ type: 'TIMEOUT' });
      }
    }, Math.max(0, deadline - Date.now()));

    return () => window.clearTimeout(timer);
  }, [game]);

  useEffect(() => {
    audio.stopLoops();
    if (!game) return;
    if (game.phase === 'lobby') void audio.play('seat:occupied');
    if (game.phase === 'settlement') {
      void audio.play('settlement:result');
      void audio.play('momentcard:generated');
    }
    return () => audio.stopLoops();
  }, [audio, game?.phase]);

  const voteDeadline = game?.phase === 'vote' ? game.timing.phaseEndsAt : undefined;
  const voteComplete = game?.phase === 'vote'
    ? game.votes[game.humanSeatId] !== undefined
    : false;
  useEffect(() => {
    if (voteDeadline === undefined || voteComplete) return;
    const timer = window.setTimeout(() => {
      void audio.play('vote:countdown');
    }, Math.max(0, voteDeadline - Date.now() - 5_000));
    return () => {
      window.clearTimeout(timer);
      audio.stop('vote:countdown');
    };
  }, [audio, voteComplete, voteDeadline]);

  function joinGame(setup: PlayerSetup) {
    setGame(createGame({
      ...setup,
      consent: consent ?? false,
      seed: Date.now(),
    }));
  }

  function continueRecoveredGame() {
    if (recovery.status !== 'available') return;
    const snapshot = recovery.snapshot;
    const shell = createGame({ ...snapshot.state.config, startedAt: snapshot.state.startedAt });
    const restored = gameReducer(shell, { type: 'RESTORE', snapshot });
    setConsent(restored.config.consent);
    setGame(restored);
    setRecovery({ status: 'none' });
  }

  function startOver() {
    if (recovery.status === 'available') dataStore.deleteSession(recovery.sessionId);
    else dataStore.clearAll();
    setGame(undefined);
    setConsent(undefined);
    setRecovery({ status: 'none' });
  }

  function dispatch(action: GameMachineAction) {
    if (!game) return;
    if (action.type === 'CAST_VOTE' || (action.type === 'TIMEOUT' && game.phase === 'vote')) {
      audio.stop('vote:countdown');
    }
    const next = gameReducer(game, action);
    setGame(next);
    const eventByAction: Partial<Record<GameMachineAction['type'], AudioEvent>> = {
      DRAW_PROBE: 'probe:draw',
      SELECT_TAG: 'tag:placed',
      CAST_VOTE: 'vote:cast',
      SUBMIT_INTRO: 'bubble:show',
      SUBMIT_PLAYER_RESPONSE: 'bubble:show',
      SUBMIT_TASK: 'bubble:show',
    };
    const event = eventByAction[action.type];
    if (event) void audio.play(event);
  }

  function toggleAudio() {
    const nextMuted = !audioMuted;
    setAudioMuted(nextMuted);
    audio.setMuted(nextMuted);
    if (!nextMuted) void audio.play('bubble:show');
  }

  return (
    <main className="app-shell" aria-labelledby="app-title">
      <header className="app-masthead">
        <img src="/assets/avatars/main-ip-huobao.webp" alt="活宝乐子人主形象" width="128" height="128" />
        <div>
          <p className="eyebrow">SOCIAL TURING LAB / 06 SEATS</p>
          <h1 id="app-title">谁是真人</h1>
        </div>
        <button className="mute-control" type="button" aria-pressed={audioMuted} onClick={toggleAudio}>
          {audioMuted ? '开启声音' : '静音'}
        </button>
        {game ? (
          <button
            className="view-toggle"
            type="button"
            aria-pressed={viewMode === '3d'}
            onClick={() => setViewMode((mode) => (mode === '3d' ? '2d' : '3d'))}
          >
            {viewMode === '3d' ? '2D 视图' : '3D 酒馆'}
          </button>
        ) : null}
      </header>
      {recovery.status === 'checking' ? <p role="status">正在检查本地保存数据…</p> : null}
      {recovery.status === 'available' ? (
        <RecoveryScreen mode="available" onContinue={continueRecoveredGame} onStartOver={startOver} />
      ) : null}
      {recovery.status === 'error' ? <RecoveryScreen mode="error" onStartOver={startOver} /> : null}
      {recovery.status === 'none' && consent === undefined ? <ConsentScreen onContinue={setConsent} /> : null}
      {recovery.status === 'none' && consent !== undefined && !game ? <LobbyScreen onJoin={joinGame} /> : null}
      {game ? (
        <div className="game-stage">
          <PhaseHeader game={game} />
          {game.phase === 'reveal' ? (
            <RevealStage
              seats={game.seats}
              humanAvatarId={game.config.avatarId}
              onReveal={() => { void audio.play('reveal:identity'); }}
              onComplete={() => dispatch({ type: 'ADVANCE' })}
            />
          ) : game.phase === 'settlement' ? (
            <SettlementScreen
              game={game}
              dataStore={dataStore}
              persistenceResult={persistenceResult}
              onRestart={() => dispatch({ type: 'RESET' })}
            />
          ) : (
            <>
              {viewMode === '3d' ? (
                <Suspense fallback={<p role="status">正在加载 3D 酒馆…</p>}>
                  <TavernView game={game} />
                </Suspense>
              ) : (
                <SeatLab
                  seats={game.seats}
                  selectedSeatId={game.selectedTargetSeatId}
                  humanAvatarId={game.config.avatarId}
                />
              )}
              <DialogueStage messages={game.messages} seats={game.seats} aiStatus={aiStatus} />
              <ActionPanel
                game={game}
                onAction={dispatch}
                onDraftChange={(text) => { drafts.current[game.phase] = text; }}
              />
            </>
          )}
        </div>
      ) : null}
    </main>
  );
}
