import { expect, test, type Locator, type Page } from '@playwright/test';

async function tabTo(page: Page, target: Locator) {
  for (let index = 0; index < 30; index += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

async function activateButton(page: Page, name: string | RegExp) {
  const button = page.getByRole('button', { name }).first();
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await tabTo(page, button);
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
}

async function chooseRadio(page: Page, name: string | RegExp) {
  const radio = page.getByRole('radio', { name }).first();
  await expect(radio).toBeEnabled();
  await tabTo(page, radio);
  await page.keyboard.press('Space');
  await expect(radio).toBeChecked();
}

async function joinLobby(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: '不同意，继续试玩' }).click();
  await page.getByRole('textbox', { name: '玩家昵称' }).fill('Keyboard Player');
  await page.getByRole('button', { name: '加入对局' }).click();
}

test('freezes the seven semantic color tokens to the approved palette', async ({ page }) => {
  await page.goto('/');
  const palette = await page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement);
    const tokens = [
      '--color-bg',
      '--color-panel',
      '--color-ink',
      '--color-dim',
      '--color-accent',
      '--color-accent2',
      '--color-gold',
    ];
    return Object.fromEntries(tokens.map((token) => [token, styles.getPropertyValue(token).trim()]));
  });
  expect(palette).toEqual({
    '--color-bg': '#0d1117',
    '--color-panel': '#161b22',
    '--color-ink': '#e6edf3',
    '--color-dim': '#8b949e',
    '--color-accent': '#ff5c7a',
    '--color-accent2': '#4ecdc4',
    '--color-gold': '#ffc857',
  });
});

test('keeps the game stage inside every boundary viewport', async ({ page }) => {
  await joinLobby(page);

  for (const width of [760, 761, 800, 903, 904]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(dimensions.scrollWidth, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.innerWidth);
  }
});

test('uses real Tab, Space and Enter across named phase actions', async ({ page }) => {
  await page.goto('/');

  const mute = page.getByRole('button', { name: '静音' });
  await page.keyboard.press('Tab');
  await expect(mute).toBeFocused();
  const consent = page.getByRole('checkbox', { name: /保存游戏进度/ });
  await page.keyboard.press('Tab');
  await expect(consent).toBeFocused();
  await page.keyboard.press('Space');
  await expect(consent).toBeChecked();
  await page.keyboard.press('Tab');
  const agree = page.getByRole('button', { name: '同意并继续' });
  await expect(agree).toBeFocused();
  await page.keyboard.press('Enter');

  await page.getByRole('textbox', { name: '玩家昵称' }).fill('Keyboard Player');
  await activateButton(page, '加入对局');
  await activateButton(page, '开始游戏');
  await expect(page.getByRole('timer', { name: '剩余时间' })).toHaveText(/\d{2}:\d{2}/);

  await activateButton(page, /^快捷回复：/);
  await activateButton(page, '提交介绍');
  await expect(page.getByRole('timer', { name: '剩余时间' })).toHaveCount(0);
  await expect(page.getByText('可继续')).toBeVisible();
  await activateButton(page, '进入探测');

  await activateButton(page, '抽取问题');
  await chooseRadio(page, /^问题：/);
  await chooseRadio(page, /^目标：/);
  await activateButton(page, '发送探测');
  await chooseRadio(page, '印象：自然');
  await activateButton(page, '进入追问');

  await activateButton(page, /^快捷回复：/);
  await activateButton(page, '提交回答');
  await activateButton(page, '进入共创');

  await activateButton(page, /^快捷回复：/);
  await activateButton(page, '提交任务');
  await activateButton(page, '进入投票');

  await chooseRadio(page, /^投票给：/);
  await activateButton(page, '确认投票');
  await expect(page.getByRole('status')).toContainText('投票已提交');
});
