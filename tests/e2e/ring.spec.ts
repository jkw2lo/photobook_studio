// The right-click ring on photos: two rings of edits, by pointer and by keyboard, for one photo or several.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const FIXTURES = join(process.cwd(), 'fixtures', 'generated', 'trip');

test('edit photos from the right-click ring', async ({ page, request }) => {
  const { doc } = await (await request.post('/api/projects', { data: { title: 'E2E Ring', pages: 12 } })).json();
  let job = await (await request.post(`/api/projects/${doc.id}/import`, { data: { folder: FIXTURES } })).json();
  while (job.status !== 'done' && job.status !== 'failed') {
    await new Promise((r) => setTimeout(r, 200));
    job = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  await page.goto(`/#/book/${doc.id}`);
  await page.getByRole('button', { name: 'Generate first draft' }).click();
  await page.locator('.navigator .nav-item').nth(2).click();
  const photos = page.locator('.canvas .el-image');
  await expect(photos.first()).toBeVisible();

  const ring = page.locator('.radial');
  const inner = ring.locator('.radial-inner');
  const outer = ring.locator('.radial-outer');
  const openRing = async () => {
    const b = (await photos.first().boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await expect(ring).toBeVisible();
    // The usual list is there too, and nothing hangs off the screen.
    await expect(page.locator('.ctx-menu')).toBeVisible();
    for (const part of [ring, page.locator('.ctx-menu')]) {
      const r = (await part.boundingBox())!;
      expect(r.x >= 0 && r.y >= 0 && r.x + r.width <= 1440 && r.y + r.height <= 900).toBe(true);
    }
  };
  const pick = async (kind: string, action: string) => {
    await openRing();
    await inner.getByRole('menuitem', { name: kind, exact: true }).hover();
    await outer.getByRole('menuitem', { name: action, exact: true }).click();
    await expect(ring).toHaveCount(0);
  };
  const tinted = () => page.locator('.canvas .el-image').evaluateAll((els) => els.filter((e) => e.querySelector('filter')).length);

  await openRing();
  await expect(inner.getByRole('menuitem')).toHaveText(['Crop', 'Rotate', 'Colour', 'Cut out', 'Reuse', 'Arrange', 'Remove']);
  await page.keyboard.press('Escape');
  await expect(ring).toHaveCount(0);

  // Colour stays on the one photo, and undoes in one step.
  await pick('Colour', 'B & W');
  await expect.poll(tinted).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(tinted).toBe(0);

  // Keyboard: right to Crop, Rotate, Colour; up to the outer ring (Film, the middle one); Enter.
  await openRing();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
  await expect(ring).toHaveCount(0);
  await expect.poll(tinted).toBe(1);
  await pick('Colour', 'Original');
  await expect.poll(tinted).toBe(0);

  // "More…" opens the photo panel's own controls.
  await pick('Colour', 'More…');
  await expect(page.locator('.inspector .subtabs').getByRole('tab', { name: 'Adjust' })).toHaveAttribute('aria-selected', 'true');

  // Rotate and back.
  const tilt = () => photos.first().evaluate((e) => (e as HTMLElement).style.transform);
  await pick('Rotate', 'Tilt right');
  await expect.poll(tilt).toContain('3deg');
  await pick('Rotate', 'Straighten');
  await expect.poll(tilt).not.toContain('3deg');

  // Duplicate; and with several photos chosen they get a ring of their own.
  const count = await photos.count();
  await pick('Reuse', 'Duplicate');
  await expect(photos).toHaveCount(count + 1);
  const middle = async (n: number) => {
    const b = (await photos.nth(n).boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  await page.mouse.click(...(await middle(0)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await middle(1)));
  await page.keyboard.up('Shift');
  await openRing();
  await expect(inner.getByRole('menuitem')).toHaveText(['Colour', 'Duplicate', 'Arrange', 'Group', 'Delete']);
  await inner.getByRole('menuitem', { name: 'Colour' }).hover();
  await outer.getByRole('menuitem', { name: 'Vivid' }).click();
  await expect.poll(tinted).toBeGreaterThan(1);

  // A text box still gets the plain list.
  await page.keyboard.press('Escape');
  await page.locator('.inspector .tabs').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.add-panel').getByRole('menuitem', { name: 'Body' }).click();
  await page.keyboard.press('Escape');
  const text = (await page.locator('.canvas .el-text').last().boundingBox())!;
  await page.mouse.click(text.x + text.width / 2, text.y + 8, { button: 'right' });
  await expect(page.locator('.ctx-menu')).toBeVisible();
  await expect(ring).toHaveCount(0);
});
