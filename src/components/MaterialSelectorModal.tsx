import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { formatDimension, parseDimension } from '../core/units';
import { EdgingMaterial, SheetMaterial } from '../core/types';

export type MaterialSelectorTarget =
  | { type: 'sheet'; context?: string }
  | { type: 'edging'; edgeKey?: 'length1' | 'length2' | 'width1' | 'width2'; context?: string };

interface MaterialSelectorModalProps {
  target: MaterialSelectorTarget | null;
  currentSelectedId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  onOpenMaterialsManager: (tab: 'sheets' | 'edging') => void;
}

const MaxCutLogoIcon: React.FC = () => (
  <svg viewBox="0 0 18 18" className="w-3.5 h-3.5 shrink-0">
    <rect x="1" y="1" width="5" height="5" fill="#e11d48" />
    <rect x="6.5" y="1" width="5" height="5" fill="#3b82f6" />
    <rect x="12" y="1" width="5" height="5" fill="#a855f7" />
    <rect x="1" y="6.5" width="5" height="5" fill="#f97316" />
    <rect x="6.5" y="6.5" width="5" height="5" fill="#eab308" />
    <rect x="12" y="6.5" width="5" height="5" fill="#ec4899" />
    <rect x="1" y="12" width="5" height="5" fill="#22c55e" />
    <rect x="6.5" y="12" width="5" height="5" fill="#06b6d4" />
    <rect x="12" y="12" width="5" height="5" fill="#6366f1" />
  </svg>
);

const EdgingRollIcon: React.FC = () => (
  <span className="inline-block w-2.5 h-3.5 rounded-full border border-[#333] bg-gradient-to-b from-white to-[#bdbdbd] shrink-0" />
);

const SheetPanelIcon: React.FC = () => (
  <span className="inline-block w-3 h-3.5 rounded-[1px] border border-[#111] bg-[#222] shrink-0" />
);

