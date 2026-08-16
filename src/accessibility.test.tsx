// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ActionPanel } from './components/ActionPanel';
import { ConsentScreen } from './components/ConsentScreen';
import { DataManager } from './components/DataManager';
import { DialogueStage } from './components/DialogueStage';
import { LobbyScreen } from './components/LobbyScreen';
import { ReplyComposer } from './components/ReplyComposer';
import { createPlayerDataStore, type StorageLike } from './data/playerDataStore';
import { createGame, toSnapshot } from './game/gameMachine';

vi.mock('./scene3d/TavernView', () => ({
  TavernView: () => <div data-testid="3d-tavern" />,
}));

afterEach(cleanup);

const memoryStorage: StorageLike = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

describe('application accessibility', () => {
  it('gives every textbox a programmatic label', () => {
    const { rerender } = render(<LobbyScreen onJoin={vi.fn()} />);
    for (const textbox of screen.getAllByRole('textbox')) {
      expect(textbox).toHaveAccessibleName();
    }

    rerender(
      <ReplyComposer
        id="accessible-reply"
        label="Reply label"
        quickReplies={['Quick reply']}
        submitLabel="Submit reply"
        timeoutText="Timeout help"
        submitted={false}
        nextLabel="Next phase"
        onSubmit={vi.fn()}
        onDraftChange={vi.fn()}
        onTimeout={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(screen.getByRole('textbox')).toHaveAccessibleName('Reply label');
  });

  it('exposes the mute control name and pressed state', () => {
    render(<App storage={memoryStorage} />);

    const muteControl = screen.getByRole('button', { pressed: false });
    expect(muteControl).toHaveAccessibleName();
    fireEvent.click(muteControl);
    expect(muteControl).toHaveAttribute('aria-pressed', 'true');
  });

  it('associates the consent explanation with its checkbox', () => {
    render(<ConsentScreen onContinue={vi.fn()} />);

    expect(screen.getByRole('checkbox')).toHaveAccessibleDescription();
  });

  it('keeps ordered-list semantics inside the dialogue log', () => {
    render(<DialogueStage messages={[]} seats={[]} aiStatus="AI ready" />);

    const log = screen.getByRole('log');
    expect(log.tagName).not.toBe('OL');
    expect(within(log).getByRole('list')).toBeInTheDocument();
  });

  it('gives dialogs a title and manages focus on open and close', () => {
    const state = createGame({ nickname: 'Player', avatarId: 'human_1', consent: false, seed: 8 });
    render(
      <DataManager
        snapshot={toSnapshot(state)}
        dataStore={createPlayerDataStore(memoryStorage)}
        consent={false}
      />,
    );

    const openDialog = screen.getByRole('button', { name: '导出本局数据' });
    openDialog.focus();
    fireEvent.click(openDialog);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName();
    const [confirm, cancel] = within(dialog).getAllByRole('button');
    expect(confirm).toHaveFocus();

    fireEvent.keyDown(confirm, { key: 'Tab', shiftKey: true });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Tab' });
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(openDialog).toHaveFocus();
  });

  it('names the main action for every playable phase explicitly', () => {
    const baseGame = createGame({ nickname: 'Player', avatarId: 'human_1', consent: false, seed: 9 });
    const actionsByPhase = {
      lobby: ['开始游戏'],
      intro: ['提交介绍', '使用超时默认'],
      question1: ['抽取问题', '使用超时默认'],
      question2: ['提交回答', '使用超时默认'],
      task: ['提交任务', '使用超时默认'],
      vote: ['确认投票', '使用超时默认'],
    } as const;
    const { rerender } = render(
      <ActionPanel game={baseGame} onAction={vi.fn()} onDraftChange={vi.fn()} />,
    );

    for (const [phase, actionNames] of Object.entries(actionsByPhase)) {
      rerender(
        <ActionPanel
          game={{ ...baseGame, phase: phase as keyof typeof actionsByPhase }}
          onAction={vi.fn()}
          onDraftChange={vi.fn()}
        />,
      );
      for (const name of actionNames) {
        expect(screen.getByRole('button', { name })).toBeInTheDocument();
      }
    }
  });
});
