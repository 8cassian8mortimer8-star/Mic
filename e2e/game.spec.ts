import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const APP_SESSION_KEY = 'whos-real:player-session:v1';

type HealthPhase = 'intro' | 'vote' | 'reveal';

function observeBrowserFailures(page: Page): string[] {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(`console.error: ${message.text()}`);
  });
  return failures;
}

async function expectHealthyViewport(page: Page, browserFailures: string[]) {
  const viewport = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(viewport.scrollWidth, `horizontal overflow: ${JSON.stringify(viewport)}`)
    .toBeLessThanOrEqual(viewport.innerWidth);
  expect(browserFailures).toEqual([]);
}

async function expectPhaseHealthy(
  page: Page,
  browserFailures: string[],
  observedPhases: HealthPhase[],
  phase: HealthPhase,
  label: string,
) {
  await expect(page.locator('header.phase-header').getByRole('heading', { name: label })).toBeVisible();
  await expectHealthyViewport(page, browserFailures);
  observedPhases.push(phase);
}

async function readAppSession(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), APP_SESSION_KEY);
}

async function expectNoStoredAppSession(page: Page) {
  expect(await readAppSession(page)).toBeNull();
}

async function expectStoredSettlementSession(page: Page) {
  const serialized = await readAppSession(page);
  expect(serialized).not.toBeNull();
  if (serialized === null) throw new Error('Expected the application session to be stored');
  const archive = JSON.parse(serialized);
  expect(archive).toMatchObject({
    schemaVersion: 1,
    sessions: [{
      schemaVersion: 1,
      sessionId: expect.any(String),
      consent: {
        policyVersion: '2026-08-16',
        grantedAt: expect.any(Number),
      },
      snapshot: {
        schemaVersion: 1,
        state: {
          schemaVersion: 1,
          phase: 'settlement',
          result: {
            revealedSeatId: expect.any(String),
            finalScore: expect.any(Number),
          },
        },
      },
    }],
  });
  expect(Number.isFinite(archive.sessions[0].snapshot.state.result.finalScore)).toBe(true);
}

async function enterGame(
  page: Page,
  consent: boolean,
  browserFailures: string[],
  nickname = '端到端侦探',
) {
  await page.goto('/');
  await expectHealthyViewport(page, browserFailures);

  if (consent) {
    await page.getByRole('checkbox', { name: /保存游戏进度/ }).check();
  }
  await page.getByRole('button', {
    name: consent ? '同意并继续' : '不同意，继续试玩',
  }).click();
  await page.getByRole('textbox', { name: '玩家昵称' }).fill(nickname);
  await page.getByRole('button', { name: '加入对局' }).click();
  await expectHealthyViewport(page, browserFailures);
}

async function chooseFirstRadio(page: Page, name: string | RegExp) {
  const option = page.getByRole('radio', { name }).first();
  await option.check();
  await expect(option).toBeChecked();
}

async function completeGame(
  page: Page,
  browserFailures: string[],
  onCheckpoint?: () => Promise<void>,
  startAtIntro = false,
): Promise<HealthPhase[]> {
  const observedPhases: HealthPhase[] = [];
  if (!startAtIntro) await page.getByRole('button', { name: '开始游戏' }).click();
  await expectPhaseHealthy(page, browserFailures, observedPhases, 'intro', '自我介绍');
  await onCheckpoint?.();

  await page.getByRole('button', { name: /^快捷回复：/ }).first().click();
  await page.getByRole('button', { name: '提交介绍' }).click();
  await page.getByRole('button', { name: '进入探测' }).click();
  await expectHealthyViewport(page, browserFailures);

  await page.getByRole('button', { name: '抽取问题' }).click();
  await chooseFirstRadio(page, /^问题：/);
  await chooseFirstRadio(page, /^目标：/);
  await page.getByRole('button', { name: '发送探测' }).click();
  await chooseFirstRadio(page, '印象：自然');
  await page.getByRole('button', { name: '进入追问' }).click();
  await expectHealthyViewport(page, browserFailures);

  await page.getByRole('button', { name: /^快捷回复：/ }).first().click();
  await page.getByRole('button', { name: '提交回答' }).click();
  await page.getByRole('button', { name: '进入共创' }).click();
  await expectHealthyViewport(page, browserFailures);

  await page.getByRole('button', { name: /^快捷回复：/ }).first().click();
  await page.getByRole('button', { name: '提交任务' }).click();
  await page.getByRole('button', { name: '进入投票' }).click();
  await expectPhaseHealthy(page, browserFailures, observedPhases, 'vote', '最终投票');
  await onCheckpoint?.();
  await chooseFirstRadio(page, /^投票给：/);
  await page.getByRole('button', { name: '确认投票' }).click();
  await page.getByRole('button', { name: '开始揭晓' }).click();
  await expectPhaseHealthy(page, browserFailures, observedPhases, 'reveal', '身份揭晓');
  await onCheckpoint?.();
  await page.getByRole('button', { name: '跳过揭晓' }).click();

  await expect(page.getByRole('region', { name: '本局结算' })).toBeVisible();
  await expectHealthyViewport(page, browserFailures);
  await onCheckpoint?.();
  return observedPhases;
}

