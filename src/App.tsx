import { useEffect, useMemo, useState } from 'react';
import { ActionPanel } from './components/ActionPanel';
import { ConsentScreen } from './components/ConsentScreen';
import { DialogueStage } from './components/DialogueStage';
import { LobbyScreen, type PlayerSetup } from './components/LobbyScreen';
import { PhaseHeader } from './components/PhaseHeader';
import { SeatLab } from './components/SeatLab';
import {
  createPlayerDataStore,
  type StorageLike,
} from './data/playerDataStore';
import {
  createGame,
  gameReducer,
  toSnapshot,
  type GameMachineAction,
  type GameMachineState,
} from './game/gameMachine';
import { PersonaEngine } from './game/personaEngine';

interface AppProps {
  storage?: StorageLike;
  personaEngine?: PersonaEngine;
}

export function App({ storage, personaEngine }: AppProps) {
  const [consent, setConsent] = useState<boolean>();
  const [game, setGame] = useState<GameMachineState>();
  const [aiStatus, setAiStatus] = useState('AI 已就绪');
  const dataStore = useMemo(
    () => createPlayerDataStore(storage ?? window.localStorage),
    [storage],
  );
  const engine = useMemo(() => personaEngine ?? new PersonaEngine(), [personaEngine]);

  useEffect(() => {
    if (game) dataStore.saveSession(toSnapshot(game), game.config.consent);
  }, [dataStore, game]);

  function joinGame(setup: PlayerSetup) {
    setGame(createGame({
      ...setup,
      consent: consent ?? false,
      seed: Date.now(),
    }));
  }

  async function announceAiActivity(state: GameMachineState) {
    const aiSeat = state.seats.find((seat) => !seat.isHuman && seat.persona);
    if (!aiSeat?.persona) return;

    setAiStatus('AI 正在组织回应…');
    await engine.generate({
      personaId: aiSeat.persona.id,
      phase: state.phase,
      seed: state.randomSeed,
      context: state.messages,
      candidateSeatIds: state.seats.map((seat) => seat.id),
    });
    setAiStatus('AI 回应已加入对话');
  }

  function dispatch(action: GameMachineAction) {
    if (!game) return;
    const next = gameReducer(game, action);
    const addedAiMessage = next.messages.slice(game.messages.length)
      .some((message) => message.seatId !== next.humanSeatId);
    setGame(next);
    if (addedAiMessage) void announceAiActivity(next);
  }

  return (
    <main aria-labelledby="app-title">
      <h1 id="app-title">谁是真人</h1>
      {consent === undefined ? <ConsentScreen onContinue={setConsent} /> : null}
      {consent !== undefined && !game ? <LobbyScreen onJoin={joinGame} /> : null}
      {game ? (
        <>
          <PhaseHeader phase={game.phase} />
          <SeatLab seats={game.seats} selectedSeatId={game.selectedTargetSeatId} />
          <DialogueStage messages={game.messages} seats={game.seats} aiStatus={aiStatus} />
          <ActionPanel game={game} onAction={dispatch} />
        </>
      ) : null}
    </main>
  );
}
