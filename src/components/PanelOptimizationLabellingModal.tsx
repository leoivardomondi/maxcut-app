import React, { useState, useEffect } from 'react';
import { Settings, X } from 'lucide-react';
import { PanelLabellingType, PanelIdDisplay } from '../core/types';
import { useProjectStore } from '../store/useProjectStore';

interface PanelOptimizationLabellingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PanelOptimizationLabellingModal: React.FC<
  PanelOptimizationLabellingModalProps
> = ({ isOpen, onClose }) => {
  const { settings, setSettings } = useProjectStore();

  const [screenDiagramLabelling, setScreenDiagramLabelling] =
    useState<PanelLabellingType>(settings.diagramLabelling || 'numbers');
  const [reportLabelling, setReportLabelling] = useState<PanelLabellingType>(
    settings.reportLabelling || 'numbers'
  );
  const [panelIdDisplay, setPanelIdDisplay] = useState<PanelIdDisplay>(
    settings.panelIdDisplay || 'none'
  );

  useEffect(() => {
    if (isOpen) {
      setScreenDiagramLabelling(settings.diagramLabelling || 'numbers');
      setReportLabelling(settings.reportLabelling || 'numbers');
      setPanelIdDisplay(settings.panelIdDisplay || 'none');
    }
  }, [
    isOpen,
    settings.diagramLabelling,
    settings.reportLabelling,
    settings.panelIdDisplay,
  ]);

  if (!isOpen) return null;

  const handleSave = () => {
    setSettings((prev) => ({
      ...prev,
      diagramLabelling: screenDiagramLabelling,
      reportLabelling: reportLabelling,
      panelIdDisplay: panelIdDisplay,
    }));
    onClose();
  };

  const handleRestoreDefaults = () => {
    setScreenDiagramLabelling('numbers');
    setReportLabelling('numbers');
    setPanelIdDisplay('none');
  };

  const labellingOptions: { id: PanelLabellingType; label: string }[] = [
    { id: 'letters', label: 'Letters' },
    { id: 'numbers', label: 'Numbers' },
    { id: 'name', label: 'Panel Name' },
    { id: 'name_group', label: 'Panel Name + Group Name' },
  ];

  const idOptions: { id: PanelIdDisplay; label: string }[] = [
    { id: 'none', label: "Don't Display" },
    { id: 'before', label: 'Before the Panel Label' },
    { id: 'after', label: 'After the Panel Label' },
  ];

  // Helper to render authentic 3D amber/orange styled numbers/letters preview matching Screenshot 2
  const renderLabellingPreview = (type: PanelLabellingType) => {
    const titleText =
      type === 'numbers'
        ? 'Numbers'
        : type === 'letters'
        ? 'Letters'
        : type === 'name'
        ? 'Panel Name'
        : 'Panel Name + Group Name';

    return (
      <div className="flex flex-col items-center justify-center w-full h-full py-1">
        <span className="text-[12px] text-[#222] font-normal mb-1">{titleText}</span>
        <svg viewBox="0 0 220 50" className="w-48 h-10 overflow-visible">
          <defs>
            <linearGradient id="amberGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffb347" />
              <stop offset="45%" stopColor="#e67e22" />
              <stop offset="55%" stopColor="#d35400" />
              <stop offset="100%" stopColor="#a04000" />
            </linearGradient>
            <filter id="previewShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="1.5" dy="2.5" stdDeviation="1.5" floodColor="#331100" floodOpacity="0.45" />
            </filter>
          </defs>

          {type === 'numbers' && (
            <text
              x="110"
              y="36"
              textAnchor="middle"
              fill="url(#amberGrad)"
              stroke="#873600"
              strokeWidth="0.8"
              filter="url(#previewShadow)"
              fontSize="38"
              fontWeight="900"
              fontFamily="Impact, Arial Black, sans-serif"
              letterSpacing="3"
            >
              1 2 3...
            </text>
          )}

          {type === 'letters' && (
            <text
              x="110"
              y="36"
              textAnchor="middle"
              fill="url(#amberGrad)"
              stroke="#873600"
              strokeWidth="0.8"
              filter="url(#previewShadow)"
              fontSize="36"
              fontWeight="900"
              fontFamily="Impact, Arial Black, sans-serif"
              letterSpacing="3"
            >
              A B C...
            </text>
          )}

          {type === 'name' && (
            <text
              x="110"
              y="34"
              textAnchor="middle"
              fill="url(#amberGrad)"
              stroke="#873600"
              strokeWidth="0.7"
              filter="url(#previewShadow)"
              fontSize="24"
              fontWeight="900"
              fontFamily="Impact, Arial Black, sans-serif"
            >
              Panel 1, 2...
            </text>
          )}

          {type === 'name_group' && (
            <text
              x="110"
              y="34"
              textAnchor="middle"
              fill="url(#amberGrad)"
              stroke="#873600"
              strokeWidth="0.7"
              filter="url(#previewShadow)"
              fontSize="22"
              fontWeight="900"
              fontFamily="Impact, Arial Black, sans-serif"
            >
              G1: P1, P2...
            </text>
          )}
        </svg>
      </div>
    );
  };

  const renderIdPreview = (idDisp: PanelIdDisplay) => {
    const titleText =
      idDisp === 'none'
        ? "Don't Display"
        : idDisp === 'before'
        ? 'Before the Panel Label'
        : 'After the Panel Label';

    return (
      <div className="flex flex-col items-center justify-center w-full h-full py-1">
        <span className="text-[12px] text-[#222] font-normal">{titleText}</span>
        {idDisp !== 'none' && (
          <div className="mt-1 text-[13px] font-bold text-[#b45309] tracking-wider">
            {idDisp === 'before' ? '[#101] 1' : '1 [#101]'}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] select-none font-sans">
      {/* Dialog Window: 1:1 match with Screenshot media_1792976508503_b428a3d0.png */}
      <div className="w-[clamp(600px,44vw,820px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col">
        {/* Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[#333]" />
            <span className="text-[12px] text-[#222] font-normal">
              Panel Optimization Labelling
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Silver Header Banner */}
        <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2.5 border-b border-[#bebebe] flex items-center justify-between shrink-0">
          <h2 className="text-[20px] font-normal text-[#111] leading-tight">
            Panel Optimization Labelling
          </h2>
          {/* Help ? Circle */}
          <button
            type="button"
            title="Help"
            onClick={() =>
              alert(
                'Panel Optimization Labelling Options:\n\n' +
                  '• Diagram & Report Labelling: Choose whether cut pieces are labeled with Numbers (1, 2, 3), Letters (A, B, C), or Full Panel/Group Names.\n\n' +
                  '• Unique Panel ID: Optionally append or prepend a unique database ID to distinguish identical pieces.'
              )
            }
            className="w-6 h-6 rounded-full bg-[#0078d7] text-white flex items-center justify-center hover:bg-[#0063b1] cursor-pointer shadow-xs shrink-0"
          >
            <span className="font-bold text-[13px] leading-none">?</span>
          </button>
        </div>

        {/* Main Content Area - 3 Sections */}
        <div className="p-4 bg-[#f0f0f0] space-y-3.5 flex-1 overflow-y-auto">
          {/* Question 1: Screen Diagram Labelling */}
          <div>
            <div className="text-[12px] text-[#111] mb-1">
              How would you like your panels labeled on the screen diagram?
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="border border-[#8c8c8c] bg-white h-[96px] p-0.5 overflow-y-auto">
                {labellingOptions.map((opt) => {
                  const isSelected = screenDiagramLabelling === opt.id;
                  return (
                    <div
                      key={opt.id}
                      onClick={() => setScreenDiagramLabelling(opt.id)}
                      className={`px-2 py-0.5 text-[12px] cursor-pointer transition select-none ${
                        isSelected
                          ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                          : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                      }`}
                    >
                      {opt.label}
                    </div>
                  );
                })}
              </div>
              <div className="border border-[#8c8c8c] bg-white h-[96px] flex items-center justify-center">
                {renderLabellingPreview(screenDiagramLabelling)}
              </div>
            </div>
          </div>

          {/* Question 2: Report Labelling */}
          <div>
            <div className="text-[12px] text-[#111] mb-1">
              How would you like your panels labeled on the reports?
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="border border-[#8c8c8c] bg-white h-[96px] p-0.5 overflow-y-auto">
                {labellingOptions.map((opt) => {
                  const isSelected = reportLabelling === opt.id;
                  return (
                    <div
                      key={opt.id}
                      onClick={() => setReportLabelling(opt.id)}
                      className={`px-2 py-0.5 text-[12px] cursor-pointer transition select-none ${
                        isSelected
                          ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                          : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                      }`}
                    >
                      {opt.label}
                    </div>
                  );
                })}
              </div>
              <div className="border border-[#8c8c8c] bg-white h-[96px] flex items-center justify-center">
                {renderLabellingPreview(reportLabelling)}
              </div>
            </div>
          </div>

          {/* Question 3: Unique Panel ID */}
          <div>
            <div className="text-[12px] text-[#111] mb-1">
              How would you like to display the unique panel ID?
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="border border-[#8c8c8c] bg-white h-[76px] p-0.5 overflow-y-auto">
                {idOptions.map((opt) => {
                  const isSelected = panelIdDisplay === opt.id;
                  return (
                    <div
                      key={opt.id}
                      onClick={() => setPanelIdDisplay(opt.id)}
                      className={`px-2 py-0.5 text-[12px] cursor-pointer transition select-none ${
                        isSelected
                          ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                          : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                      }`}
                    >
                      {opt.label}
                    </div>
                  );
                })}
              </div>
              <div className="border border-[#8c8c8c] bg-white h-[76px] flex items-center justify-center">
                {renderIdPreview(panelIdDisplay)}
              </div>
            </div>
          </div>
        </div>

        {/* Dialog Footer */}
        <div className="bg-white px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="text-[#0066cc] text-[12px] hover:underline cursor-pointer"
          >
            Restore Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] active:bg-[#cce8ff] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] active:bg-[#cce8ff] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
