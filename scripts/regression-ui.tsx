import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ProjectProvider, useProjectStore } from '../src/store/useProjectStore';
import { ReportPrintModal } from '../src/components/ReportPrintModal';
import { SheetLayoutTab } from '../src/components/SheetLayoutTab';
import { MassChangesModal } from '../src/components/MassChangesModal';
import { GrainMatchGroupsModal } from '../src/components/GrainMatchGroupsModal';
import { parseMc3File } from '../src/core/maxcutProjectFile';
import fixture from '../src/core/__tests__/fixtures/smart-class-375.json';
import '../src/index.css';
function Harness() {
  const store = useProjectStore();
  const [report, showReport] = useState(false);
  const [view, showTestView] = useState('');
  Object.assign(window, {testStore:store, testFixture:fixture, showReport, showTestView, parseMc3File});
  return <>
    {report && <ReportPrintModal mode="reports" onClose={() => showReport(false)} />}
    {view === 'layout' && <SheetLayoutTab selectedSheetIndex={0} zoom={1} rotateLayout={false} flipLayout={false} onOpenMaxCutSettings={() => {}} />}
    {view === 'mass-rotation' && <MassChangesModal isOpen onClose={() => showTestView('')} panels={store.panels} setPanels={store.setPanels} materials={store.materials} edgingMaterials={store.edgingMaterials} unit={store.unit} initialSection="Panel Rotation" />}
    {view === 'grain-group' && <GrainMatchGroupsModal isOpen onClose={() => showTestView('')} panels={store.panels} setPanels={store.setPanels} editingGroupName="Doors" />}
  </>;
}
createRoot(document.getElementById('root')!).render(<ProjectProvider><Harness /></ProjectProvider>);
