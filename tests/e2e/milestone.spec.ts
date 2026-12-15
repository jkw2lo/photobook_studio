// Milestone 1 through the real UI: new book → import 21 photos (one an exact copy, skipped) → auto draft → edit → reload → export.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const FIXTURES = join(process.cwd(), 'fixtures', 'generated', 'trip');

test('import, draft, edit, reopen and export a book', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New book' }).first().click();
  await page.getByPlaceholder('e.g. Japan, Spring 2026').fill('E2E Trip');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.locator('.book-title')).toHaveText('E2E Trip');

  // A new book opens in the guided setup. Photos first.
  const setup = page.locator('.setup');
  const next = (label: string) => setup.getByRole('button', { name: `Next: ${label}` }).click();
  await expect(setup.getByRole('button', { name: 'Next: Choose' })).toBeDisabled();
  await setup.getByRole('button', { name: 'Add photos' }).click();
  const path = page.getByLabel('Folder path');
  // It opens on your home folder; typing before that has loaded would be overwritten.
  await expect(path).not.toHaveValue('');
  await path.fill(FIXTURES);
  await path.press('Enter');
  // Generous: the performance test may be importing 500 photos in parallel.
  await expect(page.getByText('21 photos directly in this folder')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Import this folder' }).click();
  await expect(page.getByText(/Imported 20 photos.*1 exact duplicate skipped/)).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.library .tile')).toHaveCount(20);

  // Choosing photos: similar shots grouped with the best marked; one click keeps, two exclude.
  await next('Choose');
  await setup.getByRole('radio', { name: /Choose them now/ }).click();
  await expect(setup.locator('.pick-set')).toHaveCount(1);
  await expect(setup.locator('.pick-set .pick-best')).toHaveCount(1);
  await setup.getByRole('button', { name: /Keep the best of each set/ }).click();
  await expect(setup.locator('.pick-count')).toContainText('18 kept');
  await expect(setup.locator('.pick-count')).toContainText('2 excluded');
  const first = setup.locator('.pick-tile').first();
  await first.click();
  await expect(first).toHaveClass(/pick-exclude/);
  await first.click();
  await expect(first).toHaveClass(/pick-none/);
  await first.click();
  await expect(first).toHaveClass(/pick-keep/);
  // One set at a time, from the keyboard: A keeps all of it.
  await setup.getByRole('tab', { name: /Similar shots/ }).click();
  await page.keyboard.press('a');
  await expect(setup.locator('.pick-count')).toContainText('20 kept');
  await expect(page.locator('.library .chip', { hasText: 'Kept' })).toContainText('20');

  // A short questionnaire: each answer shows in a preview of the whole book.
  await next('Book');
  await expect(setup.locator('.choice')).toHaveCount(4);
  await setup.locator('.choice', { hasText: 'A trip' }).click();
  // The editions come first, the two that suit a trip marked; the rest of the library is a click away.
  await expect(setup).toContainText('How should it feel?');
  await expect(setup.locator('.choice', { hasText: 'Suggested for a trip' })).toHaveCount(2);
  await setup.getByRole('button', { name: /See all \d+ designs/ }).click();
  await setup.locator('.choice', { hasText: 'Film roll' }).click();
  await expect(setup.locator('.setup-preview-head')).toContainText('Film roll');
  await setup.locator('.choice', { hasText: 'Just photos' }).click();
  await next('Colour');
  await setup.getByRole('button', { name: /More colours/ }).click();
  await setup.locator('.choice', { hasText: 'Navy & gold' }).click();
  await expect(setup.locator('.book-pages .page').nth(1)).toHaveCSS('background-color', 'rgb(22, 35, 61)');
  await next('Writing');
  await setup.locator('.choice', { hasText: 'Tell the story' }).click();
  await expect(setup.locator('.setup-preview-head')).toContainText('text pages');
  await setup.locator('.choice', { hasText: 'Photos only' }).click();
  await expect(setup.locator('.setup-preview-head')).not.toContainText('text pages');
  await next('Cover');
  await next('Length');
  await next('Review');
  await expect(setup.locator('.setup-summary')).toContainText('Just photos');
  await expect(setup.locator('.setup-summary')).toContainText('Navy & gold');
  await setup.getByRole('button', { name: 'Create my book' }).click();
  await expect(setup).toHaveCount(0);

  // Auto draft's controls are in the side panel, next to the pages.
  const tab = (name: string) => page.locator('.inspector .binder-tabs').getByRole('tab', { name }).click();
  await tab('Draft');
  await expect(page.locator('.auto-collage')).toContainText('24 pages');
  await expect(page.locator('.modal')).toHaveCount(0);
  // The whole book as the filmstrip shows it: photos and frame geometry on every spread.
  const spreadPhotos = () => page.locator('.navigator .el').evaluateAll((els) => els.map((e) => `${e.querySelector('img')?.getAttribute('src') ?? ''}@${(e as HTMLElement).style.left},${(e as HTMLElement).style.width}`).join('|'));
  const firstDraft = await spreadPhotos();
  await page.locator('.auto-collage').getByRole('button', { name: 'Another variation' }).click();
  await expect.poll(spreadPhotos).not.toBe(firstDraft);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(spreadPhotos).toBe(firstDraft);
  await expect(page.locator('.save')).toHaveText('Saved');

  // Manual edit: move the right-page photo on the first spread by dragging it.
  const overlay = page.locator('.overlay');
  const box = (await overlay.boundingBox())!;
  const from = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.35 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 40, from.y + 30, { steps: 8 });
  await page.mouse.up();
  // Position fields live in Photo › Position.
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Position' }).click();
  const xField = page.locator('.field', { hasText: /^X/ }).locator('input');
  const movedX = await xField.inputValue();
  // Add a text box and edit it inline.
  await page.keyboard.press('Escape');
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Text' }).click();
  await page.locator('.add-panel').getByRole('menuitem', { name: 'Body' }).click();
  await page.locator('.text-input').fill('Written in the E2E test');
  await page.locator('.text-input').blur();
  await expect(page.locator('.save')).toHaveText('Saved');

  // Reopen: the edits come back from disk.
  await page.reload();
  await expect(page.locator('.canvas .el-text', { hasText: 'Written in the E2E test' })).toBeVisible();
  await page.mouse.click(from.x - 40, from.y + 30);
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Position' }).click();
  await expect(xField).toHaveValue(movedX);

  // Undo/redo round-trip on a fresh edit
  await page.keyboard.press('Escape');
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Text' }).click();
  await page.locator('.add-panel').getByRole('menuitem', { name: 'Body' }).click();
  const added = page.locator('.canvas .el-text', { hasText: 'Double-click to edit' });
  await expect(added).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(added).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(added).toHaveCount(1);

  // Export and verify
  await page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Export PDFs' }).click();
  await expect(page.locator('.export-result').first()).toContainText('Interior · Verified', { timeout: 60_000 });
  await expect(page.locator('.export-result').first()).toContainText('24 of 24 pages');
  await expect(page.locator('.export-result').nth(1)).toContainText('Cover · Verified');
});

