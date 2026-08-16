import { useEffect, useMemo, useRef, useState } from 'react';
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

interface AppProps {
  storage?: StorageLike;
  personaEngine?: PersonaEngine;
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

export function App({ storage, personaEngine, audioEngine }: AppProps) {
  const [recovery, setRecovery] = useState<
    | { status: 'checking' | 'none' | 'error' }
    | { status: 'available'; snapshot: ReturnType<typeof toSnapshot>; sessionId?: string }
  >({ status: 'checking' });
  const [consent, setConsent] = useState<boolean>();
  const [game, setGame] = useState<GameMachineState>();
  const [aiStatus, setAiStatus] = useState('AI 已就绪');
  const [audioMuted, setAudioMuted] = useState(false);
  const [persistenceResult, setPersistenceResult] = useState<StoreResult>();
  const drafts = useRef<Record<string, string>>({});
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
    const deadline = game?.timing.phaseEndsAt;
    if (!game || deadline === undefined || canAdvance(game)) return;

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

  async function announceAiActivity(state: GameMachineState) {
    const aiSeat = state.seats.find((seat) => !seat.isHuman && seat.persona);
    if (!aiSeat?.persona) return;

    setAiStatus('AI 正在组织回应…');
    await audio.play('ai:thinking');
    try {
      await engine.generate({
        personaId: aiSeat.persona.id,
        phase: state.phase,
        seed: state.randomSeed,
        context: state.messages,
        candidateSeatIds: state.seats.map((seat) => seat.id),
      });
      setAiStatus('AI 回应已加入对话');
    } catch {
      setAiStatus('AI 回应暂不可用，游戏仍可继续');
    } finally {
      audio.stop('ai:thinking');
    }
  }

  function dispatch(action: GameMachineAction) {
    if (!game) return;
    if (action.type === 'CAST_VOTE' || (action.type === 'TIMEOUT' && game.phase === 'vote')) {
      audio.stop('vote:countdown');
    }
    const next = gameReducer(game, action);
    const addedAiMessage = next.messages.slice(game.messages.length)
      .some((message) => message.seatId !== next.humanSeatId);
    setGame(next);
    if (addedAiMessage) void announceAiActivity(next);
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
              <SeatLab
                seats={game.seats}
                selectedSeatId={game.selectedTargetSeatId}
                humanAvatarId={game.config.avatarId}
              />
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
