interface RecoveryScreenProps {
  mode: 'available' | 'error';
  onContinue?(): void;
  onStartOver(): void;
}

export function RecoveryScreen({ mode, onContinue, onStartOver }: RecoveryScreenProps) {
  if (mode === 'error') {
    return (
      <section className="entry-panel" aria-labelledby="recovery-error-title">
        <h2 id="recovery-error-title">保存数据不可用</h2>
        <p role="alert">无法读取设备上的保存数据：版本不兼容或内容已损坏。旧数据不会被自动使用。</p>
        <button type="button" onClick={onStartOver}>清除旧存档并开始新对局</button>
      </section>
    );
  }

  return (
    <section className="entry-panel" aria-labelledby="recovery-title">
      <h2 id="recovery-title">发现未完成对局</h2>
      <p>可以从上次保存的阶段继续，或删除这份未完成快照后重新开始。</p>
      <button type="button" onClick={onContinue}>继续对局</button>
      <button type="button" onClick={onStartOver}>重新开始</button>
    </section>
  );
}