test('templates: preview, apply, take out text pages, switch and remove', async ({ page, request }) => {
  const created = await request.post('/api/projects', { data: { title: 'E2E Templates', printerId: 'lulu', bindingId: 'hardcover', sizeId: 'lulu-sq85', pages: 30 } });
  const { doc } = await created.json();
  let job = await (await request.post(`/api/projects/${doc.id}/import`, { data: { folder: FIXTURES } })).json();
  while (job.status !== 'done' && job.status !== 'failed') {
    await new Promise((r) => setTimeout(r, 200));
    job = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  await page.goto(`/#/book/${doc.id}`);
  const setup = page.locator('.setup');
  // With photos already in, setup starts at choosing them; it can be skipped.
  await expect(setup).toContainText('Which photos go in?');
  await setup.getByRole('button', { name: /Skip/ }).click();
  await page.getByRole('button', { name: 'Generate first draft' }).click();
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Browse templates' }).click();
  await setup.getByRole('button', { name: /See all \d+ designs/ }).click();
  await setup.locator('.choice', { hasText: 'Travel journal' }).click();
  await setup.getByRole('button', { name: /Writing/ }).first().click();
  await setup.locator('.choice', { hasText: 'Tell the story' }).click();
  await setup.getByRole('button', { name: 'Use this design' }).click();

  const list = page.locator('.inspector .text-page');
  await expect(list.filter({ hasText: 'Contents' })).toHaveCount(1);
  const before = await list.count();
  await page.getByRole('button', { name: 'Remove Contents' }).click();
  await expect(list).toHaveCount(before - 1);
  await page.locator('.inspector').getByRole('button', { name: 'Remove all' }).click();
  await expect(list).toHaveCount(0);

  // Another template brings none of them back, and a theme changes in place.
  await page.locator('.inspector').getByRole('button', { name: 'Change…' }).click();
  await setup.locator('.choice', { hasText: 'Film roll' }).click();
  await setup.getByRole('button', { name: 'Use this design' }).click();
  await expect(page.locator('.current-template')).toContainText('Film roll');
  await expect(list).toHaveCount(0);
  await page.locator('.inspector').getByRole('button', { name: 'Forest' }).click();
  await expect(page.locator('.canvas .page').first()).toHaveCSS('background-color', 'rgb(31, 46, 38)');
  await expect(page.locator('.save')).toHaveText('Saved');

  // It prints: sprocket holes and all.
  await page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Export PDFs' }).click();
  await expect(page.locator('.export-result').first()).toContainText('Interior · Verified', { timeout: 60_000 });
  await page.keyboard.press('Escape');

  await page.locator('.current-template').getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('.current-template')).toContainText('No template');
  await expect(page.locator('.canvas .page').first()).not.toHaveCSS('background-color', 'rgb(31, 46, 38)');
});