export const MaterialSelectorModal: React.FC<MaterialSelectorModalProps> = ({
  target,
  currentSelectedId,
  onSelect,
  onClose,
  onOpenMaterialsManager,
}) => {
  const {
    unit,
    materials,
    setMaterials,
    edgingMaterials,
    setEdgingMaterials,
  } = useProjectStore();

  const [selectedId, setSelectedId] = useState<string>(currentSelectedId);
  const [filterText, setFilterText] = useState('');

  // Stacked "Edging Material" / "Sheet Material" Editor Modal State (Matches Screenshot 4!)
  const [editingItemModalOpen, setEditingItemModalOpen] = useState(false);

  // Edging / Sheet Editor Form Fields
  const [editName, setEditName] = useState('');
  const [editShortName, setEditShortName] = useState('');
  const [editImportCode, setEditImportCode] = useState('');
  const [editRollLengthText, setEditRollLengthText] = useState('15000 mm');
  const [editEdgingWidthText, setEditEdgingWidthText] = useState('22 mm');
  const [editOptThicknessText, setEditOptThicknessText] = useState('1 mm');
  const [editDispThicknessText, setEditDispThicknessText] = useState('1 mm');
  const [editSheetLengthText, setEditSheetLengthText] = useState('2440 mm');
  const [editSheetWidthText, setEditSheetWidthText] = useState('1220 mm');
  const [editSheetThicknessText, setEditSheetThicknessText] = useState('3 mm');
  const [editSheetKerfText, setEditSheetKerfText] = useState('3.5 mm');
  const [editSheetHasGrain, setEditSheetHasGrain] = useState(true);
  const [editCostPerUnit, setEditCostPerUnit] = useState('Ksh0.00');
  const [editPricePerUnit, setEditPricePerUnit] = useState('Ksh0.00');
  const [editCostPerFull, setEditCostPerFull] = useState('Ksh0.00');
  const [editPricePerFull, setEditPricePerFull] = useState('Ksh0.00');
  const [editWastagePercent, setEditWastagePercent] = useState(0);
  const [editSellMethod, setEditSellMethod] = useState<'roll_or_sheet' | 'meter_or_sqm'>(
    'roll_or_sheet'
  );
  const [previewImageDataUrl, setPreviewImageDataUrl] = useState<string | null>(
    null
  );
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!target) return;
    setFilterText('');
    setEditingItemModalOpen(false);
    if (target.type === 'sheet') {
      setSelectedId(currentSelectedId || materials[0]?.id || '');
    } else {
      setSelectedId(currentSelectedId || edgingMaterials[0]?.id || '');
    }
  }, [target, currentSelectedId, materials, edgingMaterials]);

  const filteredSheets = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = !q
      ? materials
      : materials.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (m.code || '').toLowerCase().includes(q)
        );
    return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [materials, filterText]);

  const filteredEdging = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = !q
      ? edgingMaterials
      : edgingMaterials.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            (e.code || '').toLowerCase().includes(q)
        );
    return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [edgingMaterials, filterText]);

  if (!target) return null;

  const isSheet = target.type === 'sheet';
  const bannerTitle = target.context
    ? `${target.context} - Select A Material`
    : isSheet
    ? 'Panel Material - Select A Material'
    : target.edgeKey?.startsWith('width')
    ? 'Edging Width - Select A Material'
    : 'Edging Length - Select A Material';

  const activeSheetMat = isSheet
    ? materials.find((m) => m.id === selectedId) ?? filteredSheets[0]
    : undefined;
  const activeEdgingMat = !isSheet
    ? edgingMaterials.find((e) => e.id === selectedId) ?? filteredEdging[0]
    : undefined;

  const getSheetPriceLabel = (name: string, cost: number) => {
    const upper = name.toUpperCase();
    const isSqm =
      upper.includes('WATERPROOF') ||
      (upper.includes('BACKER') && !upper.includes('BACKER WHITE'));
    const priceStr = cost > 0 ? `Ksh${cost.toFixed(2)}` : 'Ksh0.00';
    return isSqm ? `${priceStr} per SQM` : `${priceStr} Per Full Sh`;
  };

  const getEdgingRollLengthLabel = (name: string) => {
    const lower = name.toLowerCase();
    if (
      lower.includes('monument') ||
      lower.includes('natural oak') ||
      lower.includes('off white')
    ) {
      return '1500000 mm';
    }
    if (
      lower.includes('marble') ||
      lower.includes('petrol') ||
      lower.includes('stone grey') ||
      lower.includes('summer oak') ||
      lower.includes('versasca')
    ) {
      return '150000 mm';
    }
    return '15000 mm';
  };

  const getEdgingPriceLabel = (name: string, cost: number) => {
    const lower = name.toLowerCase();
    if (
      lower.includes('piana') ||
      lower.includes('sapeli') ||
      lower.includes('silver') ||
      lower.includes('swiz')
    ) {
      return 'Ksh0.06 Per mm';
    }
    if (
      lower.includes('honey') ||
      lower.includes('36mm') ||
      lower.includes('natural oak') ||
      lower.includes('stone grey') ||
      lower.includes('white 1mm')
    ) {
      return cost > 0 ? `Ksh${cost.toFixed(2)} Per Roll` : 'Ksh0.00 Per Roll';
    }
    return 'Ksh0.00 Per mm';
  };

  const openEditMaterialPopup = () => {
    if (isSheet && activeSheetMat) {
      setEditName(activeSheetMat.name);
      setEditShortName('');
      setEditImportCode(activeSheetMat.code || '');
      setEditSheetLengthText(formatDimension(activeSheetMat.length, unit, true));
      setEditSheetWidthText(formatDimension(activeSheetMat.width, unit, true));
      setEditSheetThicknessText(
        formatDimension(activeSheetMat.thickness, unit, true)
      );
      setEditSheetKerfText(formatDimension(activeSheetMat.kerf, unit, true));
      setEditSheetHasGrain(activeSheetMat.hasGrain);
      setEditCostPerUnit(`Ksh${activeSheetMat.costPerSheet.toFixed(2)}`);
      setEditPricePerUnit(`Ksh${activeSheetMat.costPerSheet.toFixed(2)}`);
      setEditCostPerFull(`Ksh${activeSheetMat.costPerSheet.toFixed(2)}`);
      setEditPricePerFull(`Ksh${activeSheetMat.costPerSheet.toFixed(2)}`);
      setEditWastagePercent(0);
      setEditSellMethod('meter_or_sqm');
      setPreviewImageDataUrl(null);
      setEditingItemModalOpen(true);
    } else if (!isSheet && activeEdgingMat) {
      setEditName(activeEdgingMat.name);
      setEditShortName('');
      setEditImportCode('');
      setEditRollLengthText(getEdgingRollLengthLabel(activeEdgingMat.name));
      setEditEdgingWidthText('22 mm');
      const thickFormatted = formatDimension(
        activeEdgingMat.thickness,
        unit,
        true
      );
      setEditOptThicknessText(thickFormatted);
      setEditDispThicknessText(thickFormatted);
      setEditCostPerUnit(`Ksh${activeEdgingMat.costPerFoot.toFixed(2)}`);
      setEditPricePerUnit(`Ksh${activeEdgingMat.costPerFoot.toFixed(2)}`);
      setEditCostPerFull(`Ksh${activeEdgingMat.costPerFoot.toFixed(2)}`);
      setEditPricePerFull(`Ksh${activeEdgingMat.costPerFoot.toFixed(2)}`);
      setEditWastagePercent(activeEdgingMat.wastagePercent || 0);
      setEditSellMethod('roll_or_sheet');
      setPreviewImageDataUrl(null);
      setEditingItemModalOpen(true);
    }
  };

  const handleSaveEditedMaterial = () => {
    const parseKsh = (val: string) => {
      const cleaned = val.replace(/[^0-9.-]/g, '');
      return Math.max(0, parseFloat(cleaned) || 0);
    };

    if (isSheet && activeSheetMat) {
      const lenIn =
        parseDimension(editSheetLengthText, unit) ?? activeSheetMat.length;
      const widIn =
        parseDimension(editSheetWidthText, unit) ?? activeSheetMat.width;
      const thickIn =
        parseDimension(editSheetThicknessText, unit) ?? activeSheetMat.thickness;
      const kerfIn =
        parseDimension(editSheetKerfText, unit) ?? activeSheetMat.kerf;
      const priceVal =
        parseKsh(editPricePerFull) || parseKsh(editPricePerUnit) || 0;

      const updated: SheetMaterial = {
        ...activeSheetMat,
        name: editName.trim() || activeSheetMat.name,
        code: editImportCode.trim(),
        length: lenIn,
        width: widIn,
        thickness: thickIn,
        kerf: kerfIn,
        hasGrain: editSheetHasGrain,
        needsGrainConfirmation: false,
        costPerSheet: priceVal,
      };
      setMaterials((prev) =>
        prev.map((m) => (m.id === activeSheetMat.id ? updated : m))
      );
    } else if (!isSheet && activeEdgingMat) {
      const thickIn =
        parseDimension(editOptThicknessText, unit) ?? activeEdgingMat.thickness;
      const priceVal =
        parseKsh(editPricePerFull) || parseKsh(editPricePerUnit) || 0;

      const updated: EdgingMaterial = {
        ...activeEdgingMat,
        name: editName.trim() || activeEdgingMat.name,
        code: editImportCode.trim(),
        thickness: thickIn,
        costPerFoot: priceVal,
        wastagePercent: editWastagePercent,
      };
      setEdgingMaterials((prev) =>
        prev.map((e) => (e.id === activeEdgingMat.id ? updated : e))
      );
    }

    setEditingItemModalOpen(false);
  };

  const handleConfirm = (idToSelect?: string) => {
    const finalId =
      idToSelect !== undefined
        ? idToSelect
        : isSheet
        ? activeSheetMat?.id || ''
        : activeEdgingMat?.id || '';
    onSelect(finalId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-transparent pointer-events-auto select-none">
      {/* Material Selector Window Frame */}
      <div className="w-[clamp(680px,54vw,960px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[6px] border border-[#707070] bg-white text-[#111] shadow-[0_10px_32px_rgba(0,0,0,0.42)] overflow-hidden font-sans text-[11px]">
        {/* Window Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5">
          <div className="flex items-center gap-1.5">
            <MaxCutLogoIcon />
            <span className="text-[11px] text-[#222]">Material Selector</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Inner Content Padding */}
        <div className="px-2.5 pb-2.5">
          {/* Metallic Grey Header Banner */}
          <div className="bg-gradient-to-b from-[#d8d8d8] via-[#c4c4c4] to-[#b0b0b0] px-3 py-2 border-b border-[#999]">
            <h2 className="text-[20px] font-normal text-[#111] tracking-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]">
              {bannerTitle}
            </h2>
          </div>

          {/* Main Gray Content Area (#e3e3e3) */}
          <div className="bg-[#e3e3e3] p-3 flex gap-5">
            {/* Left Scrollable Table Box */}
            <div className="w-[436px] h-[360px] shrink-0 border border-[#a0a0a0] bg-white flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-scroll overflow-x-scroll">
                {isSheet ? (
                  <table className="w-max min-w-full border-collapse text-[11px]">
                    <thead className="sticky top-0 z-10 bg-[#f5f5f5]">
                      <tr className="border-b border-[#d0d0d0] text-[#111]">
                        <th className="w-[22px] border-r border-[#d5d5d5] py-1" />
                        <th className="w-[140px] border-r border-[#d5d5d5] px-2 py-1 font-normal text-center">
                          Name
                        </th>
                        <th className="w-[62px] border-r border-[#d5d5d5] px-1.5 py-1 font-normal text-center">
                          Length
                        </th>
                        <th className="w-[58px] border-r border-[#d5d5d5] px-1.5 py-1 font-normal text-center">
                          Width
                        </th>
                        <th className="w-[58px] border-r border-[#d5d5d5] px-1.5 py-1 font-normal text-center">
                          Thickness
                        </th>
                        <th className="w-[95px] border-r border-[#d5d5d5] px-1.5 py-1 font-normal text-center">
                          Price
                        </th>
                        <th className="w-[45px] px-1.5 py-1 font-normal text-center">
                          Grain
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSheets.map((mat) => {
                        const isRowSelected = activeSheetMat?.id === mat.id;
                        return (
                          <tr
                            key={mat.id}
                            onClick={() => setSelectedId(mat.id)}
                            onDoubleClick={() => handleConfirm(mat.id)}
                            className={`cursor-pointer text-[#0c2d83] ${
                              isRowSelected
                                ? 'bg-gradient-to-b from-[#d2ebff] to-[#abd5f9] outline outline-1 outline-[#7da2ce]'
                                : 'hover:bg-[#eef6fd]'
                            }`}
                          >
                            <td className="w-[22px] py-[2px]" />
                            <td className="px-1.5 py-[2px] whitespace-nowrap truncate max-w-[140px]">
                              {mat.name}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {formatDimension(mat.length, unit, true)}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {formatDimension(mat.width, unit, true)}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {formatDimension(mat.thickness, unit, true)}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {getSheetPriceLabel(mat.name, mat.costPerSheet)}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {mat.hasGrain ? 'True' : 'False'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-max min-w-full border-collapse text-[11px]">
                    <thead className="sticky top-0 z-10 bg-[#f5f5f5]">
                      <tr className="border-b border-[#d0d0d0] text-[#111]">
                        <th className="w-[22px] border-r border-[#d5d5d5] py-1" />
                        <th className="w-[155px] border-r border-[#d5d5d5] px-2 py-1 font-normal text-center">
                          Name
                        </th>
                        <th className="w-[82px] border-r border-[#d5d5d5] px-1.5 py-1 font-normal text-center">
                          Roll Length
                        </th>
                        <th className="w-[64px] border-r border-[#d5d5d5] px-1.5 py-1 font-normal text-center">
                          Thickness
                        </th>
                        <th className="w-[98px] px-1.5 py-1 font-normal text-center">
                          Price
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEdging.map((ed) => {
                        const isRowSelected = activeEdgingMat?.id === ed.id;
                        return (
                          <tr
                            key={ed.id}
                            onClick={() => setSelectedId(ed.id)}
                            onDoubleClick={() => handleConfirm(ed.id)}
                            className={`cursor-pointer text-[#0c2d83] ${
                              isRowSelected
                                ? 'bg-gradient-to-b from-[#d2ebff] to-[#abd5f9] outline outline-1 outline-[#7da2ce]'
                                : 'hover:bg-[#eef6fd]'
                            }`}
                          >
                            <td className="w-[22px] py-[2px]" />
                            <td className="px-1.5 py-[2px] whitespace-nowrap truncate max-w-[155px]">
                              {ed.name}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {getEdgingRollLengthLabel(ed.name)}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {formatDimension(ed.thickness, unit, true)}
                            </td>
                            <td className="px-1.5 py-[2px] whitespace-nowrap">
                              {getEdgingPriceLabel(ed.name, ed.costPerFoot)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Right Selected Material Details Summary */}
            <div className="flex-1 flex flex-col justify-end pb-14 pl-2">
              {isSheet && activeSheetMat && (
                <div>
                  <div className="text-[19px] font-normal text-[#111] mb-2 leading-tight">
                    {activeSheetMat.name}
                  </div>
                  <div className="pl-3.5 space-y-1.5 text-[12px] text-[#333]">
                    <div>
                      {formatDimension(activeSheetMat.length, unit, true)} x{' '}
                      {formatDimension(activeSheetMat.width, unit, true)} x{' '}
                      {formatDimension(activeSheetMat.thickness, unit, true)}
                    </div>
                    <div>
                      {getSheetPriceLabel(
                        activeSheetMat.name,
                        activeSheetMat.costPerSheet
                      )}
                    </div>
                    <div>Grain: {activeSheetMat.hasGrain ? 'Yes' : 'No'}</div>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={openEditMaterialPopup}
                        className="text-[#5b9bd5] hover:text-[#0000ee] underline cursor-pointer"
                      >
                        Edit Material
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!isSheet && activeEdgingMat && (
                <div>
                  <div className="text-[19px] font-normal text-[#111] mb-2 leading-tight">
                    {activeEdgingMat.name}
                  </div>
                  <div className="pl-3.5 space-y-1.5 text-[12px] text-[#333]">
                    <div>
                      {getEdgingRollLengthLabel(activeEdgingMat.name).replace(
                        ' mm',
                        ''
                      )}{' '}
                      x {formatDimension(activeEdgingMat.thickness, unit, true)}
                    </div>
                    <div>
                      {getEdgingPriceLabel(
                        activeEdgingMat.name,
                        activeEdgingMat.costPerFoot
                      )}
                    </div>
                    <div className="pt-3">
                      <button
                        type="button"
                        onClick={openEditMaterialPopup}
                        className="text-[#5b9bd5] hover:text-[#0000ee] underline cursor-pointer"
                      >
                        Edit Material
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Footer Bar: Filter Input + Add/Remove Materials + Ok / Cancel */}
          <div className="pt-2.5 flex items-center justify-between bg-white">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter Materials list"
              className="w-[436px] h-[23px] border border-[#333] bg-white px-2 text-[11px] italic text-[#222] placeholder:text-[#222] focus:not-italic focus:outline-none"
            />

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onOpenMaterialsManager(isSheet ? 'sheets' : 'edging');
                }}
                className="text-[11px] text-[#0000ee] underline cursor-pointer mr-2"
              >
                Add / Remove Materials
              </button>

              <button
                type="button"
                onClick={() => handleConfirm()}
                className="w-[64px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#e8f1fb] hover:to-[#cde4fc] hover:border-[#0078d7] text-[11px] text-[#111] rounded-[2px] cursor-pointer"
              >
                Ok
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-[64px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#e6e6e6] hover:to-[#cccccc] text-[11px] text-[#111] rounded-[2px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stacked 3rd-Level Popup: "Edging Material" / "Sheet Material" Editor (Matches Screenshot 4 + Business Edition Unlocked!) */}
      {editingItemModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-transparent pointer-events-auto select-none">
          <div className="w-[clamp(520px,42vw,720px)] max-w-[95vw] max-h-[90vh] flex flex-col rounded-[6px] border border-[#707070] bg-white text-[#111] shadow-[0_12px_38px_rgba(0,0,0,0.48)] overflow-hidden font-sans text-[11px]">
            {/* Title Bar */}
            <div className="flex items-center justify-between bg-white px-2.5 py-1.5">
              <div className="flex items-center gap-1.5">
                {isSheet ? <SheetPanelIcon /> : <EdgingRollIcon />}
                <span className="text-[11px] text-[#222]">
                  {isSheet ? 'Sheet Material' : 'Edging Material'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingItemModalOpen(false)}
                className="px-2 py-0.5 text-[#444] hover:bg-[#e81123] hover:text-white transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="px-2.5 pb-2.5">
              {/* Metallic Header Banner */}
              <div className="bg-gradient-to-b from-[#d8d8d8] via-[#c4c4c4] to-[#b0b0b0] px-3 py-2 border-b border-[#999]">
                <h2 className="text-[20px] font-normal text-[#111] tracking-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]">
                  {isSheet ? 'Sheet Materials' : 'Edging Materials'}
                </h2>
              </div>

              {/* Scrollable Framed Inner Area */}
              <div className="mt-1.5 border border-[#a0a0a0] bg-white p-2.5 h-[338px] overflow-y-scroll">
                <div className="flex gap-3">
                  {/* Left Column: Material Info + Dimensions */}
                  <div className="flex-1 space-y-2.5">
                    {/* Box 1: Edging Material / Sheet Material */}
                    <div className="border border-[#555] bg-[#efefef]">
                      <div className="border-b border-[#555] bg-[#cccccc] px-2 py-1 text-[11px] text-[#111]">
                        {isSheet ? 'Sheet Material' : 'Edging Material'}
                      </div>
                      <div className="p-2.5 space-y-2">
                        <div className="grid grid-cols-12 items-center gap-2">
                          <label className="col-span-4 text-right text-[#111]">
                            Name
                          </label>
                          <div className="col-span-8">
                            <input
                              type="text"
                              autoFocus
                              value={editName}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full h-[21px] border border-[#0078d7] bg-white px-1.5 text-[11px] text-[#111] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-12 items-center gap-2">
                          <label className="col-span-4 text-right text-[#111]">
                            Short Name
                          </label>
                          <div className="col-span-8">
                            <input
                              type="text"
                              value={editShortName}
                              onChange={(e) => setEditShortName(e.target.value)}
                              className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-12 items-center gap-2">
                          <label className="col-span-4 text-right text-[#111]">
                            Import Code
                          </label>
                          <div className="col-span-8">
                            <input
                              type="text"
                              value={editImportCode}
                              onChange={(e) => setEditImportCode(e.target.value)}
                              className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px] text-[#111] focus:border-[#0078d7] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Box 2: Dimensions */}
                    <div className="border border-[#555] bg-[#efefef]">
                      <div className="border-b border-[#555] bg-[#cccccc] px-2 py-1 text-[11px] text-[#111]">
                        Dimensions
                      </div>
                      {isSheet ? (
                        <div className="p-2.5 space-y-2">
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Sheet Length
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editSheetLengthText}
                                onChange={(e) =>
                                  setEditSheetLengthText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Sheet Width
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editSheetWidthText}
                                onChange={(e) =>
                                  setEditSheetWidthText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Thickness
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editSheetThicknessText}
                                onChange={(e) =>
                                  setEditSheetThicknessText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Saw Kerf
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editSheetKerfText}
                                onChange={(e) =>
                                  setEditSheetKerfText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Material Grain
                            </label>
                            <div className="col-span-7 flex items-center">
                              <input
                                type="checkbox"
                                checked={editSheetHasGrain}
                                onChange={(e) =>
                                  setEditSheetHasGrain(e.target.checked)
                                }
                                className="h-3.5 w-3.5 accent-[#0078d7]"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 space-y-2">
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Roll Length
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editRollLengthText}
                                onChange={(e) =>
                                  setEditRollLengthText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Edging Width
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editEdgingWidthText}
                                onChange={(e) =>
                                  setEditEdgingWidthText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Optimize Thickness
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editOptThicknessText}
                                onChange={(e) =>
                                  setEditOptThicknessText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-12 items-center gap-2">
                            <label className="col-span-5 text-right text-[#111]">
                              Display Thickness
                            </label>
                            <div className="col-span-7">
                              <input
                                type="text"
                                value={editDispThicknessText}
                                onChange={(e) =>
                                  setEditDispThicknessText(e.target.value)
                                }
                                className="w-full h-[21px] border border-[#b5b5b5] bg-white px-1.5 text-[11px]"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Preview Image */}
                  <div className="w-[164px] shrink-0">
                    <div className="border border-[#555] bg-[#efefef]">
                      <div className="border-b border-[#555] bg-[#cccccc] px-2 py-1 text-[11px] text-[#111]">
                        Preview Image
                      </div>
                      <div className="p-2 flex flex-col gap-1.5">
                        <input
                          ref={imageInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () =>
                              setPreviewImageDataUrl(String(reader.result || ''));
                            reader.readAsDataURL(file);
                          }}
                          className="hidden"
                        />
                        <div className="h-[146px] bg-[#cccccc] border border-[#b5b5b5] flex items-center justify-center overflow-hidden">
                          {previewImageDataUrl ? (
                            <img
                              src={previewImageDataUrl}
                              alt="Material Preview"
                              className="w-full h-full object-cover"
                            />
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="h-[22px] border border-[#8e8f8f] bg-gradient-to-b from-[#f0f0f0] to-[#d5d5d5] hover:from-[#ffffff] hover:to-[#dcdcdc] text-[11px] text-[#111] cursor-pointer"
                        >
                          Select Image
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewImageDataUrl(null)}
                          className="h-[22px] border border-[#8e8f8f] bg-gradient-to-b from-[#f0f0f0] to-[#d5d5d5] hover:from-[#ffffff] hover:to-[#dcdcdc] text-[11px] text-[#111] cursor-pointer"
                        >
                          Clear Image
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Full-Width Box: Pricing (Business Edition Unlocked!) */}
                <div className="mt-2.5 border border-[#555] bg-[#efefef]">
                  <div className="border-b border-[#555] bg-[#cccccc] px-2 py-1 text-[11px] text-[#111]">
                    Pricing
                  </div>
                  <div className="p-2.5 space-y-2">
                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-2 text-right text-[#111]">
                        {isSheet ? 'Cost Per SQM' : 'Cost Per Meter'}
                      </label>
                      <div className="col-span-4 flex">
                        <input
                          type="text"
                          value={editCostPerUnit}
                          onChange={(e) => setEditCostPerUnit(e.target.value)}
                          className="flex-1 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px]"
                        />
                        <div className="flex flex-col border-y border-r border-[#7a7a7a] bg-[#e5e5e5] w-3.5">
                          <button
                            type="button"
                            onClick={() => setEditCostPerUnit('Ksh1.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditCostPerUnit('Ksh0.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▼
                          </button>
                        </div>
                      </div>

                      <label className="col-span-2 text-right text-[#111]">
                        {isSheet ? 'Price Per SQM' : 'Price Per Meter'}
                      </label>
                      <div className="col-span-4 flex">
                        <input
                          type="text"
                          value={editPricePerUnit}
                          onChange={(e) => setEditPricePerUnit(e.target.value)}
                          className="flex-1 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px]"
                        />
                        <div className="flex flex-col border-y border-r border-[#7a7a7a] bg-[#e5e5e5] w-3.5">
                          <button
                            type="button"
                            onClick={() => setEditPricePerUnit('Ksh1.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditPricePerUnit('Ksh0.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▼
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-2 text-right text-[#111]">
                        {isSheet ? 'Cost Per Sheet' : 'Cost Per Roll'}
                      </label>
                      <div className="col-span-4 flex">
                        <input
                          type="text"
                          value={editCostPerFull}
                          onChange={(e) => setEditCostPerFull(e.target.value)}
                          className="flex-1 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px]"
                        />
                        <div className="flex flex-col border-y border-r border-[#7a7a7a] bg-[#e5e5e5] w-3.5">
                          <button
                            type="button"
                            onClick={() => setEditCostPerFull('Ksh100.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditCostPerFull('Ksh0.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▼
                          </button>
                        </div>
                      </div>

                      <label className="col-span-2 text-right text-[#111]">
                        {isSheet ? 'Price per Sheet' : 'Price per Roll'}
                      </label>
                      <div className="col-span-4 flex">
                        <input
                          type="text"
                          value={editPricePerFull}
                          onChange={(e) => setEditPricePerFull(e.target.value)}
                          className="flex-1 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px]"
                        />
                        <div className="flex flex-col border-y border-r border-[#7a7a7a] bg-[#e5e5e5] w-3.5">
                          <button
                            type="button"
                            onClick={() => setEditPricePerFull('Ksh100.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditPricePerFull('Ksh0.00')}
                            className="flex-1 text-[7px] leading-none hover:bg-[#ccc]"
                          >
                            ▼
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Wastage Per Edging / Sheet — UNLOCKED in Business Edition! */}
                    <div className="grid grid-cols-12 items-center gap-2">
                      <div className="col-span-6" />
                      <label className="col-span-2 text-right text-[#111]">
                        {isSheet ? 'Wastage Per Sheet' : 'Wastage Per Edging'}
                      </label>
                      <div className="col-span-4 flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={editWastagePercent}
                          onChange={(e) =>
                            setEditWastagePercent(
                              Math.max(0, parseFloat(e.target.value) || 0)
                            )
                          }
                          className="flex-1 h-[21px] border border-[#7a7a7a] bg-white px-1.5 text-[11px]"
                        />
                        <span className="text-[11px] text-[#333]">%</span>
                      </div>
                    </div>

                    {/* Sell Method Radio Options */}
                    <div className="grid grid-cols-12 items-center gap-2 pt-1">
                      <label className="col-span-2 text-right text-[#111]">
                        Sell Method
                      </label>
                      <div className="col-span-10 flex items-center gap-5">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            checked={editSellMethod === 'roll_or_sheet'}
                            onChange={() => setEditSellMethod('roll_or_sheet')}
                            className="accent-[#0078d7]"
                          />
                          <span>
                            {isSheet ? 'Sell per Full Sheet' : 'Sell per Roll'}
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            checked={editSellMethod === 'meter_or_sqm'}
                            onChange={() => setEditSellMethod('meter_or_sqm')}
                            className="accent-[#0078d7]"
                          />
                          <span>
                            {isSheet ? 'Sell per SQM' : 'Sell per Meter'}
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Save / Cancel Footer */}
              <div className="pt-2.5 flex justify-end gap-2 bg-white">
                <button
                  type="button"
                  onClick={handleSaveEditedMaterial}
                  className="w-[74px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#e8f1fb] hover:to-[#cde4fc] hover:border-[#0078d7] text-[11px] text-[#111] rounded-[2px] cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingItemModalOpen(false)}
                  className="w-[74px] h-[24px] border border-[#8e8f8f] bg-gradient-to-b from-[#f2f2f2] to-[#d8d8d8] hover:from-[#e6e6e6] hover:to-[#cccccc] text-[11px] text-[#111] rounded-[2px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
