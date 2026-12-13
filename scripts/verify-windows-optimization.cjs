const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { mkdtempSync } = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function main() {
  const executable = path.resolve(process.argv[2]);
  const project = path.resolve(process.argv[3] || 'output/Smart Class - Optimize From Inputs.mc3');
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const profile = mkdtempSync(path.resolve('artifacts/windows-optimization-'));
  const desktop = spawn(executable, [project], {
    cwd: path.dirname(executable),
    windowsHide: true,
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port,
    },
  });
  let socket;
  try {
    const wait = async (read, label, ms = 45000) => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        const result = await read();
        if (result) return result;
        await delay(100);
      }
      throw new Error('Timed out waiting for ' + label);
    };
    const target = await wait(async () => {
      try {
        const response = await fetch('http://127.0.0.1:' + port + '/json/list');
        return (await response.json()).find(page => page.url.startsWith('https://maxcut.local/'));
      } catch { return undefined; }
    }, 'Windows WebView');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let nextId = 0;
    function request(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const onMessage = event => {
          const message = JSON.parse(event.data);
          if (message.id !== id) return;
          socket.removeEventListener('message', onMessage);
          if (message.error || message.result.exceptionDetails) {
            reject(new Error(JSON.stringify(message.error || message.result.exceptionDetails)));
          } else resolve(message.result);
        };
        socket.addEventListener('message', onMessage);
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    async function evaluate(expression) {
      return (await request('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    }
    if (process.env.MAXCUT_TEST_MISSING_MATERIALS === '1') {
      const modal = "document.querySelector('[aria-label=\"Missing Materials\"]')";
      await wait(() => evaluate(`!!${modal}`), 'missing materials prompt');
      const click = label => evaluate(`[...${modal}.querySelectorAll('button')].find(button =>
        button.textContent.trim() === ${JSON.stringify(label)}).click()`);
      assert.ok(await evaluate(`${modal}.querySelectorAll('tbody tr').length > 0`));
      await click('Update');
      await wait(() => evaluate(`${modal}.querySelector('[role=alert]')?.textContent.includes('replacement')`),
        'replacement validation');
      await click('Cancel');
      await wait(() => evaluate(`!${modal}`), 'missing materials prompt dismissal');
      console.log('Verified the missing materials prompt, replacement validation, and cancellation');
      return;
    }
    if (process.env.MAXCUT_TEST_ORIGINAL_IMPORT === '1') {
      const fileMenu = "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'File')";
      await wait(() => evaluate(`!!(${fileMenu})`), 'File menu');
      await evaluate(`(${fileMenu}).click()`);
      await evaluate(`[...document.querySelectorAll('button')].find(button =>
        button.querySelector('span')?.textContent.trim() === 'Backup').dispatchEvent(new MouseEvent('mouseover', {bubbles:true}))`);
      await evaluate(`[...document.querySelectorAll('button')].find(button =>
        button.textContent.includes('Import from Original MaxCut')).click()`);
      const modal = "document.querySelector('[data-original-maxcut-import]')";
      await wait(() => evaluate(`!!${modal}?.querySelector('dl') || !!${modal}?.querySelector('[role=alert]')`), 'original MaxCut preview');
      assert.equal(await evaluate(`${modal}.querySelector('[role=alert]')?.textContent || ''`), '');
      const counts = await evaluate(`[...${modal}.querySelectorAll('dd')].map(entry => Number(entry.textContent))`);
      console.log('Detected original catalog counts (sheets, edging, hardware, labour, customers, library):', counts);
      assert.ok(counts[0] > 0 && counts[1] > 0 && counts[5] > 0);
      await evaluate(`[...${modal}.querySelectorAll('button')].find(button => button.textContent === 'Import').click()`);
      const state = "JSON.parse(sessionStorage.getItem('maxcut_window_project') || '{}')";
      await wait(() => evaluate(`!${modal} && ${state}.materials?.some(material =>
        material.name === 'White Example Board' && Math.abs(material.length * 25.4 - 2750) < 0.01 &&
        Math.abs(material.kerf * 25.4 - 3.5) < 0.01 && Math.abs(material.trimTop * 25.4 - 4) < 0.01)`),
      'imported original sheet with matching dimensions, kerf and trim');
      console.log('Verified original MaxCut import writes converted catalog data to the isolated destination profile');
      return;
    }
    await wait(() => evaluate(`location.origin === 'https://maxcut.local' &&
      JSON.parse(sessionStorage.getItem('maxcut_window_project') || '{}')
        .panels?.reduce((total, panel) => total + panel.quantity, 0) === 375`).catch(() => false), 'job inputs');
    assert.equal(await evaluate("sessionStorage.getItem('maxcut_active_tab')"), 'input');
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'1', ctrlKey:true, bubbles:true, cancelable:true}))`);
    const jobLabels = "document.querySelectorAll('label[for^=\"job-details-\"]')";
    await wait(() => evaluate(`${jobLabels}.length === 21`), 'Job Details fields');
    for (const [width, deviceScaleFactor] of [[1280, 1], [900, 1.5], [480, 2]]) {
      await request('Emulation.setDeviceMetricsOverride', { width, height: 820, deviceScaleFactor, mobile: false });
      const fields = await evaluate(`[...${jobLabels}].map(label => {
        const labelBounds = label.getBoundingClientRect();
        const inputBounds = label.control.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(label);
        const textBounds = text.getBoundingClientRect();
        const oneLine = [...text.getClientRects()].every(rect => Math.abs(rect.top - textBounds.top) < 1);
        return { name: label.textContent, aligned: oneLine &&
          textBounds.left >= labelBounds.left - 1 && textBounds.right <= inputBounds.left + 1 &&
          Math.abs((labelBounds.top + labelBounds.bottom) - (inputBounds.top + inputBounds.bottom)) < 2 &&
          inputBounds.width > 100 && inputBounds.right <= innerWidth };
      })`);
      assert.deepEqual(fields.filter(field => !field.aligned), [], `single-line job fields at ${width}px and ${deviceScaleFactor * 100}% scaling`);
    }
    await request('Emulation.clearDeviceMetricsOverride');
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'2', ctrlKey:true, bubbles:true, cancelable:true}))`);
    await wait(() => evaluate("sessionStorage.getItem('maxcut_active_tab') === 'input'"), 'return to Input Items');
    console.log('Verified all 21 Job Details labels and fields at 100%, 150%, and 200% scaling');
    const massIcon = 'img[src="/icons/maxcut/sml_button_mass_change.png"]';
    const massRibbon = `document.querySelector('button.mc-ribbon-btn:has(${massIcon})')`;
    await wait(() => evaluate(`${massRibbon}?.querySelector('img')?.naturalWidth > 0`), 'Mass Changes ribbon icon');
    await evaluate(`${massRibbon}.click()`);
    const massDialog = "[...document.querySelectorAll('h2')].find(heading => heading.textContent.trim() === 'Mass Changes')";
    await wait(() => evaluate(`!!(${massDialog})`), 'Mass Changes action');
    await evaluate(`(${massDialog}).closest('.fixed').querySelector('button').click()`);
    await wait(() => evaluate(`!(${massDialog})`), 'Mass Changes dialog closed');
    const editMenu = "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Edit' && !button.classList.contains('mc-ribbon-btn'))";
    await evaluate(`${editMenu}.click()`);
    await wait(() => evaluate(`!![...document.querySelectorAll('button')].find(button =>
      button.textContent.includes('Mass Changes') && button.textContent.includes('Ctrl+Shift+M') &&
      !button.classList.contains('mc-ribbon-btn') && button.querySelector(${JSON.stringify(massIcon)})?.naturalWidth > 0)`), 'Edit menu Mass Changes icon');
    await evaluate(`${editMenu}.click()`);
    await evaluate(`[...document.querySelectorAll('img[src="/icons/maxcut/panel.png"]')]
      .find(img => img.classList.contains('w-[15px]'))?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 250 }))`);
    await wait(() => evaluate(`!![...document.querySelectorAll('button')].find(button =>
      [...button.querySelectorAll('span')].some(label => label.textContent.trim() === 'Mass Change') &&
      button.querySelector(${JSON.stringify(massIcon)})?.naturalWidth > 0)`), 'right-click Mass Change icon');
    await evaluate(`document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
    console.log('Verified the shared Mass Changes icon in the ribbon, Edit menu, and panel context menu');
    const forceFallback = process.env.MAXCUT_TEST_WORKER_FAILURE === '1';
    await evaluate(`(() => {
      window.optimizationProbe = [];
      window.Worker = class extends Worker {
        constructor(url, options) {
          super(url, options);
          if (${forceFallback}) {
            this.terminate();
            optimizationProbe.push('Simulated worker startup failure');
            throw new Error('Simulated worker startup failure');
          }
          optimizationProbe.push(String(url));
          this.addEventListener('error', event => optimizationProbe.push(event.message || 'Worker load error'));
          this.addEventListener('message', event => optimizationProbe.push(event.data?.totalPhysicalSheets ?? null));
        }
      };
      document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'F5', bubbles:true, cancelable:true}));
    })()`);
    await wait(() => evaluate(`document.body.textContent.includes('Total Panels : 375')`), 'optimized layouts');
    const sheets = await evaluate(`[...document.querySelectorAll('aside .mc-dock-header')]
      .find(element => element.textContent.trim() === 'Total Quantity of Sheets')
      ?.nextElementSibling.textContent.trim()`);
    console.log('Windows WebView result:', sheets, 'sheets, worker events:', await evaluate('optimizationProbe'));
    assert.equal(sheets, '64');
    const nav = "document.querySelector('nav[aria-label=\"Layout navigation\"]')";
    const bounds = await evaluate(`(() => {
      const [previous, next] = ${nav}.querySelectorAll('button');
      const left = previous.getBoundingClientRect();
      const right = next.getBoundingClientRect();
      const sheet = document.querySelector('[data-sheet-outline]').getBoundingClientRect();
      return { large: left.width > 40 && right.width > 40, split: left.right < sheet.left && right.left > sheet.right };
    })()`);
    assert.deepEqual(bounds, { large: true, split: true });
    assert.equal(await evaluate(`${nav}.querySelector('button:first-child').disabled`), true);
    await evaluate(`${nav}.querySelector('button:last-child').click()`);
    await wait(() => evaluate(`!${nav}.querySelector('button:first-child').disabled`), 'next layout');
    await evaluate(`${nav}.querySelector('button:first-child').click()`);
    await wait(() => evaluate(`${nav}.querySelector('button:first-child').disabled`), 'first layout');
    console.log('Verified larger navigation buttons on opposite sides of the sheet');

    await evaluate(`[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Last').click()`);
    await wait(() => evaluate(`${nav}?.querySelector('button:last-child').disabled`), 'last layout');
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'F5', bubbles:true, cancelable:true}))`);
    await wait(() => evaluate(`${nav}?.querySelector('button:first-child').disabled &&
      !${nav}?.querySelector('button:last-child').disabled`), 'first layout after re-optimization');
    console.log('Verified optimization returns from the last layout to the first');
    const layoutSelect = "document.querySelector('select:has(option[value=\"1\"])')";
    for (const [material, dash] of [
      ['Dark Grey Particle', '3 3'], ['Moonlight', '1 1'], ['Summer Oak MDF', '5 2 1 2 1 2'],
    ]) {
      await evaluate(`(() => {
        const select = ${layoutSelect};
        select.value = [...select.options].find(option => option.textContent.includes(${JSON.stringify(material)})).value;
        select.dispatchEvent(new Event('change', {bubbles:true}));
      })()`);
      const expected = JSON.stringify(dash);
      await wait(() => evaluate(
        `document.querySelector('[data-layout-canvas] svg[viewBox="0 0 150 6"] line')
          ?.getAttribute('stroke-dasharray') === ${expected}`), material + ' edging legend');
    }
    await evaluate(`(() => {
      const select = ${layoutSelect};
      select.value = '0';
      select.dispatchEvent(new Event('change', {bubbles:true}));
    })()`);
    await wait(() => evaluate(`${nav}?.querySelector('button:first-child').disabled &&
      !document.querySelector('[data-layout-canvas] svg[viewBox="0 0 150 6"]')`), 'unedged Backer layout');
    console.log('Verified material-specific edging patterns across all four Smart Class materials');

    await evaluate(`document.querySelector('[data-sheet-diagram] g:has(> rect[fill])')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
    const trigger = "document.querySelector('button[aria-label=\"Panel actions\"]')";
    await wait(() => evaluate(`!!${trigger}`), 'selected panel actions button');
    await evaluate(`${trigger}.click()`);
    const menu = "document.querySelector('[data-layout-panel-menu]')";
    assert.equal(await evaluate(`['Go to Panel Input Item', 'Edit Panel', 'Panel Rotation',
      'Panel Edging Thickness', 'Edit Sheet Material', 'Export Layouts']
      .every(action => ${menu}?.textContent.includes(action))`), true);
    await evaluate(`[...${menu}.querySelectorAll('button')]
      .find(button => button.textContent.trim() === 'Panel Edging Thickness').click()`);
    assert.equal(await evaluate(`${menu}.textContent.includes('Use job default')`), true);
    await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true, cancelable:true}))`);
    await wait(() => evaluate(`!${menu}`), 'panel actions dismissed');

    const diagramWidth = "document.querySelector('[data-sheet-diagram]').getBoundingClientRect().width";
    const initialWidth = await evaluate(diagramWidth);
    const wheel = (deltaY, ctrlKey) => evaluate(`document.querySelector('[data-layout-canvas]')
      .dispatchEvent(new WheelEvent('wheel', {deltaY: ${deltaY}, ctrlKey: ${ctrlKey}, bubbles: true, cancelable: true}))`);
    assert.equal(await wheel(-100, false), true);
    assert.equal(await evaluate(diagramWidth), initialWidth);
    assert.equal(await wheel(-100, true), false);
    await wait(() => evaluate(`${diagramWidth} > ${initialWidth}`), 'Ctrl-wheel zoom in');
    assert.equal(await wheel(100, true), false);
    await wait(() => evaluate(`Math.abs(${diagramWidth} - ${initialWidth}) < 1`), 'Ctrl-wheel zoom out');
    console.log('Verified selected-panel actions, popup dismissal, and Ctrl-wheel zoom on the layout');
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'p', ctrlKey:true, bubbles:true, cancelable:true}))`);
    const reports = "document.querySelector('[data-report-picker]')";
    await wait(() => evaluate(`!!${reports}`), 'report picker');
    const reportBounds = `(() => {
      const rect = ${reports}.getBoundingClientRect();
      const list = ${reports}.querySelector('[data-report-list]');
      const scale = devicePixelRatio;
      const pixelFont = element => parseFloat(getComputedStyle(element).fontSize) * scale * Number(getComputedStyle(${reports}).zoom);
      const row = list.firstElementChild;
      const tab = ${reports}.querySelector('button[aria-pressed]');
      const button = ${reports}.querySelector('[data-report-output-buttons] button');
      const title = ${reports}.querySelector('h2');
      return { size: Math.abs(rect.width * scale - Math.min(956, (innerWidth - 32) * scale)) < 2 &&
        Math.abs(rect.height * scale - Math.min(716, (innerHeight - 32) * scale)) < 2,
        row: Math.abs(row.getBoundingClientRect().height * scale - 30) < 1,
        controls: pixelFont(row) >= 17.5 && pixelFont(tab) >= 17.5 && pixelFont(button) >= 16.5 &&
          pixelFont(title) >= 30 && tab.getBoundingClientRect().height * scale >= 39 &&
          button.getBoundingClientRect().width * scale >= 111 && button.getBoundingClientRect().height * scale >= 35,
        scrollable: list.scrollHeight > list.clientHeight, measured: [scale, rect.width, rect.height,
          innerWidth, innerHeight, getComputedStyle(${reports}).zoom, row.getBoundingClientRect().height,
          pixelFont(row), pixelFont(tab), pixelFont(button), pixelFont(title), button.getBoundingClientRect().height * scale] };
    })()`;
    for (const deviceScaleFactor of [1, 1.5]) {
      await request('Emulation.setDeviceMetricsOverride', { width: deviceScaleFactor === 1 ? 1290 : 1280,
        height: 820, deviceScaleFactor, mobile: false });
      await wait(async () => {
        const actual = await evaluate(reportBounds);
        return actual.size && actual.row && actual.controls && actual.scrollable;
      }, `physical report, text, and control sizes at ${deviceScaleFactor * 100}% scale`, 3000).catch(async error => {
        throw new Error(error.message + ': ' + JSON.stringify(await evaluate(reportBounds)));
      });
      await evaluate(`(() => {
        const list = ${reports}.querySelector('[data-report-list]');
        list.scrollTop = list.scrollHeight;
      })()`);
      await wait(() => evaluate(`(() => {
        const list = ${reports}.querySelector('[data-report-list]');
        const top = list.getBoundingClientRect().top + list.clientTop * Number(getComputedStyle(${reports}).zoom);
        const row = [...list.children].map(child => child.getBoundingClientRect()).find(rect => rect.bottom > top + 1);
        return list.scrollTop > 0 && !!row && Math.abs(row.top - top) < 2;
      })()`), 'unclipped report row at bottom of list');
    }
    await request('Emulation.clearDeviceMetricsOverride');
    await evaluate(`[...${reports}.querySelectorAll('button')].find(button => button.textContent.trim().startsWith('Batch Print')).click()`);
    await wait(() => evaluate(`${reports}?.querySelector('h2')?.textContent === 'Batch Report Print'`), 'batch report tab');
    await evaluate(`[...${reports}.querySelectorAll('button')].find(button => button.textContent.trim() === 'Single Print').click()`);
    const outputButtons = `${reports}.querySelectorAll('[data-report-output-buttons] button')`;
    assert.deepEqual(await evaluate(`[...${outputButtons}].map(button => button.textContent.trim())`),
      ['Save PDF', 'Print', 'Cancel']);
    const capturePdfRequest = (buttons, index = 0) => evaluate(`(() => {
      const bridge = window.chrome.webview;
      const send = bridge.postMessage;
      window.capturedReport = null;
      bridge.postMessage = function (message) {
        const output = JSON.parse(message);
        if (output.action === 'outputReport') {
          window.capturedReport = output;
          window.pickerOpenAtOutput = !!document.querySelector('[data-report-output-buttons]');
          bridge.postMessage = send;
          // Complete the UI request without opening a viewer or writing a file during the regression suite.
          return send.call(this, JSON.stringify({requestId: output.requestId, action: 'saveFile'}));
        }
        return send.call(this, message);
      };
      ${buttons}[${index}].click();
    })()`);
    const checkOutputClosed = async () => {
      assert.equal(await evaluate('window.pickerOpenAtOutput'), false, 'picker must close before native PDF output');
      const notice = "document.querySelector('[data-report-output-notification]')";
      await wait(() => evaluate(`${notice}?.getAttribute('role') === 'alert'`), 'output error reaches the workspace');
      await evaluate(`${notice}.querySelector('button').click()`);
    };
    await capturePdfRequest(outputButtons);
    await wait(() => evaluate(`window.capturedReport?.content.includes('mc-layout-page')`), 'Job Layout PDF request');
    await checkOutputClosed();
    assert.equal(await evaluate('window.capturedReport.savePdf'), true);
    assert.equal(await evaluate(`!!document.querySelector('iframe[title="MaxCut Print Preview"]')`), false);
    assert.equal(await evaluate(`(() => {
      const html = window.capturedReport.content;
      return ['3 3', '1 1', '5 2 1 2 1 2'].every(dash => html.includes('stroke-dasharray="' + dash + '"'));
    })()`), true);
    assert.equal(await evaluate(`(() => {
      const html = window.capturedReport.content;
      const pages = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.mc-layout-page');
      const diagram = pages[16].querySelector('svg:has(line[data-panel-edging])');
      const rip = [...diagram.querySelectorAll('line[data-saw-cut]')].find(line =>
        Math.abs(Number(line.getAttribute('x1')) * 25.4 - 612) < 0.01 &&
        line.getAttribute('x1') === line.getAttribute('x2'));
      return !!rip && !rip.hasAttribute('stroke-dasharray') &&
        Number(rip.getAttribute('stroke-opacity')) < 1 &&
        [...diagram.querySelectorAll('line[stroke-dasharray]')].every(line => line.hasAttribute('data-panel-edging'));
    })()`), true, 'page 17 rip guide must be visually distinct from the panel edging');
    console.log('Verified report picker size, report list, batch tab, and Job Layout PDF output');
    const openLabels = () => evaluate(`document.querySelector('button.mc-ribbon-btn:has(img[src="/icons/maxcut/label.png"])').click()`);
    await openLabels();
    const labelButtons = "document.querySelectorAll('[data-report-output-buttons] button')";
    await wait(() => evaluate(`${labelButtons}.length === 3`), 'labels picker output buttons');
    assert.deepEqual(await evaluate(`[...${labelButtons}].map(button => button.textContent.trim())`),
      ['Save PDF', 'Print', 'Cancel']);
    for (const deviceScaleFactor of [1, 1.5]) {
      await request('Emulation.setDeviceMetricsOverride', { width: 1240, height: 820, deviceScaleFactor, mobile: false });
      await wait(() => evaluate(`(() => {
        const picker = document.querySelector('[data-print-picker="labels"]');
        const button = picker.querySelector('[data-report-output-buttons] button');
        const row = picker.querySelector('[data-print-list]').firstElementChild;
        const scale = devicePixelRatio * Number(getComputedStyle(picker).zoom);
        return parseFloat(getComputedStyle(row).fontSize) * scale >= 17.5 &&
          parseFloat(getComputedStyle(button).fontSize) * scale >= 16.5 &&
          button.getBoundingClientRect().height * devicePixelRatio >= 35;
      })()`), `label text and control sizes at ${deviceScaleFactor * 100}% scale`);
    }
    await request('Emulation.clearDeviceMetricsOverride');
    await capturePdfRequest(labelButtons);
    await wait(() => evaluate(`window.capturedReport?.content.includes('height:297mm')`), 'A4 label PDF request');
    await checkOutputClosed();
    assert.equal(await evaluate(`new DOMParser().parseFromString(window.capturedReport.content, 'text/html')
      .querySelectorAll('.print-page-break').length`), Math.ceil(375 / 21));
    assert.equal(await evaluate(`!!document.querySelector('iframe[title="MaxCut Print Preview"]')`), false);
    await openLabels();
    await wait(() => evaluate(`${labelButtons}.length === 3`), 'reopened labels picker');
    await capturePdfRequest(labelButtons, 1);
    await wait(() => evaluate('window.capturedReport?.savePdf === false'), 'label PDF viewer request');
    await checkOutputClosed();
    console.log('Verified the report and label pickers close before output and report errors in the workspace');
    await evaluate(`${trigger}.click()`);
    const materialName = await evaluate(`[...${menu}.querySelectorAll('[title]')].at(-1).title`);
    await evaluate(`[...${menu}.querySelectorAll('button')]
      .find(button => button.textContent.trim() === 'Edit Sheet Material').click()`);
    await wait(() => evaluate(`[...document.querySelectorAll('input')]
      .some(input => input.value === ${JSON.stringify(materialName)})`), 'selected sheet material editor');
    console.log('Verified the panel menu opens the selected sheet material for editing');
  } finally {
    socket?.close();
    desktop.kill();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