async function attachSettlementEvidence(page: Page, testInfo: TestInfo) {
  await testInfo.attach('settlement', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
}

test('拒绝授权后用快捷回复完成整局并显示数值得分', async ({ page }, testInfo) => {
  const browserFailures = observeBrowserFailures(page);
  await enterGame(page, false, browserFailures);
  await expectNoStoredAppSession(page);
  const observedPhases = await completeGame(
    page,
    browserFailures,
    () => expectNoStoredAppSession(page),
  );

  const score = await page.getByRole('meter', { name: '本局得分' }).getAttribute('aria-valuenow');
  expect(score).toMatch(/^\d+$/);
  expect(Number(score)).toBeGreaterThanOrEqual(0);
  expect(Number(score)).toBeLessThanOrEqual(100);
  await expect(page.getByText('本局数据仅保留在当前页面内存中，关闭页面后不会恢复。')).toBeVisible();
  expect(observedPhases).toEqual(['intro', 'vote', 'reveal']);
  await attachSettlementEvidence(page, testInfo);
  expect(browserFailures).toEqual([]);
});

test('同意授权后可查看、导出并删除保存的本局数据', async ({ page }, testInfo) => {
  const browserFailures = observeBrowserFailures(page);
  await enterGame(page, true, browserFailures, '导出 me@example.com');
  const observedPhases = await completeGame(page, browserFailures);

  await expect(page.getByText('本局数据已保存在此设备。')).toBeVisible();
  await expectStoredSettlementSession(page);
  await page.getByRole('button', { name: '查看本局数据' }).click();
  await expect(page.getByRole('region', { name: '本局数据详情' })).toContainText('"schemaVersion": 1');
  await expectHealthyViewport(page, browserFailures);

  await page.getByRole('button', { name: '导出本局数据' }).click();
  await expect(page.getByRole('dialog', { name: '确认导出本局数据' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: '确认导出本局数据' }))
    .toContainText('用于后续 AI 训练');
  await expect(page.getByRole('dialog', { name: '确认导出本局数据' }))
    .toContainText('基础脱敏无法识别所有个人信息');
  await expect(page.getByRole('dialog', { name: '确认导出本局数据' }))
    .toContainText('人工检查');
  await expectHealthyViewport(page, browserFailures);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '确认导出' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^whos-real-session-\d+\.json$/);
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  if (downloadPath === null) throw new Error('Expected a local path for the downloaded JSON');
  const exported = JSON.parse(await readFile(downloadPath, 'utf8'));
  expect(exported).toMatchObject({
    schemaVersion: 1,
    session: { schemaVersion: 1, state: { phase: 'settlement' } },
  });
  const exportedText = JSON.stringify(exported);
  expect(exportedText).not.toContain('me@example.com');
  expect(exportedText).toContain('[REDACTED]');
  expect(exportedText).not.toContain('runtime');
  expect(exportedText).not.toContain('secret');
  await expect(page.getByRole('status')).toHaveText('本局数据已导出。');

  await page.getByRole('button', { name: '删除本局数据' }).click();
  await expect(page.getByRole('status'))
    .toHaveText('已删除设备上的保存副本，当前结算仍在内存。');
  await expectNoStoredAppSession(page);
  expect(observedPhases).toEqual(['intro', 'vote', 'reveal']);
  await attachSettlementEvidence(page, testInfo);
  await expectHealthyViewport(page, browserFailures);
});

test('刷新后继续未完成对局并完成整局', async ({ page }, testInfo) => {
  const browserFailures = observeBrowserFailures(page);
  await enterGame(page, true, browserFailures);
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.getByRole('heading', { name: '自我介绍' })).toBeVisible();
  await expect.poll(() => readAppSession(page)).not.toBeNull();

  await page.reload();
  await expect(page.getByRole('heading', { name: '发现未完成对局' })).toBeVisible();
  await page.getByRole('button', { name: '继续对局' }).click();
  await expect(page.getByRole('heading', { name: '自我介绍' })).toBeVisible();

  const phases = await completeGame(page, browserFailures, undefined, true);
  expect(phases).toEqual(['intro', 'vote', 'reveal']);
  await expectStoredSettlementSession(page);
  await attachSettlementEvidence(page, testInfo);
});

test('减少动态效果时立即展示全部席位且无需 800ms 等待', async ({ page }) => {
  const browserFailures = observeBrowserFailures(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterGame(page, false, browserFailures);

  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.getByRole('button', { name: /^快捷回复：/ }).first().click();
  await page.getByRole('button', { name: '提交介绍' }).click();
  await page.getByRole('button', { name: '进入探测' }).click();
  await page.getByRole('button', { name: '抽取问题' }).click();
  await chooseFirstRadio(page, /^问题：/);
  await chooseFirstRadio(page, /^目标：/);
  await page.getByRole('button', { name: '发送探测' }).click();
  await chooseFirstRadio(page, '印象：自然');
  await page.getByRole('button', { name: '进入追问' }).click();
  await page.getByRole('button', { name: /^快捷回复：/ }).first().click();
  await page.getByRole('button', { name: '提交回答' }).click();
  await page.getByRole('button', { name: '进入共创' }).click();
  await page.getByRole('button', { name: /^快捷回复：/ }).first().click();
  await page.getByRole('button', { name: '提交任务' }).click();
  await page.getByRole('button', { name: '进入投票' }).click();
  await chooseFirstRadio(page, /^投票给：/);
  await page.getByRole('button', { name: '确认投票' }).click();
  await page.getByRole('button', { name: '开始揭晓' }).click();

  await expect(page.locator('.reveal-card')).toHaveCount(6, { timeout: 500 });
  await expect(page.getByRole('button', { name: '进入结算' })).toBeVisible();
  await page.getByRole('button', { name: '进入结算' }).click();
  await expect(page.getByRole('region', { name: '本局结算' })).toBeVisible();
  await expectHealthyViewport(page, browserFailures);
});
