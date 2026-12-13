// Open the production preview in a fresh Playwright browser before running.
// playwright-cli -s=<session> --raw run-code --filename=tests/browser-archive-regressions.js
async page => {
  const origin = new URL(page.url()).origin;
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  await page.context().route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const guide = origin + '/x-article-tables';
  const source = page.getByRole('textbox', { name: 'Markdown source', exact: true });
  const preview = page.locator('.rendered-article');
  const create = page.locator('.draft-cta');
  const ready = () => page.locator('.draft-cta:enabled').waitFor();
  const openExample = () => page.getByRole('link', { name: 'Open this example in the editor' }).click();
  const png = color => page.evaluate(color => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 24 });
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, 32, 24);
    return canvas.toDataURL('image/png');
  }, color);
  const importFiles = (markdown, name, images = []) =>
    page.getByLabel('Import Markdown file', { exact: true }).evaluate(async (input, { markdown, name, images }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([markdown], name, { type: 'text/markdown' }));
      for (const { path, data } of images) {
        const file = new File([await (await fetch(data)).blob()], path.split('/').at(-1), { type: 'image/png' });
        Object.defineProperty(file, 'webkitRelativePath', { value: path });
        transfer.items.add(file);
      }
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, { markdown, name, images });
  const opened = name => page.locator('.toast').getByText('Opened ' + name, { exact: false }).waitFor();
  const placements = () => preview.locator('.xp-article').evaluate(async article => Promise.all(
    [...article.children].flatMap((block, index) => [...block.querySelectorAll('img')].map(async image => {
      const bytes = await (await fetch(image.src)).arrayBuffer();
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].join(',');
      return { index, caption: block.querySelector('.preview-image-tools > span')?.textContent, hash };
    })),
  ));

  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(guide);
  await page.locator('caption', { hasText: 'Example preview' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/xstudio-tables-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('caption', { hasText: 'Example preview' }).scrollIntoViewIfNeeded();
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'Guide overflows on mobile');
  await page.screenshot({ path: 'test-results/xstudio-tables-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 920 });
  await openExample();
  await ready();
  await preview.locator('table').getByText('Starter', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Table format' }).selectOption('image');
  await preview.locator('img').waitFor();
  await ready();
  await create.click();
  await page.getByRole('dialog').getByText('Create a draft with all your images').waitFor();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.screenshot({ path: 'test-results/xstudio-tables-editor.png' });

  await source.fill('# Work in progress\n\nKeep this document.');
  await page.waitForFunction(() => document.querySelector('.save-status')?.textContent === 'Saved locally');
  await page.goto(guide);
  await openExample();
  await page.getByRole('dialog').getByText('Load the table example?').waitFor();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  assert((await source.inputValue()).includes('Keep this document.'), 'Guide link overwrote a saved draft');

  const nested = '- Parent\n  wraps here\n  - Child\n    - Grandchild\n- Sibling';
  let flattened;
  for (const [name, markdown] of [['lf.md', nested], ['crlf.md', nested.replaceAll('\n', '\r\n')]]) {
    await importFiles(markdown, name);
    await opened(name);
    await page.getByRole('button', { name: 'Convert to one level' }).click();
    await ready();
    const result = await source.inputValue();
    assert(result.includes('- Parent wraps here\n- Child\n- Grandchild\n- Sibling'), 'List fix lost a list item');
    assert(!flattened || flattened === result, 'LF and CRLF yielded different editor text');
    flattened = result;
  }
  const red = await png('#f00');
  const blue = await png('#00f');
  await importFiles('Claim[^long\r\nlabel].\r\n\r\n![Chart [^b]](photo.png)\r\n\r\n[^long\r\nlabel]: See [^b].\r\n[^b]: In the note.', 'footnotes.md', [
    { path: 'photo.png', data: red },
  ]);
  await opened('footnotes.md');
  await page.getByRole('button', { name: 'Convert to endnotes' }).click();
  await ready();
  const notes = await source.inputValue();
  assert(notes.includes('Claim[1].') && notes.includes('![Chart [2]](photo.png)') && notes.includes('[1] See [2].'), 'Wrapped or chained footnotes were left unresolved');

  await importFiles('![First](one/shared/photo.png)\n\n![Second](two/shared/photo.png)', 'ambiguous.md', [
    { path: 'selected/shared/photo.png', data: red },
  ]);
  await opened('ambiguous.md');
  await page.locator('.toast').getByText(/image paths are ambiguous/).waitFor();
  await page.locator('.preview-alert').getByText(/2 items to resolve/).waitFor();
  assert(await preview.locator('img').count() === 0, 'Same two-level suffix attached one picture twice');

  const imageLine = String.raw`![Chart \[draft\]](assets/chart%2520one.png "A title")`;
  const fence = '~~~md\n' + imageLine + '\n~~~';
  const markdown = ['# Archive check', 'Before `![Literal](assets/chart%2520one.png)`.', imageLine, fence,
    '![Other](assets/chart%20one.png)', 'After.'].join('\n\n');
  await importFiles(markdown, 'archive.md', [
    { path: 'selected/assets/chart%20one.png', data: red },
    { path: 'selected/assets/chart one.png', data: blue },
  ]);
  await opened('archive.md');
  await ready();
  const before = await placements();
  assert(before.length === 2 && before[0].hash !== before[1].hash && before[0].caption === 'Chart [draft]',
    'Wrong initial picture identity or caption');
  await page.evaluate(() => {
    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = blob => {
      if (blob.type === 'application/zip') window.testArchive = blob;
      return createObjectURL(blob);
    };
  });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'More copy and export options' }).click();
  await page.getByRole('button', { name: 'Export ZIP', exact: true }).click();
  assert((await download).suggestedFilename() === 'Archive-check.zip', 'Editor exported a source backup instead of a complete ZIP');
  const archivedSource = await page.getByLabel('Import Markdown file', { exact: true }).evaluate(async input => {
    const zipScript = performance.getEntriesByType('resource').find(entry => /\/jszip\.min-/.test(entry.name));
    const module = await import(zipScript.name);
    const JSZip = Object.values(module).find(value => value?.default?.loadAsync).default;
    const archive = await JSZip.loadAsync(await window.testArchive.arrayBuffer());
    const transfer = new DataTransfer();
    const doc = archive.file(/\.md$/)[0];
    const markdown = await doc.async('string');
    for (const entry of [doc, ...archive.file(/^assets\//)]) {
      const file = new File([await entry.async('arraybuffer')], entry.name.split('/').at(-1),
        { type: entry === doc ? 'text/markdown' : 'image/png' });
      Object.defineProperty(file, 'webkitRelativePath', { value: 'unzipped/' + entry.name });
      transfer.items.add(file);
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return markdown;
  });
  await opened('Archive-check.md');
  await ready();
  assert(archivedSource.includes(fence) && archivedSource.includes('`![Literal](assets/chart%2520one.png)`'), 'Archive changed code literals');
  assert(JSON.stringify(await placements()) === JSON.stringify(before), 'Reimport changed the image count, order, bytes, or caption');
  return { guide: 'desktop and mobile, native and PNG previews, local draft entry and saved-draft protection',
    localPaths: 'same-suffix collision blocked, percent-encoded files kept distinct',
    normalization: 'LF/CRLF import and list fix equal, wrapped and chained footnotes converted',
    archive: 'complete ZIP downloaded and reimported in App; both pictures kept identity, position and caption' };
}
