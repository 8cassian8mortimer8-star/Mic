// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import type { StorageLike } from './data/playerDataStore';

afterEach(cleanup);

class InspectableStorage implements StorageLike {
  readonly values = new Map<string, string>();
  writes = 0;

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes += 1;
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe('App', () => {
  it('announces when AI dialogue is added after the intro', async () => {
    render(<App storage={new InspectableStorage()} />);

    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
    fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
      target: { value: '小明' },
    });
    fireEvent.click(screen.getByRole('button', { name: '加入对局' }));
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));

    expect(await screen.findByText('AI 回应已加入对话')).toBeInTheDocument();
  });

  it('plays from declined consent through vote without writing persistent storage', () => {
    const storage = new InspectableStorage();
    render(<App storage={storage} />);

    expect(screen.getByRole('checkbox', { name: /保存游戏进度/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));

    expect(screen.getByRole('heading', { name: '游戏大厅' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
      target: { value: '小明' },
    });
    fireEvent.click(screen.getByRole('button', { name: '加入对局' }));

    expect(screen.getByRole('heading', { name: '等待就绪' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem', { name: /^座位/ })).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }));

    expect(screen.getByRole('heading', { name: '自我介绍' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    expect(screen.getByText(/\d+ \/ 80 字/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
    fireEvent.click(screen.getByRole('button', { name: '进入探测' }));

    expect(screen.getByRole('heading', { name: '定向探测' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '抽取问题' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /^问题：/ })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: /^目标：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '发送探测' }));
    expect(screen.getByRole('button', { name: '重新抽取问题' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: '印象：自然' }));
    fireEvent.click(screen.getByRole('button', { name: '进入追问' }));

    expect(screen.getByRole('heading', { name: '反向追问' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交回答' }));
    fireEvent.click(screen.getByRole('button', { name: '进入共创' }));

    expect(screen.getByRole('heading', { name: '共创任务' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交任务' }));
    fireEvent.click(screen.getByRole('button', { name: '进入投票' }));

    expect(screen.getByRole('heading', { name: '最终投票' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('radio', { name: /^投票给：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '确认投票' }));

    expect(screen.getByRole('heading', { name: '最终投票' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('投票已提交，等待揭晓');
    expect(storage.writes).toBe(0);
    expect(storage.values.size).toBe(0);
  });
});
