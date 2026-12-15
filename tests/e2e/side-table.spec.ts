// The side table under the page: drag things off a page onto it, go to another page, and put them
// back by dragging, Place or ⌘V; ⌘X and ⌘C from the keyboard. Every step undoes.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const FIXTURES = join(process.cwd(), 'fixtures', 'generated', 'trip');

test('move and copy things between pages with the side table', async ({ page, request }) => {
  const { doc } = await (await request.post('/api/projects', { data: { title: 'E2E Side table', pages: 20 } })).json();
  let job = await (await request.post(`/api/projects/${doc.id}/import`, { data: { folder: FIXTURES } })).json();
  while (job.status !== 'done' && job.status !== 'failed') {
    await new Promise((r) => setTimeout(r, 200));
    job = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  await page.goto(`/#/book/${doc.id}`);
  await page.locator('.setup').getByRole('button', { name: /Skip/ }).click();
  await page.getByRole('button', { name: 'Generate first draft' }).click();
  await page.locator('.navigator .nav-item').nth(3).click();

  const photos = page.locator('.canvas .el-image');
  const table = page.locator('.side-table');
  const cards = table.locator('.side-table-card');
  await expect(photos.first()).toBeVisible();
  await expect(cards).toHaveCount(0);
  const before = await photos.count();

  // Drag a photo off the page onto the side table.
  const b = (await photos.first().boundingBox())!;
  const t = (await table.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 20, { steps: 4 });
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 8 });
  await expect(table).toHaveClass(/drop-hot/);
  await page.mouse.up();
  await expect(cards).toHaveCount(1);
  await expect(photos).toHaveCount(before - 1);
  await expect(cards.first()).toContainText('Photo');

  // On another spread: drag the card onto the page; it leaves the table.
  await page.locator('.navigator .nav-item').nth(5).click();
  const there = await photos.count();
  const c = (await cards.first().boundingBox())!;
  const o = (await page.locator('.canvas .overlay').boundingBox())!;
  await page.mouse.move(c.x + 20, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y - 20, { steps: 4 });
  await page.mouse.move(o.x + o.width / 2, o.y + o.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(photos).toHaveCount(there + 1);
  await expect(cards).toHaveCount(0);

  // ⌘C copies the selection there; ⌘V puts down a copy and leaves it on the table.
  const last = (await photos.last().boundingBox())!;
  await page.mouse.click(last.x + last.width / 2, last.y + last.height / 2);
  await page.keyboard.press('ControlOrMeta+c');
  await expect(cards).toHaveCount(1);
  await expect(photos).toHaveCount(there + 1);
  await page.locator('.navigator .nav-item').nth(6).click();
  const third = await photos.count();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(photos).toHaveCount(third + 1);
  await expect(cards).toHaveCount(1);

  // ⌘X moves; undo brings it back to the page and off the table.
  await page.keyboard.press('ControlOrMeta+x');
  await expect(photos).toHaveCount(third);
  await expect(cards).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(photos).toHaveCount(third + 1);
  await expect(cards).toHaveCount(1);

  // Place puts it on the page in view; × clears it.
  await cards.first().getByRole('button', { name: 'Place', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+c');
  await cards.first().getByRole('button', { name: /^Clear/ }).click();
  await expect(cards).toHaveCount(0);
});
