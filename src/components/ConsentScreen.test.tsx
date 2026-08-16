// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConsentScreen } from './ConsentScreen';

afterEach(cleanup);

function ConsentHarness() {
  const [decision, setDecision] = useState<boolean>();

  return (
    <>
      <ConsentScreen onContinue={setDecision} />
      <p role="status">{decision === undefined ? '尚未选择' : decision ? '已授权' : '未授权'}</p>
    </>
  );
}

describe('ConsentScreen', () => {
  it('starts unchecked and continues without data permission when the player declines', () => {
    render(<ConsentHarness />);

    expect(screen.getByRole('checkbox', { name: /保存游戏进度/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));

    expect(screen.getByRole('status')).toHaveTextContent('未授权');
  });
});
