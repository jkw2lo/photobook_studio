// Editing photos on the page: the right-click ring, colour that stays on one photo, duplicating,
// saved edits used in another book, guides, and cover fills — through to a verified PDF.
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const FIXTURES = join(process.cwd(), 'fixtures', 'generated', 'trip');

async function makeBook(request: APIRequestContext, title: string, pages = 24) {
  const { doc } = await (await request.post('/api/projects', { data: { title, printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages } })).json();
  let job = await (await request.post(`/api/projects/${doc.id}/import`, { data: { folder: FIXTURES } })).json();
  while (job.status !== 'done' && job.status !== 'failed') {
    await new Promise((r) => setTimeout(r, 200));
    job = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  return doc.id as string;
}

async function openDrafted(page: Page, id: string) {
  await page.goto(`/#/book/${id}`);
  await page.locator('.setup').getByRole('button', { name: /Skip/ }).click();
  await page.getByRole('button', { name: 'Generate first draft' }).click();
  await expect(page.locator('.canvas .el-image').first()).toBeVisible();
  await page.locator('.navigator .nav-item').nth(2).click();
}

const centre = async (page: Page, selector: string, n = 0) => {
  const b = (await page.locator(selector).nth(n).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('edit photos from the right-click ring, reuse one in another book, guides and cover fills', async ({ page, request }) => {
  const first = await makeBook(request, 'E2E Edits');
  const second = await makeBook(request, 'E2E Edits 2');
  await openDrafted(page, first);
  const photos = page.locator('.canvas .el-image');
  const count = await photos.count();
  const ring = page.locator('.radial');
  const pick = async (kind: string, action: string) => {
    const at = await centre(page, '.canvas .el-image');
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await expect(ring).toBeVisible();
    // The usual list is there too.
    await expect(page.locator('.ctx-menu')).toBeVisible();
    await ring.locator('.radial-inner').getByRole('menuitem', { name: kind, exact: true }).click();
    await ring.locator('.radial-outer').getByRole('menuitem', { name: action, exact: true }).click();
    await expect(ring).toHaveCount(0);
  };

  // The undo button never moves while an edit saves.
  const undo = page.locator('.topbar').getByTitle(/^Undo/);
  await expect(page.locator('.save')).toHaveText('Saved');
  const undoAt = (await undo.boundingBox())!.x;

  await pick('Rotate', 'Mirror');
  await expect(photos.first().locator('img')).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
  await expect(page.locator('.save')).toHaveText('Saving…');
  expect((await undo.boundingBox())!.x).toBe(undoAt);
  await pick('Colour', 'B & W');
  await expect(page.locator('.save')).toHaveText('Saved');
  expect((await undo.boundingBox())!.x).toBe(undoAt);

  // Colour with a photo selected is that photo's: every other photo in the book stays as it was.
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Colour' }).click();
  const scope = page.getByRole('radiogroup', { name: 'Colour for' });
  await expect(scope.getByRole('radio', { name: 'This photo' })).toBeChecked();
  await expect(page.locator('.colour-scope')).toContainText('Only this photo changes');
  await page.locator('.inspector .grade-preset', { hasText: 'Sepia' }).click();
  const coloured = () => page.locator('.navigator .el-image img').evaluateAll((els) => els.filter((e) => (e as HTMLElement).style.filter).length);
  await expect.poll(coloured).toBe(1);
  // With nothing selected, it's the spread's.
  await page.keyboard.press('Escape');
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Photo' }).click();
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Colour' }).click();
  await expect(scope.getByRole('radio', { name: 'This spread' })).toBeChecked();
  await expect(scope.getByRole('radio', { name: 'This photo' })).toBeDisabled();

  // Duplicate, from the ring and from the keyboard.
  await pick('Reuse', 'Duplicate');
  await expect(photos).toHaveCount(count + 1);
  await page.keyboard.press('ControlOrMeta+d');
  await expect(photos).toHaveCount(count + 2);
  await expect(page.locator('.toast-error')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(photos).toHaveCount(count);

  // Save the edit; then the ring works from the keyboard too.
  await pick('Reuse', 'Save edit');
  await expect(page.getByText(/^Saved “.* edited\.jpg”/)).toBeVisible();
  const at = await centre(page, '.canvas .el-image');
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(ring.locator('.radial-outer')).toBeVisible();
  await page.keyboard.press('Enter'); // Rotate › Upside down, the middle of the fan
  await expect(photos.first().locator('img')).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)');

  // A guide out of the top ruler; it comes back after a reload, and goes when dragged off.
  const ruler = (await page.locator('.ruler-x').boundingBox())!;
  const spread = (await page.locator('.canvas .spread').boundingBox())!;
  await page.mouse.move(ruler.x + 300, ruler.y + 10);
  await page.mouse.down();
  await page.mouse.move(ruler.x + 300, spread.y + spread.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.my-guide-y')).toHaveCount(1);
  await expect(page.locator('.save')).toHaveText('Saved');
  await page.reload();
  await page.locator('.navigator .nav-item').nth(2).click();
  const guide = (await page.locator('.my-guide-y').boundingBox())!;
  await page.mouse.move(guide.x + 10, guide.y + guide.height / 2);
  await page.mouse.down();
  await page.mouse.move(ruler.x + 300, ruler.y + 5, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.my-guide-y')).toHaveCount(0);

  // The cover: a photo over the front, colour on the back.
  await page.locator('.navigator .nav-item').first().click();
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Layout' }).click();
  const front = page.getByRole('group', { name: 'Front cover' });
  await front.getByRole('button', { name: 'Photo' }).click();
  await front.locator('.photo-strip button').nth(2).click();
  await expect(front.getByRole('button', { name: 'Crop or edit it' })).toBeVisible();
  await page.getByRole('group', { name: 'Back cover' }).getByRole('button', { name: 'Colour' }).click();
  await expect(page.locator('.canvas .el-shape')).toHaveCount(1);
  await page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Export PDFs' }).click();
  await expect(page.locator('.export-result').first()).toContainText('Interior · Verified', { timeout: 60_000 });
  await expect(page.locator('.export-result').nth(1)).toContainText('Cover · Verified');
  await page.keyboard.press('Escape');

  // Another book: the saved edit is there, and can be dragged straight onto a page.
  await openDrafted(page, second);
  await page.locator('.library .chip', { hasText: 'Saved edits' }).click();
  const before = await photos.count();
  const sp = (await page.locator('.canvas .spread').boundingBox())!;
  await page.locator('.saved-photo').first().dragTo(page.locator('.overlay'), { targetPosition: { x: 60, y: sp.height - 4 } });
  await expect(page.locator('.canvas img[alt$="edited.jpg"]').first()).toBeVisible();
  expect(await photos.count()).toBeGreaterThanOrEqual(before);
  await expect(page.locator('.save')).toHaveText('Saved');
  await page.locator('.saved-photo').getByRole('button', { name: /^Delete/ }).click();
  await page.locator('.saved-photo').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.saved-photo')).toHaveCount(0);
  // Deleting it from the list leaves it on the page that uses it.
  await expect(page.locator('.canvas img[alt$="edited.jpg"]').first()).toBeVisible();
});

test('level, colour and copy a photo’s look, with gradients on photos and words', async ({ page, request }) => {
  await openDrafted(page, await makeBook(request, 'E2E Looks'));
  const photos = page.locator('.canvas .el-image');
  const tab = (name: string) => page.locator('.inspector .binder-tabs').getByRole('tab', { name, exact: true }).click();
  const spin = (n = 0) => photos.nth(n).locator('img').evaluate((e) => {
    const m = new DOMMatrix(getComputedStyle(e).transform);
    return Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI);
  });

  // Draw along a tilted horizon: the photo turns to level it, inside the same frame.
  const first = (await photos.first().boundingBox())!;
  const [cx, cy] = [first.x + first.width / 2, first.y + first.height / 2];
  await page.mouse.click(cx, cy);
  await page.getByRole('button', { name: 'Draw the horizon' }).click();
  await page.mouse.move(cx - 50, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 50, cy + 100 * Math.tan((8 * Math.PI) / 180), { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => spin()).toBe(-8);
  expect(await photos.first().boundingBox()).toEqual(first);
  // Escape puts it back; the slider sets an exact angle; a quarter turn stays in the frame.
  await page.keyboard.press('Escape');
  await expect.poll(() => spin()).toBe(0);
  await page.locator('.inspector').getByRole('slider', { name: 'Level the photo' }).fill('5');
  await expect.poll(() => spin()).toBe(5);
  await page.locator('.inspector').getByRole('button', { name: 'Turn right' }).click();
  await expect.poll(() => spin()).toBe(95);
  expect(await photos.first().boundingBox()).toEqual(first);

  // A gradient over it, and dark corners; held down, "before" hides them.
  await tab('Colour');
  await page.getByRole('radio', { name: 'Over photo' }).click();
  await page.locator('.inspector').getByRole('slider', { name: 'Photo vignette' }).fill('40');
  const washes = photos.first().locator('.el-wash');
  await expect(washes).toHaveCount(2);
  await page.getByRole('button', { name: 'Hold for before' }).hover();
  await page.mouse.down();
  await expect(washes).toHaveCount(0);
  await page.mouse.up();
  await expect(washes).toHaveCount(2);

  // A shadow, then the whole look copied onto another photo — but not how it was turned.
  await tab('Effects');
  await page.getByRole('radiogroup', { name: 'Photo shadow' }).getByRole('radio', { name: 'Lifted' }).click();
  await page.keyboard.press('ControlOrMeta+Alt+c');
  const last = (await photos.count()) - 1;
  const other = await centre(page, '.canvas .el-image', last);
  await page.mouse.click(other.x, other.y);
  await page.keyboard.press('ControlOrMeta+Alt+v');
  await expect(photos.nth(last).locator('.el-wash')).toHaveCount(2);
  await expect(photos.nth(last)).toHaveCSS('filter', /drop-shadow/);
  expect(await spin(last)).toBe(0);

  // Gradient words.
  const words = page.locator('.canvas .el-text').first();
  const at = (await words.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await page.getByRole('radiogroup', { name: 'Text colour' }).getByRole('radio', { name: 'Gradient' }).click();
  await page.getByRole('button', { name: 'Gold gradient' }).click();
  await expect(words.locator('span span')).toHaveCSS('background-image', /linear-gradient/);
  await page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Export PDFs' }).click();
  await expect(page.locator('.export-result').first()).toContainText('Interior · Verified', { timeout: 60_000 });
});

test('turn a photo into art, and dress the book in a coffee-table cover', async ({ page, request }) => {
  const id = await makeBook(request, 'E2E Art');
  await openDrafted(page, id);
  const at = await centre(page, '.canvas .el-image');
  await page.mouse.click(at.x, at.y);
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Colour' }).click();
  const art = page.locator('.inspector .art');
  const src = () => page.locator('.canvas .el-image img').first().getAttribute('src');
  const before = await src();
  await art.locator('.grade-preset', { hasText: 'Screen print' }).click();
  await expect.poll(src).toContain('/art?');
  // It really loads, at a size worth looking at.
  await expect.poll(() => page.locator('.canvas .el-image img').first().evaluate((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(600);
  await art.getByRole('button', { name: 'Bauhaus' }).click();
  await expect.poll(src).toContain(encodeURIComponent('#d8352a'));
  // Only this photo, and one step to undo.
  expect(await page.locator('.canvas .el-image img').evaluateAll((els) => els.filter((e) => e.getAttribute('src')!.includes('/art?')).length)).toBe(1);
  await art.getByRole('button', { name: 'Back to the photo' }).click();
  await expect.poll(src).toBe(before);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(src).toContain('/art?');

  await page.keyboard.press('Escape');
  await page.locator('.navigator').getByText('Cover', { exact: true }).click();
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Layout' }).click();
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Cover' }).click();
  const covers = page.locator('.cover-template');
  await expect(covers.filter({ hasText: 'Cloth & plate' }).locator('.front-cover')).toBeVisible({ timeout: 15_000 });
  await covers.filter({ hasText: 'Cloth & plate' }).click();
  await expect(page.locator('.canvas .pattern-layer')).toBeVisible();
  await covers.filter({ hasText: 'Halftone' }).click();
  await expect(page.locator('.canvas .el-image img').first()).toHaveAttribute('src', /\/art\?.*halftone/);
  await page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Export PDFs' }).click();
  await expect(page.locator('.export-result').nth(1)).toContainText('Cover · Verified', { timeout: 90_000 });
});
