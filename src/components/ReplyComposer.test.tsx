// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReplyComposer } from './ReplyComposer';

afterEach(cleanup);

function ComposerHarness() {
  const [result, setResult] = useState('尚未提交');

  return (
    <>
      <ReplyComposer
        id="test-reply"
        label="测试回答"
        quickReplies={['保留这条快捷话术', '另一条话术']}
        submitLabel="提交"
        timeoutText="到时会提交当前内容。"
        submitted={false}
        nextLabel="下一步"
        onSubmit={(text) => setResult(text)}
        onDraftChange={() => undefined}
        onTimeout={() => setResult('默认回答')}
        onNext={() => undefined}
      />
      <p role="status">{result}</p>
    </>
  );
}

describe('ReplyComposer', () => {
  it('keeps the selected quick reply when timeout is requested', () => {
    render(<ComposerHarness />);

    fireEvent.click(screen.getByRole('button', { name: '快捷回复：保留这条快捷话术' }));
    fireEvent.click(screen.getByRole('button', { name: '使用超时默认' }));

    expect(screen.getByRole('status')).toHaveTextContent('保留这条快捷话术');
  });
});
