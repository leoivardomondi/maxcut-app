const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
app.commandLine.appendSwitch('disable-gpu');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1600, height: 960,
    webPreferences: { partition: 'board-search-' + Date.now() } });
  const js = code => win.webContents.executeJavaScript(code);
  const wait = async code => {
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      if (await js(code)) return;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error('Timed out: ' + code + '\n' + await js('document.body.innerText.slice(-1200)'));
  };
  try {
    if (process.env.MAXCUT_PACKAGED_TEST_URL) {
      await win.loadURL(new URL('manifest.webmanifest', process.env.MAXCUT_PACKAGED_TEST_URL).href);
      const job = fs.readFileSync('output/Smart Class - Optimize From Inputs.mc3', 'utf8');
      await js(`sessionStorage.setItem('maxcut_window_project', ${JSON.stringify(job)});
        sessionStorage.setItem('maxcut_window_initialized', 'true');
        sessionStorage.setItem('maxcut_active_tab', 'layout');`);
      await win.loadURL(process.env.MAXCUT_PACKAGED_TEST_URL);
      await wait(`sessionStorage.getItem('maxcut_active_tab') === 'input'`);
      assert.equal(await js("!!document.querySelector('[role=status]')"), false);
      await js("document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'F5', bubbles:true, cancelable:true}))");
      await wait(`[...document.querySelectorAll('[role="status"]')].some(el => el.textContent.includes('Processing…'))
        && !document.body.textContent.includes('Total Quantity of Sheets')`);
      await wait("document.body.textContent.includes('Total Panels : 375')");
      console.log('Packaged job opened with 375 panels');
      assert.equal(await js(`[...document.querySelectorAll('aside .mc-dock-header')].find(element =>
        element.textContent.trim() === 'Total Quantity of Sheets')?.nextElementSibling.textContent.trim()`), '64');
      console.log('PASS: packaged assets found 64 boards using the bundled worker and WASM solver');
      assert.equal(await js("document.body.textContent.includes('Processing…')"), false);
      if (process.env.MAXCUT_VERIFY_LAYOUT_VIEW) {
        const key = (name, ctrlKey = false) => js(`document.body.dispatchEvent(new KeyboardEvent('keydown', {
          key: ${JSON.stringify(name)}, ctrlKey: ${ctrlKey}, bubbles: true, cancelable: true
        }))`);
        const selector = "select:has(option[value='1'])";
        const current = () => js(`document.querySelector(${JSON.stringify(selector)}).value`);
        const first = await current();
        await key('ArrowRight');
        await wait(`document.querySelector(${JSON.stringify(selector)}).value === '${Number(first) + 1}'`);
        await key('ArrowLeft');
        await wait(`document.querySelector(${JSON.stringify(selector)}).value === '${first}'`);
        for (const [n, tab] of [[1, 'job_details'], [2, 'input'], [3, 'layout'], [4, 'summary']]) {
          await key(String(n), true);
          await wait(`sessionStorage.getItem('maxcut_active_tab') === ${JSON.stringify(tab)}`);
        }
        await key('3', true);
        await wait("!!document.querySelector('[data-sheet-outline]')");
        await js(`(() => { const s = document.querySelector(${JSON.stringify(selector)});
          s.value = [...s.options].find(option => option.textContent.includes('Summer Oak')).value;
          s.dispatchEvent(new Event('change', {bubbles:true})); })()`);
        await wait("document.querySelector('[aria-label=\"Grain runs vertically\"]')?.textContent.trim() === 'Grain'");
        const fraction = await js(`(() => {
          const rect = document.querySelector('[data-sheet-outline]');
          return rect.getBoundingClientRect().height / rect.closest('svg').parentElement.clientHeight;
        })()`);
        assert.ok(fraction >= 0.82 && fraction <= 0.89, `Unexpected default sheet fraction ${fraction}`);
        await js("document.querySelector('[title=\"Toggle Keyboard Shortcuts\"]').click()");
        await wait("['Ctrl+P','Left Arrow','Right Arrow'].every(label => document.body.textContent.includes(label))");
        win.webContents.invalidate();
        await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        fs.writeFileSync(process.env.MAXCUT_VERIFY_LAYOUT_VIEW, (await win.webContents.capturePage()).toPNG());
        await key('p', true);
        await wait("!![...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Print Preview')");
        console.log(`PASS: shortcuts, grain text, and default sheet height (${Math.round(fraction * 100)}% of canvas)`);
      }
      win.destroy();
      app.quit();
      return;
    }
    await win.loadURL('http://127.0.0.1:5179/scripts/regression-ui.html');
    await wait('!!window.testStore');
    await js(`testStore.setSettings(previous => ({
      ...previous, lockedSheetIds: ['previous-job'],
      manualPlacementOverrides: { 'previous-panel': { x: 0, y: 0, rotated: false } },
    }))`);
    await wait("testStore.settings.lockedSheetIds?.[0] === 'previous-job'");
    assert.equal((await js(`testStore.importProjectJson(JSON.stringify({
      ...testFixture, settings: {
        ...testFixture.settings, lockedSheetIds: undefined, manualPlacementOverrides: undefined,
      },
    }))`)).ok, true);
    await wait("testStore.panels.length > 0 && testStore.activeTab === 'input'");
    assert.equal(await js('testStore.settings.lockedSheetIds.length'), 0);
    assert.equal(await js('Object.keys(testStore.settings.manualPlacementOverrides).length'), 0);
    assert.equal(await js('testStore.isOptimizing'), false);
    await js('testStore.reOptimize()');
    await wait('testStore.isOptimizing');
    assert.equal(await js('testStore.optimizationResult.sheets.length'), 0);
    await wait('!testStore.isOptimizing');
    assert.equal(await js('testStore.optimizationResult.totalPartsPlaced'), 375);
    assert.equal(await js('testStore.optimizationResult.totalPhysicalSheets'), 64);
    assert.equal(await js('testStore.optimizationResult.usesReferenceLayouts'), false);
    assert.equal(await js('testStore.activeTab'), 'layout');
    console.log('PASS: app found 64 boards from the 375 inputs with the background solver');
    await js('testStore.setSettings(previous => ({ ...previous, optimizationSeed: 123 }))');
    await wait("testStore.isOptimizing && testStore.activeTab === 'input'");
    assert.equal(await js('testStore.optimizationResult.sheets.length'), 0);
    await js('testStore.setPanels(panels => [{ ...panels[0], quantity: 1, enabled: true }])');
    await wait("!testStore.isOptimizing && testStore.activeTab === 'layout'");
    assert.equal(await js('testStore.optimizationResult.totalPartsPlaced'), 1);
    await js('testStore.setPanels([])');
    await wait('!testStore.isOptimizing');
    assert.equal(await js('testStore.optimizationResult.totalPartsPlaced'), 0);
    console.log('PASS: settings and cutting list edits start a fresh search and discard stale results');
    win.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
