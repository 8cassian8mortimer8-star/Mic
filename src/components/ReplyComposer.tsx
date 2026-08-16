import { useState, type FormEvent } from 'react';

interface ReplyComposerProps {
  id: string;
  label: string;
  quickReplies: readonly string[];
  submitLabel: string;
  timeoutText: string;
  submitted: boolean;
  nextLabel: string;
  onSubmit(text: string): void;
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
  nextLabel,
  onSubmit,
  onTimeout,
  onNext,
}: ReplyComposerProps) {
  const [text, setText] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.trim()) onSubmit(text.trim());
  }

  if (submitted) {
    return (
      <div>
        <p role="status">回答已提交。</p>
        <button type="button" onClick={onNext}>{nextLabel}</button>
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
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <p id={`${id}-counter`}>{text.length} / 80 字</p>
      <fieldset>
        <legend>快捷回复</legend>
        {quickReplies.map((reply) => (
          <button
            key={reply}
            type="button"
            aria-label={`快捷回复：${reply}`}
            onClick={() => setText(reply)}
          >
            {reply}
          </button>
        ))}
      </fieldset>
      <p id={`${id}-timeout`}>{timeoutText}</p>
      <button type="submit" disabled={!text.trim()}>{submitLabel}</button>
      <button type="button" onClick={onTimeout}>使用超时默认</button>
    </form>
  );
}
