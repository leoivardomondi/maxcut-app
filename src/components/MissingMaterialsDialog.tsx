import { useState } from 'react';
import { ImportedMaterialReference, materialReferenceKey } from '../core/importMaterialMatching';
import { useProjectStore } from '../store/useProjectStore';
import { MaterialSelectorModal } from './MaterialSelectorModal';
import { MaterialsDialog } from './MaterialsDialog';

export function MissingMaterialsDialog({ references, onUpdate, onCancel }: {
  references: ImportedMaterialReference[];
  onUpdate: (replacements: Record<string, string>) => void;
  onCancel: () => void;
}) {
  const { materials, edgingMaterials } = useProjectStore();
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [selecting, setSelecting] = useState<ImportedMaterialReference | null>(null);
  const [manager, setManager] = useState<'sheets' | 'edging' | null>(null);
  const [error, setError] = useState('');
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/20" role="dialog" aria-modal="true" aria-label="Missing Materials">
    <div style={{width:860,height:645,maxWidth:'96vw',maxHeight:'94vh',fontFamily:'Segoe UI, sans-serif',fontSize:14}} className="flex flex-col rounded-md border border-[#707070] bg-white text-[#111] shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 text-[12px]"><span>▦ &nbsp;Missing Materials</span><button aria-label="Close Missing Materials" className="px-3 hover:bg-red-600 hover:text-white" onClick={onCancel}>✕</button></div>
      <div className="mx-3 flex-1 min-h-0 rounded-md bg-[#e5e5e5] overflow-hidden flex flex-col">
        <h2 className="px-3 py-2 text-[26px] font-normal bg-gradient-to-b from-[#dedede] to-[#c9c9c9]">Unrecognized Materials</h2>
        <p className="px-3 py-4">The following materials were not recognized, please select replacement materials</p>
        <div className="px-3 flex-1 overflow-auto"><table className="w-full text-left border-collapse"><thead><tr><th className="w-[44%] pb-2">Name</th><th className="w-[14%] pb-2">Type</th><th className="pb-2">Replacement</th></tr></thead><tbody>
          {references.map(ref => { const key = materialReferenceKey(ref); const library = ref.kind === 'sheet' ? materials : edgingMaterials; const selected = library.find(m => m.id === replacements[key]); return <tr key={key}>
            <td className="py-1 pr-3">{ref.name}</td><td>{ref.kind === 'sheet' ? 'Sheet' : 'Edging'}</td><td className="py-1"><div className="flex gap-1 items-center">
              <input aria-label={`Replacement for ${ref.name}`} readOnly value={selected?.name || '<Please Select>'} onClick={() => setSelecting(ref)} className="w-full min-w-0 h-6 bg-white border border-[#999] px-1 cursor-pointer" />
              <button aria-label={`Select replacement for ${ref.name}`} className="h-6 w-7 shrink-0 border border-[#999] bg-[#f4f4f4] rounded-sm" onClick={() => setSelecting(ref)}>...</button>
              <button aria-label={`Clear replacement for ${ref.name}`} disabled={!selected} className="h-6 w-7 shrink-0 disabled:opacity-30" onClick={() => setReplacements(prev => ({...prev,[key]:''}))}>✕</button>
            </div></td></tr>; })}
        </tbody></table></div>
        {error && <p role="alert" className="p-3 text-red-800">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 p-3"><button className="w-[90px] h-7 rounded-sm border border-[#999] bg-[#f4f4f4]" onClick={() => {
        if (references.some(ref => !(ref.kind === 'sheet' ? materials : edgingMaterials).some(m => m.id === replacements[materialReferenceKey(ref)]))) { setError('Please select a replacement for every material.'); return; }
        onUpdate(replacements);
      }}>Update</button><button className="w-[90px] h-7 rounded-sm border border-[#999] bg-[#f4f4f4]" onClick={onCancel}>Cancel</button></div>
    </div>
    <MaterialSelectorModal target={selecting ? {type:selecting.kind} : null} currentSelectedId={selecting ? replacements[materialReferenceKey(selecting)] || '' : ''} onSelect={id => {if (selecting) setReplacements(prev => ({...prev,[materialReferenceKey(selecting)]:id}));}} onClose={() => setSelecting(null)} onOpenMaterialsManager={setManager} />
    <MaterialsDialog isOpen={!!manager} initialSection={manager || 'sheets'} onClose={() => setManager(null)} />
  </div>;
}
