import { expect, test } from '@playwright/test';

test('renders only the persistent 3D tavern experience', async ({ page }) => {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text());
  });

  await page.goto('/');

  const canvas = page.locator('.tavern-view canvas');
  await expect(canvas).toBeVisible();
  await expect(page.locator('.tavern-view')).toHaveCSS('position', 'fixed');
  await expect(page.getByRole('button', { name: /2D 视图|3D 酒馆/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '谁是真人' })).toBeVisible();

  const bounds = await canvas.boundingBox();
  expect(bounds?.width).toBeGreaterThan(300);
  expect(bounds?.height).toBeGreaterThan(300);
  expect(failures).toEqual([]);
});