test('build your own template: pick features, save it, use it in another book', async ({ page, request }) => {
  const make = async (title: string) => {
    const { doc } = await (await request.post('/api/projects', { data: { title, pages: 20 } })).json();
    let job = await (await request.post(`/api/projects/${doc.id}/import`, { data: { folder: FIXTURES } })).json();
    while (job.status !== 'done' && job.status !== 'failed') {
      await new Promise((r) => setTimeout(r, 200));
      job = await (await request.get(`/api/jobs/${job.id}`)).json();
    }
    return doc.id as string;
  };
  await page.goto(`/#/book/${await make('E2E Mix')}`);
  const setup = page.locator('.setup');
  // From the first question to the designs, with the whole library shown (saved templates, build your own).
  const toTemplates = async () => {
    // A book with photos opens on choosing them; skip past that and the first question.
    await setup.getByRole('button', { name: 'Next: Book' }).click();
    await setup.getByRole('button', { name: 'Next: Design' }).click();
    await setup.getByRole('button', { name: /See all \d+ designs/ }).click();
  };
  await toTemplates();
  await setup.getByRole('button', { name: /Build your own/ }).click();
  // Full-page photos and nothing else, with long writing: every page is one or the other.
  for (const kind of ['Across two pages', 'One photo, white space', 'Two to a page', 'Three to a page']) {
    await setup.getByRole('group', { name: kind }).getByRole('button', { name: 'Off' }).click();
  }
  await setup.getByRole('group', { name: 'Writing with photos' }).getByRole('button', { name: 'Long' }).click();
  await expect(setup.locator('.book-pages')).toContainText('Tell the story of this photo');
  await setup.getByRole('group', { name: 'Page extras' }).getByRole('button', { name: 'Thin frame' }).click();
  await setup.getByLabel('Template name').fill('E2E favourite');
  await setup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('“E2E favourite” saved')).toBeVisible();
  await setup.getByRole('button', { name: 'Finish now' }).click();
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Templates' }).click();
  await expect(page.locator('.current-template')).toContainText('E2E favourite');
  await expect(page.locator('.navigator')).toContainText('Tell the story of this photo');
  await expect(page.locator('.save')).toHaveText('Saved');

  // Another book can start from it…
  await page.goto(`/#/book/${await make('E2E Mix 2')}`);
  await expect(page.locator('.setup')).toContainText('Which photos go in?');
  await toTemplates();
  await setup.locator('.choice', { hasText: 'E2E favourite' }).click();
  await expect(setup.locator('.book-pages')).toContainText('Tell the story of this photo');
  // …and deleting it asks first.
  await setup.getByRole('button', { name: 'Delete E2E favourite' }).click();
  await setup.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(setup.locator('.choice', { hasText: 'E2E favourite' })).toHaveCount(0);
});

