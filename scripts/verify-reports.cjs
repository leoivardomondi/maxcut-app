const {app, BrowserWindow} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const referenceProject = process.env.MAXCUT_REPORT_PROJECT;
const out = path.resolve(referenceProject ? 'artifacts/edging-review' : 'artifacts/regression');
fs.mkdirSync(out,{recursive:true});
app.commandLine.appendSwitch('disable-gpu');
const pause = ms => new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
  const win = new BrowserWindow({show:false,width:1400,height:1000,webPreferences:{partition:'maxcut-regression-'+Date.now()}});
  const js = code => win.webContents.executeJavaScript(code);
  const wait = async code => {for(let i=0;i<100;i++){if(await js(code))return;await pause(100);}throw Error('Timed out: '+code);};
  const clickText = async text => {await js(`(()=>{const el=[...document.querySelectorAll('button,span')].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!el)throw Error('Missing '+${JSON.stringify(text)});el.click()})()`);await pause(100);};
  try {
    await win.loadURL('http://127.0.0.1:5179/scripts/regression-ui.html');
    await wait('!!window.testStore');
    const project = referenceProject ? fs.readFileSync(referenceProject, 'utf8') : await js('JSON.stringify(testFixture)');
    const imported = await js(`testStore.importProjectJson(${JSON.stringify(project)});`);
    assert.equal(imported.ok, true, imported.error);
    await js('testStore.reOptimize()');
    await wait('testStore.optimizationResult.totalPartsPlaced===375');
    const expected=await js('testStore.optimizationResult.sheets.length');
    if (referenceProject) {
      const layouts = JSON.parse(project).settings.referenceLayouts;
      const actual = await js('testStore.optimizationResult.sheets.map(s => ({ materialId:s.materialId, repeatCount:s.repeatCount, parts:s.parts.map(p => ({x:p.x,y:p.y,rotated:p.rotated})) }))');
      assert.deepEqual(actual, layouts.map(s => ({ materialId:s.materialId, repeatCount:s.repeatCount,
        parts:s.parts.map(({x,y,rotated}) => ({x,y,rotated})) })));
      await js("showTestView('layout')");
      await wait("document.body.textContent.includes('Compare arrangements')");
      await clickText('Compare arrangements');
      await wait("document.querySelector('[aria-label=\"Compare sheet arrangements\"] tfoot')?.textContent.includes('Total65641')");
      console.log('Comparison shows 65 optimizer sheets and 64 reference sheets');
      await clickText('Close');
      await js("showTestView('')");
    }
    console.log('Fixture layouts:',expected);
    await js('showReport(true)'); await pause(100);
    for(const report of referenceProject ? ['Job Layout'] : ['Job Layout','Job Layout 2','Job Layout Simplified','Job Layout With Barcode (MaxCut Business Edition)','Current Layout','Job Layout (No Occurrence Grouping)']){
      await clickText(report); await clickText('Print Preview');
      await wait(`!!document.querySelector('iframe[title="MaxCut Print Preview"]')`);
      const html=await js(`document.querySelector('iframe[title="MaxCut Print Preview"]').srcdoc`);
      const file=path.join(out,report.replace(/[^a-zA-Z0-9]+/g,'-'));
      fs.writeFileSync(file+'.html',html);
      const pdfWin=new BrowserWindow({show:false,width:900,height:1200});
      await pdfWin.loadFile(file+'.html');
      await pdfWin.webContents.executeJavaScript('document.fonts.ready');
      const bounds=await pdfWin.webContents.executeJavaScript(`([...document.querySelectorAll('.mc-layout-page')].map(p=>{const r=p.getBoundingClientRect();const footer=p.lastElementChild.getBoundingClientRect();return {height:r.height,footerBottom:footer.bottom-r.top,overflow:[...p.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().bottom>r.bottom+1).length}}))`);
      assert.ok(bounds.every(p=>p.overflow===0),'No report content may extend beyond its page: '+report+JSON.stringify(bounds.filter(p=>p.overflow)));
      fs.writeFileSync(file+'.pdf',await pdfWin.webContents.printToPDF({preferCSSPageSize:true,printBackground:true}));
      console.log('PDF:',report,bounds.length,'layouts, no overflowing elements');
      pdfWin.destroy();
      // The reference run has only one report. The saved artifact can also
      // trigger a Vite reload, so there is no preview to close for the next run.
      if (!referenceProject) await clickText('Close Preview');
    }
    fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed:true,expectedLayouts:expected},null,2));
    win.destroy(); app.quit();
  }catch(error){console.error(error);fs.writeFileSync(path.join(out,'failure.png'),(await win.webContents.capturePage()).toPNG());app.exit(1);}
});
