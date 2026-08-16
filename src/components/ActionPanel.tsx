import type { GameMachineAction, GameMachineState } from '../game/gameMachine';
import { canAdvance } from '../game/gameMachine';
import { quickReplies, tasks } from '../game/content';
import { ProbeControls } from './ProbeControls';
import { ReplyComposer } from './ReplyComposer';
import { VoteControls } from './VoteControls';

interface ActionPanelProps {
  game: GameMachineState;
  onAction(action: GameMachineAction): void;
  onDraftChange(text: string): void;
}

export function ActionPanel({ game, onAction, onDraftChange }: ActionPanelProps) {
  let controls = null;

  if (game.phase === 'lobby') {
    controls = (
      <button type="button" onClick={() => onAction({ type: 'ADVANCE' })}>
        开始游戏
      </button>
    );
  } else if (game.phase === 'intro') {
    controls = (
      <ReplyComposer
        key="intro"
        id="intro-reply"
        label="你的自我介绍"
        quickReplies={quickReplies.intro}
        submitLabel="提交介绍"
        timeoutText="30 秒后提交当前内容；内容为空时采用默认快捷话术。"
        submitted={game.submissions.intro !== undefined}
        readyForNext={canAdvance(game)}
        nextLabel="进入探测"
        onSubmit={(text) => onAction({ type: 'SUBMIT_INTRO', text })}
        onDraftChange={onDraftChange}
        onTimeout={() => onAction({ type: 'TIMEOUT' })}
        onNext={() => onAction({ type: 'ADVANCE' })}
      />
    );
  } else if (game.phase === 'question1') {
    controls = <ProbeControls game={game} onAction={onAction} />;
  } else if (game.phase === 'question2') {
    const questioner = game.seats.find((seat) => seat.id === game.questionerSeatId);
    const question = [...game.messages].reverse().find((message) => message.seatId === game.questionerSeatId);
    const questionPending = game.aiTurns.some((turn) => turn.status === 'pending' && turn.phase === 'question2');
    controls = questionPending ? <p role="status">AI 正在组织追问…</p> : (
      <div>
        <p>{questioner?.name ?? '一位玩家'}问：{question?.text}</p>
        <ReplyComposer
          key="question2"
          id="question-reply"
          label="你的回答"
          quickReplies={quickReplies.question}
          submitLabel="提交回答"
          timeoutText="30 秒后提交当前内容；内容为空时采用默认快捷话术。"
          submitted={game.submissions.question !== undefined}
          readyForNext={canAdvance(game)}
          nextLabel="进入共创"
          onSubmit={(text) => onAction({ type: 'SUBMIT_PLAYER_RESPONSE', text })}
          onDraftChange={onDraftChange}
          onTimeout={() => onAction({ type: 'TIMEOUT' })}
          onNext={() => onAction({ type: 'ADVANCE' })}
        />
      </div>
    );
  } else if (game.phase === 'task') {
    const task = tasks.find((candidate) => candidate.id === game.selectedTaskId);
    controls = (
      <div>
        <p>本轮任务：{task?.prompt ?? '用一句自然的话回应大家。'}</p>
        <ReplyComposer
          key="task"
          id="task-reply"
          label="你的任务回答"
          quickReplies={quickReplies.task}
          submitLabel="提交任务"
          timeoutText="45 秒后提交当前内容；内容为空时采用默认快捷话术。"
          submitted={game.submissions.task !== undefined}
          readyForNext={canAdvance(game)}
          nextLabel="进入投票"
          onSubmit={(text) => onAction({ type: 'SUBMIT_TASK', text })}
          onDraftChange={onDraftChange}
          onTimeout={() => onAction({ type: 'TIMEOUT' })}
          onNext={() => onAction({ type: 'ADVANCE' })}
        />
      </div>
    );
  } else if (game.phase === 'vote') {
    controls = <VoteControls game={game} onAction={onAction} />;
  }

  return (
    <section className="action-panel panel" aria-labelledby="action-title">
      <h3 id="action-title">你的行动</h3>
      {controls}
    </section>
  );
}
