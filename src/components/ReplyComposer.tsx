import { useState, type FormEvent } from 'react';

interface ReplyComposerProps {
  id: string;
  label: string;
  quickReplies: readonly string[];
  submitLabel: string;
  timeoutText: string;
  submitted: boolean;
  readyForNext?: boolean;
  nextLabel: string;
  onSubmit(text: string): void;
  onDraftChange(text: string): void;
  onTimeout(): void;
  onNext(): void;
}

export function ReplyComposer({
  id,
  label,
  quickReplies,
  submitLabel,
  timeoutText,
  submitted,
  readyForNext = true,
  nextLabel,
  onSubmit,
  onDraftChange,
  onTimeout,
  onNext,
}: ReplyComposerProps) {
  const [text, setText] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.trim()) onSubmit(text.trim());
  }

  function updateText(nextText: string) {
    setText(nextText);
    onDraftChange(nextText);
  }

  function handleTimeout() {
    const draft = text.trim();
    if (draft) onSubmit(draft);
    else onTimeout();
  }

  if (submitted) {
    return (
      <div>
        <p role="status">回答已提交。</p>
        {!readyForNext ? <p>正在等待 AI 回应完成…</p> : null}
        <button type="button" disabled={!readyForNext} onClick={onNext}>{nextLabel}</button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        value={text}
        maxLength={80}
        aria-describedby={`${id}-counter ${id}-timeout`}
        onChange={(event) => updateText(event.currentTarget.value)}
      />
      <p id={`${id}-counter`}>{text.length} / 80 字</p>
      <fieldset>
        <legend>快捷回复</legend>
        {quickReplies.map((reply) => (
          <button
            key={reply}
            type="button"
            aria-label={`快捷回复：${reply}`}
            onClick={() => updateText(reply)}
          >
            {reply}
          </button>
        ))}
      </fieldset>
      <p id={`${id}-timeout`}>{timeoutText}</p>
      <button type="submit" disabled={!text.trim()}>{submitLabel}</button>
      <button type="button" onClick={handleTimeout}>使用超时默认</button>
    </form>
  );
}