test('make a collage poster: import, auto collage, switch style, export', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /New book/ }).first().click();
  await page.getByRole('button', { name: 'Poster / collage' }).click();
  await page.getByPlaceholder('e.g. Summer 2026').fill('E2E Poster');
  await page.getByRole('button', { name: 'Create poster' }).click();
  await expect(page.locator('.book-title')).toHaveText('E2E Poster');

  await page.getByRole('button', { name: 'Choose a folder…' }).click();
  const path = page.getByLabel('Folder path');
  // It opens on your home folder; typing before that has loaded would be overwritten.
  await expect(path).not.toHaveValue('');
  await path.fill(FIXTURES);
  await path.press('Enter');
  await page.getByRole('button', { name: 'Import this folder' }).click();
  await expect(page.getByText(/Imported 20 photos|already in library/)).toBeVisible({ timeout: 60_000 });

  // The guided setup previews designs with these photos; afterwards the collage controls sit in the
  // side panel, beside the result.
  await page.getByRole('button', { name: 'Next: Choose' }).click();
  await page.getByRole('button', { name: 'Next: Design' }).click();
  await expect(page.locator('.setup .choice', { hasText: 'Mosaic' }).first()).toHaveClass(/on/);
  await page.getByRole('button', { name: 'Finish now' }).click();
  const frames = page.locator('.canvas .el-image');
  await expect.poll(() => frames.count()).toBeGreaterThan(10);
  await expect(page.locator('.modal')).toHaveCount(0);
  // Order on the sheet (a shuffle changes the selection and/or the arrangement).
  const photoIds = () => frames.evaluateAll((els) => els.map((e) => e.querySelector('img')?.getAttribute('src') ?? '').join('|'));
  const before = await photoIds();
  await page.locator('.auto-collage').getByRole('button', { name: 'Shuffle' }).click();
  await expect.poll(photoIds).not.toBe(before);
  await expect(page.locator('.auto-collage')).toContainText('placed from');

  // Library preview: clicking a photo shows it with its details.
  await page.locator('.library .tile').first().click();
  await expect(page.locator('.preview-pane img')).toBeVisible();
  await expect(page.locator('.preview-pane .preview-meta')).toContainText('MP');

  // Text can be added to a poster, and survives re-arranging.
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Text' }).click();
  await page.locator('.add-panel').getByRole('menuitem', { name: 'Quote' }).click();
  await expect(page.locator('.canvas .el-text')).toHaveCount(1);
  // Quick styles restyle it in one click (here: a band of colour behind the text).
  await page.locator('.inspector .quick-style', { hasText: 'Label band' }).click();
  await expect.poll(() => page.locator('.canvas .el-text').evaluate((e) => getComputedStyle(e).backgroundColor)).toMatch(/rgba\(.*0\.85\)/);
  await page.keyboard.press('Escape');
  // "On sheet" arranges only the photos already there (Layout › Collage).
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Layout' }).click();
  await page.locator('.auto-collage').getByRole('radio', { name: 'On sheet' }).click();
  await page.locator('.auto-collage').getByRole('button', { name: 'Arrange' }).click();
  await expect(page.locator('.canvas .el-text')).toHaveCount(1);

  // Crop mode shows the floating crop toolbar; Enter finishes.
  const firstFrame = page.locator('.canvas .el-image').first();
  const fb = (await firstFrame.boundingBox())!;
  await page.mouse.dblclick(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await expect(page.locator('.crop-toolbar')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.crop-toolbar')).toHaveCount(0);
  await page.keyboard.press('Escape'); // deselect: back to Layout › Collage

  // Right-click a photo to pin it: shuffling leaves it exactly where it is.
  const pinTarget = page.locator('.canvas .el-image').nth(2);
  const pb = (await pinTarget.boundingBox())!;
  await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2, { button: 'right' });
  await page.locator('.ctx-menu').getByRole('menuitemcheckbox', { name: /Pin in place/ }).click();
  await expect(page.locator('.pin-badge')).toHaveCount(1);
  await page.keyboard.press('Escape');
  const pinnedAt = await page.locator('.pin-badge-frame').boundingBox();
  const beforeShuffle = await photoIds();
  await page.locator('.auto-collage').getByRole('button', { name: 'Shuffle' }).click();
  await expect.poll(photoIds).not.toBe(beforeShuffle);
  expect(await page.locator('.pin-badge-frame').boundingBox()).toEqual(pinnedAt);

  // Re-flow as a pinboard from the side panel: same photos, tilted prints.
  await page.locator('.inspector .collage-style', { hasText: 'Pinboard' }).click();
  await expect.poll(async () => frames.evaluateAll((els) => els.filter((e) => (e as HTMLElement).style.transform.includes('rotate')).length)).toBeGreaterThan(5);
  await expect(page.locator('.save')).toHaveText('Saved');

  // A template restyles the sheet: round photos, its own type and stars; then an icon from the palette.
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Templates' }).click();
  await page.locator('.template-card', { hasText: 'Night circles' }).click();
  await expect.poll(() => page.locator('.canvas .el-image').first().evaluate((e) => (e as HTMLElement).style.clipPath)).toContain('path(');
  await expect(page.locator('.canvas .el-shape')).toHaveCount(3);
  await page.locator('.inspector .section-cards').getByRole('tab', { name: 'Elements' }).click();
  await page.locator('.inspector .binder-tabs').getByRole('tab', { name: 'Shapes' }).click();
  await page.locator('.palette .seg button', { hasText: 'Icons' }).click();
  await page.locator('.palette [aria-label="Add Heart"]').click();
  await expect(page.locator('.canvas .el-shape svg path')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect(page.locator('.save')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Export PDF' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Export PDF' }).click();
  await expect(page.locator('.export-result').first()).toContainText('Poster · Verified', { timeout: 60_000 });
  await expect(page.locator('.export-result').first()).toContainText('1 of 1 page');
});
