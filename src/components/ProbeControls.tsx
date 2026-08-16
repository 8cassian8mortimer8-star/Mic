import { probes } from '../game/content';
import type { GameMachineAction, GameMachineState } from '../game/gameMachine';

interface ProbeControlsProps {
  game: GameMachineState;
  onAction(action: GameMachineAction): void;
}

const TAGS = [
  { value: 'natural', label: '自然' },
  { value: 'cautious', label: '谨慎' },
  { value: 'scripted', label: '像脚本' },
] as const;

export function ProbeControls({ game, onAction }: ProbeControlsProps) {
  const offered = probes.filter((probe) => game.offeredProbeIds.includes(probe.id));
  const probeSubmitted = game.submissions.probe !== undefined;

  return (
    <div>
      <p>抽取一个问题，选择一位 AI 作为目标，再记录你的第一印象。</p>
      <button
        type="button"
        disabled={probeSubmitted}
        onClick={() => onAction({ type: 'DRAW_PROBE' })}
      >
        {offered.length ? '重新抽取问题' : '抽取问题'}
      </button>
      {offered.length ? (
        <fieldset>
          <legend>选择探测问题</legend>
          {offered.map((probe) => (
            <label key={probe.id}>
              <input
                type="radio"
                name="probe"
                disabled={probeSubmitted}
                checked={game.selectedProbeId === probe.id}
                onChange={() => onAction({ type: 'SELECT_PROBE', probeId: probe.id })}
              />
              <span>问题：{probe.prompt}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <fieldset>
        <legend>选择探测目标</legend>
        {game.seats.map((seat, index) => seat.isHuman ? null : (
          <label key={seat.id}>
            <input
              type="radio"
              name="probe-target"
              disabled={probeSubmitted}
              checked={game.selectedTargetSeatId === seat.id}
              onChange={() => onAction({ type: 'SELECT_TARGET', seatId: index })}
            />
            <span>目标：{seat.name}</span>
          </label>
        ))}
      </fieldset>
      {!probeSubmitted ? (
        <button
          type="button"
          disabled={!game.selectedProbeId || !game.selectedTargetSeatId}
          onClick={() => onAction({ type: 'SUBMIT_PROBE_ANSWER' })}
        >
          发送探测
        </button>
      ) : (
        <fieldset>
          <legend>记录回答印象</legend>
          {TAGS.map((tag) => (
            <label key={tag.value}>
              <input
                type="radio"
                name="probe-tag"
                checked={game.selectedTag === tag.value}
                onChange={() => onAction({ type: 'SELECT_TAG', tag: tag.value })}
              />
              <span>印象：{tag.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p>若本阶段超时，将自动选择第一个问题、首位 AI，并标记为中性。</p>
      <button type="button" onClick={() => onAction({ type: 'TIMEOUT' })}>使用超时默认</button>
      {game.selectedTag ? (
        <button type="button" onClick={() => onAction({ type: 'ADVANCE' })}>进入追问</button>
      ) : null}
    </div>
  );
}
