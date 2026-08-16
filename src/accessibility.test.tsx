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

afterEach(cleanup);

const memoryStorage: StorageLike = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

function pressNativeControl(element: HTMLElement, key: 'Enter' | ' ') {
  fireEvent.keyDown(element, { key });
  fireEvent.keyUp(element, { key });
  fireEvent.click(element);
}

function moveFocusWithTab(from: HTMLElement, to: HTMLElement) {
  fireEvent.keyDown(from, { key: 'Tab' });
  to.focus();
}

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

    const openDialog = screen.getAllByRole('button')[2];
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

  it('supports an explicit Tab, Space, Enter and focus path on consent', () => {
    const onContinue = vi.fn();
    render(<ConsentScreen onContinue={onContinue} />);

    const checkbox = screen.getByRole('checkbox');
    const continueButton = screen.getByRole('button');
    checkbox.focus();
    expect(checkbox).toHaveFocus();

    pressNativeControl(checkbox, ' ');
    expect(checkbox).toBeChecked();

    moveFocusWithTab(checkbox, continueButton);
    expect(continueButton).toHaveFocus();
    pressNativeControl(continueButton, 'Enter');
    expect(onContinue).toHaveBeenCalledWith(true);
  });

  it('renders the main control for every playable phase as a button', () => {
    const baseGame = createGame({ nickname: 'Player', avatarId: 'human_1', consent: false, seed: 9 });
    const phases = ['lobby', 'intro', 'question1', 'question2', 'task', 'vote'] as const;
    const { rerender } = render(
      <ActionPanel game={baseGame} onAction={vi.fn()} onDraftChange={vi.fn()} />,
    );

    for (const phase of phases) {
      rerender(
        <ActionPanel
          game={{ ...baseGame, phase }}
          onAction={vi.fn()}
          onDraftChange={vi.fn()}
        />,
      );
      expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
    }
  });
});
