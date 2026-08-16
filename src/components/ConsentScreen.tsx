import { useState, type FormEvent } from 'react';

interface ConsentScreenProps {
  onContinue(consent: boolean): void;
}

export function ConsentScreen({ onContinue }: ConsentScreenProps) {
  const [consent, setConsent] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onContinue(consent);
  }

  return (
    <section className="entry-panel" aria-labelledby="consent-title">
      <h2 id="consent-title">开始之前</h2>
      <p>你可以不授权本地保存，仍然完整试玩本局。拒绝后，本局数据只保留在当前页面内存中。</p>
      <form onSubmit={handleSubmit}>
        <label>
          <input
            type="checkbox"
            checked={consent}
            aria-describedby="storage-help"
            onChange={(event) => setConsent(event.currentTarget.checked)}
          />
          允许在此设备保存游戏进度
        </label>
        <p id="storage-help">授权仅用于恢复本地进度，不会上传你的回答。</p>
        <button type="submit">
          {consent ? '同意并继续' : '不同意，继续试玩'}
        </button>
      </form>
    </section>
  );
}
