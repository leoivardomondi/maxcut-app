import { useState } from 'react';
import {
  ImportedMaterialReference,
  materialReferenceKey,
  suggestMaterialReplacement,
} from '../core/importMaterialMatching';
import { useProjectStore } from '../store/useProjectStore';
import { MaterialSelectorModal } from './MaterialSelectorModal';
import { MaterialsDialog } from './MaterialsDialog';
import { MaxCutLogo } from './MaxCutLogo';

export function MissingMaterialsDialog({ references, onUpdate, onCancel }: {
  references: ImportedMaterialReference[];
  onUpdate: (replacements: Record<string, string>) => void;
  onCancel: () => void;
}) {
  const { materials, edgingMaterials } = useProjectStore();
  const [replacements, setReplacements] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const ref of references) {
      const suggested =
        ref.kind === 'sheet'
          ? suggestMaterialReplacement(ref, materials)
          : suggestMaterialReplacement(ref, edgingMaterials);
      if (suggested) {
        initial[materialReferenceKey(ref)] = suggested.id;
      }
    }
    return initial;
  });
  const [selecting, setSelecting] = useState<ImportedMaterialReference | null>(null);
  const [manager, setManager] = useState<'sheets' | 'edging' | null>(null);
  const [error, setError] = useState('');
  const orderedReferences = [...references].sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === 'sheet' ? -1 : 1
  );
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-transparent p-4 select-none" role="dialog" aria-modal="true" aria-label="Missing Materials">
    <div className="w-[clamp(620px,60vw,860px)] h-[clamp(440px,74vh,645px)] max-w-[95vw] max-h-[92vh] font-sans text-[12px] flex flex-col rounded-[8px] border border-[#a8a8a8] bg-white text-[#111] shadow-[0_12px_36px_rgba(0,0,0,0.28),0_0_1px_rgba(0,0,0,0.28)] overflow-hidden">
      <div className="flex items-center justify-between px-2.5 py-1.5 text-[12px] bg-white border-b border-[#dcdcdc] shrink-0">
        <div className="flex items-center gap-1.5">
          <MaxCutLogo className="w-3.5 h-3.5" />
          <span>Missing Materials</span>
        </div>
        <button aria-label="Close Missing Materials" className="px-2.5 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] cursor-pointer" onClick={onCancel}>✕</button>
      </div>
      <div className="mx-2.5 mt-2 flex-1 min-h-0 rounded-[3px] bg-[#e5e5e5] border border-[#cfcfcf] overflow-hidden flex flex-col">
        <h2 className="px-3.5 py-2 text-[22px] font-normal bg-gradient-to-b from-[#dedede] to-[#c9c9c9] border-b border-[#bdbdbd] shrink-0">Unrecognized Materials</h2>
        <p className="px-3.5 py-3 text-[12px] text-[#111] shrink-0">The following materials were not recognized, please select replacement materials</p>
        <div className="px-3.5 pb-3 flex-1 overflow-auto"><table className="w-full text-left border-collapse text-[12px]"><thead><tr><th className="w-[42%] pb-2 font-semibold">Name</th><th className="w-[14%] pb-2 font-semibold">Type</th><th className="pb-2 font-semibold">Replacement</th></tr></thead><tbody>
          {orderedReferences.map(ref => { const key = materialReferenceKey(ref); const library = ref.kind === 'sheet' ? materials : edgingMaterials; const selected = library.find(m => m.id === replacements[key]); return <tr key={key}>
            <td className="py-1 pr-3">{ref.name}</td><td className="py-1 pr-2">{ref.kind === 'sheet' ? 'Sheet' : 'Edging'}</td><td className="py-1"><div className="flex gap-1 items-center">
              <input aria-label={`Replacement for ${ref.name}`} readOnly value={selected?.name || '<Please Select>'} onClick={() => setSelecting(ref)} className="w-full min-w-0 h-[22px] bg-white border border-[#8e8f8f] px-1.5 text-[11.5px] cursor-pointer" />
              <button aria-label={`Select replacement for ${ref.name}`} className="h-[22px] w-7 shrink-0 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] rounded-[1px] cursor-pointer" onClick={() => setSelecting(ref)}>...</button>
              <button aria-label={`Clear replacement for ${ref.name}`} disabled={!selected} className="h-[22px] w-7 shrink-0 border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:bg-[#e5e5e5] rounded-[1px] disabled:opacity-35 cursor-pointer" onClick={() => setReplacements(prev => ({...prev,[key]:''}))}>✕</button>
            </div></td></tr>; })}
        </tbody></table></div>
        {error && <p role="alert" className="px-3.5 py-2 text-[11.5px] text-[#991b1b] bg-[#fee2e2] border-t border-[#dc2626] shrink-0">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 bg-white shrink-0"><button className="w-[80px] h-[24px] rounded-[1px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] text-[11.5px] cursor-pointer" onClick={() => {
        if (references.some(ref => !(ref.kind === 'sheet' ? materials : edgingMaterials).some(m => m.id === replacements[materialReferenceKey(ref)]))) { setError('Please select a replacement for every material.'); return; }
        onUpdate(replacements);
      }}>Update</button><button className="w-[80px] h-[24px] rounded-[1px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:bg-[#e8e8e8] text-[11.5px] cursor-pointer" onClick={onCancel}>Cancel</button></div>
    </div>
    <MaterialSelectorModal target={selecting ? {type:selecting.kind} : null} currentSelectedId={selecting ? replacements[materialReferenceKey(selecting)] || '' : ''} onSelect={id => {if (selecting) setReplacements(prev => ({...prev,[materialReferenceKey(selecting)]:id}));}} onClose={() => setSelecting(null)} onOpenMaterialsManager={setManager} />
    <MaterialsDialog isOpen={!!manager} initialSection={manager || 'sheets'} onClose={() => setManager(null)} />
  </div>;
}
