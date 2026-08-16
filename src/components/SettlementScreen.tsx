import { buildPlayerProfile } from '../profile/profileEngine';
import type { PlayerDataStore, StoreResult } from '../data/playerDataStore';
import { toSnapshot, type GameMachineState } from '../game/gameMachine';
import { DataManager } from './DataManager';
import { MomentCard } from './MomentCard';

interface SettlementScreenProps {
  game: GameMachineState;
  dataStore: PlayerDataStore;
  persistenceResult?: StoreResult;
  onRestart(): void;
}

export function SettlementScreen({ game, dataStore, persistenceResult, onRestart }: SettlementScreenProps) {
  const score = Math.max(0, Math.min(100, game.scoreBreakdown?.total ?? game.result?.finalScore ?? game.score));
  const bestAi = game.seats.find((seat) => seat.id === game.bestDisguisedAiId);
  const profile = buildPlayerProfile({
    schemaVersion: 1,
    state: game,
    decisionTimesMs: game.profileReadyResult?.decisionTimesMs ?? game.decisionTimesMs,
    tagRevisionCount: game.profileReadyResult?.tagRevisionCount ?? game.tagRevisionCount,
    aiRecognition: game.profileReadyResult?.aiRecognition,
  });

  return (
    <section className="settlement-screen panel" aria-labelledby="settlement-title">
      <h2 id="settlement-title">本局结算</h2>
      <p>
        <meter min={0} max={100} value={score} aria-label="本局得分" aria-valuenow={score} />
        <strong>{score} / 100</strong>
      </p>

      <section aria-labelledby="breakdown-title">
        <h3 id="breakdown-title">得分明细</h3>
        <ul>{(game.scoreBreakdown?.reasons ?? ['本局暂无得分明细']).map((reason) => <li key={reason}>{reason}</li>)}</ul>
      </section>

      <section aria-labelledby="vote-map-title">
        <h3 id="vote-map-title">AI 投票图</h3>
        <ul>{game.seats.filter((seat) => !seat.isHuman).map((seat) => {
          const target = game.seats.find((candidate) => candidate.id === game.votes[seat.id]);
          return <li key={seat.id}>{seat.name} → {target?.name ?? '未投票'}</li>;
        })}</ul>
      </section>

      <p>最佳伪装 AI：{bestAi?.name ?? '暂无'}</p>

      <section aria-labelledby="profile-title">
        <h3 id="profile-title">你的玩家画像</h3>
        <dl>
          <dt>决策速度</dt><dd>{profile.decisionSpeed.label}</dd>
          <dt>表达具体度</dt><dd>{profile.concreteExpression.label}</dd>
          <dt>被怀疑倾向</dt><dd>{profile.suspicionTendency.label}</dd>
          <dt>标签调整</dt><dd>{profile.tagRevisionCount.label}</dd>
          <dt>AI 识别</dt><dd>{profile.aiRecognition.label}</dd>
        </dl>
        <p>{profile.disclaimer}</p>
      </section>

      <MomentCard game={game} />
      <DataManager
        snapshot={toSnapshot(game)}
        dataStore={dataStore}
        consent={game.config.consent}
        persistenceResult={persistenceResult}
      />
      <button type="button" onClick={onRestart}>再玩一局</button>
    </section>
  );
}
