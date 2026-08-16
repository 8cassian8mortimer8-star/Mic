import { expect, test, type Page, type TestInfo } from '@playwright/test';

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

async function enterGame(page: Page, consent: boolean, browserFailures: string[]) {
  await page.goto('/');
  await expectHealthyViewport(page, browserFailures);

  if (consent) {
    await page.getByRole('checkbox', { name: /保存游戏进度/ }).check();
  }
  await page.getByRole('button', {
    name: consent ? '同意并继续' : '不同意，继续试玩',
  }).click();
  await page.getByRole('textbox', { name: '玩家昵称' }).fill('端到端侦探');
  await page.getByRole('button', { name: '加入对局' }).click();
  await expectHealthyViewport(page, browserFailures);
}

async function chooseFirstRadio(page: Page, name: string | RegExp) {
  const option = page.getByRole('radio', { name }).first();
  await option.check();
  await expect(option).toBeChecked();
}

async function completeGame(page: Page, browserFailures: string[]) {
  await page.getByRole('button', { name: '开始游戏' }).click();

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
  await chooseFirstRadio(page, /^投票给：/);
  await page.getByRole('button', { name: '确认投票' }).click();
  await page.getByRole('button', { name: '开始揭晓' }).click();
  await page.getByRole('button', { name: '跳过揭晓' }).click();

  await expect(page.getByRole('region', { name: '本局结算' })).toBeVisible();
  await expectHealthyViewport(page, browserFailures);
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
  await completeGame(page, browserFailures);

  const score = await page.getByRole('meter', { name: '本局得分' }).getAttribute('aria-valuenow');
  expect(score).toMatch(/^\d+$/);
  expect(Number(score)).toBeGreaterThanOrEqual(0);
  expect(Number(score)).toBeLessThanOrEqual(100);
  await expect(page.getByText('本局数据仅保留在当前页面内存中，关闭页面后不会恢复。')).toBeVisible();
  await attachSettlementEvidence(page, testInfo);
  expect(browserFailures).toEqual([]);
});

test('同意授权后可查看、导出并删除保存的本局数据', async ({ page }, testInfo) => {
  const browserFailures = observeBrowserFailures(page);
  await enterGame(page, true, browserFailures);
  await completeGame(page, browserFailures);

  await expect(page.getByText('本局数据已保存在此设备。')).toBeVisible();
  await page.getByRole('button', { name: '查看本局数据' }).click();
  await expect(page.getByRole('region', { name: '本局数据详情' })).toContainText('"schemaVersion": 1');
  await expectHealthyViewport(page, browserFailures);

  await page.getByRole('button', { name: '导出本局数据' }).click();
  await expect(page.getByRole('dialog', { name: '确认导出本局数据' })).toBeVisible();
  await expectHealthyViewport(page, browserFailures);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '确认导出' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^whos-real-session-\d+\.json$/);
  await expect(page.getByRole('status')).toHaveText('本局数据已导出。');

  await page.getByRole('button', { name: '删除本局数据' }).click();
  await expect(page.getByRole('status')).toHaveText('本局数据已删除（设备持久数据）。');
  await attachSettlementEvidence(page, testInfo);
  await expectHealthyViewport(page, browserFailures);
});
