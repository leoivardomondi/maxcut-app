// Run against a local Vite server. Uses an isolated in-memory browser profile.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
app.commandLine.appendSwitch('disable-gpu');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1400, height: 1000,
    webPreferences: { partition: `optimization-regression-${Date.now()}` } });
  const js = code => win.webContents.executeJavaScript(code);
  const wait = async code => {
    for (let i = 0; i < 100; i++) {
      if (await js(code)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out: ${code}`);
  };
  const click = text => js(`(() => {
    const el = [...document.querySelectorAll('button,label')].find(e => e.textContent.trim() === ${JSON.stringify(text)});
    if (!el) throw Error('Missing control: ' + ${JSON.stringify(text)});
    el.click();
  })()`);
  try {
    await win.loadURL((process.env.MAXCUT_TEST_URL || 'http://127.0.0.1:5179') + '/scripts/regression-ui.html');
    await wait('!!window.testStore');
    await js(`testStore.setPanels([]); testStore.setGroups([]); testStore.setGrainMatchGroups([]);
      testStore.setMaterials([{...testFixture.materials[0], id:'test', name:'Test Board',
        length:10,width:5,kerf:0.1,trimTop:0,trimBottom:0,trimLeft:0,trimRight:0,hasGrain:false}]);
      testStore.setSettings(s=>({...s,engine:'packing_solver',optimizationSeed:123,manualPlacementOverrides:{},lockedSheetIds:[]}));
      window.part={id:'part',name:'Test Part',groupTag:'',materialId:'test',length:4,width:8,
        quantity:1,enabled:true,grain:'none',rotationMode:'allow_when_no_grain',edging:{}};
      testStore.setPanels([part]); showTestView('layout');`);
    await wait('testStore.optimizationResult.totalPartsPlaced===1');
    await wait('document.body.textContent.includes("Total Panels : 1")');
    await js('testStore.setMaterials(ms=>ms.map(m=>({...m,hasGrain:true})))');
    await wait('testStore.optimizationResult.totalPartsPlaced===0');
    await wait('document.body.textContent.includes("Unplaced Parts")');
    await js(`testStore.setPanels(ps=>ps.map(p=>({...p,rotationMode:'always_allow'})))`);
    await wait('testStore.optimizationResult.totalPartsPlaced===1');
    await wait('document.body.textContent.includes("Total Panels : 1")');
    console.log('PASS material grain and rotation edits update the rendered layout');

    await js('testStore.setPanels(ps=>ps.map(p=>({...p,quantity:3})))');
    await wait('testStore.optimizationResult.totalPartsPlaced===3');
    await wait('document.body.textContent.includes("Total Panels : 3")');
    await js('testStore.setPanels(ps=>ps.map(p=>({...p,length:20})))');
    await wait('testStore.optimizationResult.totalPartsPlaced===0');
    await js('testStore.undo()');
    await wait('testStore.optimizationResult.totalPartsPlaced===3');
    await js('testStore.redo()');
    await wait('testStore.optimizationResult.totalPartsPlaced===0');
    await js('testStore.setPanels([{...part,length:4,width:2,enabled:false}])');
    await wait('testStore.optimizationResult.unplacedParts.length===0');
    assert.equal(await js('testStore.optimizationResult.totalPartsPlaced'),0);
    await js('testStore.setPanels(ps=>ps.map(p=>({...p,enabled:true})))');
    await wait('testStore.optimizationResult.totalPartsPlaced===1');
    await js(`testStore.setPanels(ps=>[...ps,{...ps[0],id:'second'}])`);
    await wait('testStore.optimizationResult.totalPartsPlaced===2');
    await js(`testStore.setPanels(ps=>ps.filter(p=>p.id!=='second'))`);
    await wait('testStore.optimizationResult.totalPartsPlaced===1');
    await js('testStore.setSettings(s=>({...s,optimizationSeed:456}))');
    await wait('testStore.optimizationResult.seedUsed===456');
    await js('window.previous=testStore.optimizationResult; testStore.reOptimize()');
    await wait('testStore.optimizationResult!==previous');
    console.log('PASS quantity, size, enable, add/delete, undo/redo, settings and forced rerun');

    await js(`testStore.setPanels([{...part,rotationMode:'always_allow'}]); showTestView('mass-rotation')`);
    await wait(`!!document.querySelector('input[name="grain"]')`);
    await click('Grain along Length (Default)'); await click('Apply');
    await wait('testStore.optimizationResult.totalPartsPlaced===0');
    assert.equal(await js('testStore.panels[0].rotationMode'),'never_rotate');
    await js(`showTestView('mass-rotation')`);
    await wait(`!!document.querySelector('input[name="grain"]')`);
    await click('Grain along Width'); await click('Apply');
    await wait('testStore.optimizationResult.totalPartsPlaced===1');
    assert.equal(await js('testStore.panels[0].rotationMode'),'force_rotated');
    console.log('PASS mass grain controls replace the previous rotation rule');

    await js(`testStore.setPanels(['a','b'].map((id,i)=>({...part,id,length:3,width:2,
      grain:'length',rotationMode:'never_rotate',grainMatchGroup:'Doors',grainMatchPosition:i?'1B':'1A'})));
      testStore.setGrainMatchGroups([{name:'Doors',stripOrientation:'along_length'}]);
      showTestView('grain-group');`);
    await wait('testStore.optimizationResult.totalPartsPlaced===2');
    const delta = () => js(`(() => { const ps=testStore.optimizationResult.sheets[0].parts;
      const a=ps.find(p=>p.panelId==='a'), b=ps.find(p=>p.panelId==='b');
      return {x:b.x-a.x,y:b.y-a.y,rotated:a.rotated}; })()`);
    assert.deepEqual(await delta(), {x:3.1,y:0,rotated:false});
    await js(`(() => { const el=[...document.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='along_width'));
      el.value='along_width'; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await wait(`testStore.grainMatchGroups[0].stripOrientation==='along_width'`);
    assert.deepEqual(await delta(), {x:0,y:2.1,rotated:false});
    await click('Width Grain');
    await wait('testStore.optimizationResult.sheets[0].parts.every(p=>p.rotated)');
    await click('Length Grain');
    await wait('testStore.optimizationResult.sheets[0].parts.every(p=>!p.rotated)');
    console.log('PASS grain group orientation and grain buttons update actual placements');
    win.destroy(); app.quit();
  } catch (error) { console.error(error); app.exit(1); }
});
