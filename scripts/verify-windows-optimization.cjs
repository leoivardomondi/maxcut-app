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
    function evaluate(expression) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const onMessage = event => {
          const message = JSON.parse(event.data);
          if (message.id !== id) return;
          socket.removeEventListener('message', onMessage);
          if (message.error || message.result.exceptionDetails) {
            reject(new Error(JSON.stringify(message.error || message.result.exceptionDetails)));
          } else resolve(message.result.result.value);
        };
        socket.addEventListener('message', onMessage);
        socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
      });
    }
    await wait(() => evaluate(`location.origin === 'https://maxcut.local' &&
      JSON.parse(sessionStorage.getItem('maxcut_window_project') || '{}')
        .panels?.reduce((total, panel) => total + panel.quantity, 0) === 375`).catch(() => false), 'job inputs');
    assert.equal(await evaluate("sessionStorage.getItem('maxcut_active_tab')"), 'input');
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
  } finally {
    socket?.close();
    desktop.kill();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
