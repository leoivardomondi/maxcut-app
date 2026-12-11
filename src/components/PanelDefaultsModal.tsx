import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { formatDimension, parseDimension } from '../core/units';
import { PanelDefaultsSettings } from '../core/types';

interface PanelDefaultsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PanelDefaultsModal: React.FC<PanelDefaultsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { unit, settings, setSettings } = useProjectStore();

  const currentDefaults = settings.panelDefaults ?? {
    optimizerPanelRotation: 'Allow Rotation When Sheet Has No Grain',
    panelEdgingThickness: 'Exclude Edging Thickness',
    smallestAllowedLength: 0,
    smallestAllowedWidth: 0,
    longExpansion: 0,
    shortExpansion: 0,
    expansionBehavior: 'Default for Start of Job',
  };

  const [panelRotation, setPanelRotation] = useState<PanelDefaultsSettings['optimizerPanelRotation']>(
    currentDefaults.optimizerPanelRotation
  );
  const [edgingThicknessMode, setEdgingThicknessMode] = useState<PanelDefaultsSettings['panelEdgingThickness']>(
    currentDefaults.panelEdgingThickness
  );
  const [rotDropdownOpen, setRotDropdownOpen] = useState(false);
  const [edgingDropdownOpen, setEdgingDropdownOpen] = useState(false);
  const [smallestLength, setSmallestLength] = useState<string>(
    formatDimension(currentDefaults.smallestAllowedLength, unit, true)
  );
  const [smallestWidth, setSmallestWidth] = useState<string>(
    formatDimension(currentDefaults.smallestAllowedWidth, unit, true)
  );
  const [longExp, setLongExp] = useState<string>(
    formatDimension(currentDefaults.longExpansion, unit, true)
  );
  const [shortExp, setShortExp] = useState<string>(
    formatDimension(currentDefaults.shortExpansion, unit, true)
  );
  const [expBehavior, setExpBehavior] = useState<PanelDefaultsSettings['expansionBehavior']>(
    currentDefaults.expansionBehavior
  );

  useEffect(() => {
    if (isOpen) {
      const defs = settings.panelDefaults ?? {
        optimizerPanelRotation: 'Allow Rotation When Sheet Has No Grain',
        panelEdgingThickness: 'Exclude Edging Thickness',
        smallestAllowedLength: 0,
        smallestAllowedWidth: 0,
        longExpansion: 0,
        shortExpansion: 0,
        expansionBehavior: 'Default for Start of Job',
      };
      setPanelRotation(defs.optimizerPanelRotation);
      setEdgingThicknessMode(defs.panelEdgingThickness);
      setSmallestLength(formatDimension(defs.smallestAllowedLength, unit, true));
      setSmallestWidth(formatDimension(defs.smallestAllowedWidth, unit, true));
      setLongExp(formatDimension(defs.longExpansion, unit, true));
      setShortExp(formatDimension(defs.shortExpansion, unit, true));
      setExpBehavior(defs.expansionBehavior);
    }
  }, [isOpen, settings.panelDefaults, unit]);

  if (!isOpen) return null;

  const handleSaveAndClose = () => {
    const parsedSmallestLength = parseDimension(smallestLength, unit) || 0;
    const parsedSmallestWidth = parseDimension(smallestWidth, unit) || 0;
    const parsedLongExp = parseDimension(longExp, unit) || 0;
    const parsedShortExp = parseDimension(shortExp, unit) || 0;

    setSettings((prev) => ({
      ...prev,
      subtractEdgingFromCutSize: edgingThicknessMode === 'Include Edging Thickness',
      panelDefaults: {
        optimizerPanelRotation: panelRotation,
        panelEdgingThickness: edgingThicknessMode,
        smallestAllowedLength: parsedSmallestLength,
        smallestAllowedWidth: parsedSmallestWidth,
        longExpansion: parsedLongExp,
        shortExpansion: parsedShortExp,
        expansionBehavior: expBehavior,
      },
    }));

    onClose();
  };

  const handleRestoreDefaults = () => {
    const zeroStr = formatDimension(0, unit, true);
    setPanelRotation('Allow Rotation When Sheet Has No Grain');
    setEdgingThicknessMode('Exclude Edging Thickness');
    setSmallestLength(zeroStr);
    setSmallestWidth(zeroStr);
    setLongExp(zeroStr);
    setShortExp(zeroStr);
    setExpBehavior('Default for Start of Job');

    setSettings((prev) => ({
      ...prev,
      subtractEdgingFromCutSize: false,
      panelDefaults: {
        optimizerPanelRotation: 'Allow Rotation When Sheet Has No Grain',
        panelEdgingThickness: 'Exclude Edging Thickness',
        smallestAllowedLength: 0,
        smallestAllowedWidth: 0,
        longExpansion: 0,
        shortExpansion: 0,
        expansionBehavior: 'Default for Start of Job',
      },
    }));
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4 select-none font-sans text-[12px]"
      onClick={() => {
        setRotDropdownOpen(false);
        setEdgingDropdownOpen(false);
      }}
    >
      <div
        className="relative w-[clamp(560px,54vw,760px)] max-w-[95vw] max-h-[90vh] border border-[#555] bg-[#f0f0f0] shadow-2xl rounded-[1px] flex flex-col overflow-hidden"
        onClick={(e) => {
          e.stopPropagation();
          setRotDropdownOpen(false);
          setEdgingDropdownOpen(false);
        }}
      >
        {/* 1. Classic Windows Forms Dialog Title Bar */}
        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
          <div className="flex items-center gap-1.5">
            <div className="w-3.5 h-3.5 grid grid-cols-2 gap-0.5">
              <div className="bg-[#0284c7]" />
              <div className="bg-[#e11d48]" />
              <div className="bg-[#16a34a]" />
              <div className="bg-[#f59e0b]" />
            </div>
            <span className="text-[12px] text-[#222]">Panel</span>
          </div>
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2. Header Banner (Exact Replica of media_1793046864900_8b24f8ce.png) */}
        <div className="bg-gradient-to-b from-[#f2f2f2] to-[#dbdbdb] px-4 py-2.5 border-b border-[#bfbfbf] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-[20px] font-normal text-[#111] leading-tight">
              Panel Defaults
            </h2>
            <p className="text-[11px] text-[#333] mt-0.5">
              Please select the default settings for when a new panel is added.
            </p>
          </div>
          <div className="w-5 h-5 rounded-full bg-[#1a73ba] text-white flex items-center justify-center text-[12px] font-bold shadow-xs shrink-0 ml-3">
            ?
          </div>
        </div>

        {/* 3. Modal Body Content */}
        <div className="px-6 py-4 bg-[#f0f0f0] flex-1 space-y-3.5 overflow-visible">
          {/* Group 1: General */}
          <div>
            <div className="relative flex items-center justify-center mb-3">
              <div className="w-full border-t border-[#c5c5c5]" />
              <span className="absolute bg-[#f0f0f0] px-3 text-[12px] text-[#111]">
                General
              </span>
            </div>

            <div className="space-y-2">
              {/* Row 1: Optimizer Panel Rotation (Rich Icon Dropdown) */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Optimizer Panel Rotation
                </label>
                <div className="col-span-8 relative" onClick={(e) => e.stopPropagation()}>
                  {(() => {
                    const rotOptions: Array<{
                      value: PanelDefaultsSettings['optimizerPanelRotation'];
                      title: string;
                      desc: string;
                      icon: string;
                    }> = [
                      {
                        value: 'Never Rotate',
                        title: 'Never Rotate',
                        desc: 'The length of the panel follows the length of the sheet material',
                        icon: '/icons/maxcut/combopiecenorotate.png',
                      },
                      {
                        value: 'Always Allow Rotation',
                        title: 'Always Allow Rotation',
                        desc: 'Rotation of the panel is allowed, regardless of the grain direction of the sheet material',
                        icon: '/icons/maxcut/combopiecerotateregardlessofgrain.png',
                      },
                      {
                        value: 'Allow Rotation When Sheet Has No Grain',
                        title: 'Allow Rotation When Sheet Has No Grain',
                        desc: 'Rotation is allowed only if the sheet material has no grain direction',
                        icon: '/icons/maxcut/combopiecerotateifnograin.png',
                      },
                      {
                        value: 'Force (Always Rotated)',
                        title: 'Force (Always Rotated)',
                        desc: 'The length of the panel follows the width of the sheet material',
                        icon: '/icons/maxcut/combopiecefixedorientationwidthlength.png',
                      },
                    ];
                    const normalized =
                      panelRotation === 'Always Rotate' ? 'Always Allow Rotation' : panelRotation;
                    const selected =
                      rotOptions.find((o) => o.value === normalized) ?? rotOptions[2];
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEdgingDropdownOpen(false);
                            setRotDropdownOpen((v) => !v);
                          }}
                          className={`w-full h-[22px] px-2 border text-left text-[11px] text-[#111] flex items-center justify-between cursor-pointer ${
                            rotDropdownOpen
                              ? 'bg-gradient-to-b from-[#ffd385] to-[#f2952c] border-[#c47a1c]'
                              : 'bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] border-[#7a7a7a] hover:border-[#0078d7]'
                          }`}
                        >
                          <span className="truncate">{selected.title}</span>
                          <span className="text-[9px] ml-2 shrink-0">▾</span>
                        </button>
                        {rotDropdownOpen && (
                          <div className="absolute left-0 right-0 top-full z-50 bg-white border border-[#8e8f8f] shadow-lg">
                            {rotOptions.map((opt) => {
                              const isSel = opt.value === normalized;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setPanelRotation(opt.value);
                                    setRotDropdownOpen(false);
                                  }}
                                  className={`w-full flex items-center gap-3 px-2.5 py-2 text-left cursor-pointer border-b border-[#efefef] last:border-b-0 ${
                                    isSel ? 'bg-[#fff7b2]' : 'bg-white hover:bg-[#fff7b2]'
                                  }`}
                                >
                                  <img
                                    src={opt.icon}
                                    alt=""
                                    className="w-[42px] h-[32px] object-contain shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-[12px] text-[#111] leading-tight">
                                      {opt.title}
                                    </div>
                                    <div className="text-[10.5px] text-[#444] leading-snug mt-0.5">
                                      {opt.desc}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Row 2: Panel Edging Thickness (Rich Icon Dropdown) */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Panel Edging Thickness
                </label>
                <div className="col-span-8 relative" onClick={(e) => e.stopPropagation()}>
                  {(() => {
                    const edgingOpts: Array<{
                      value: PanelDefaultsSettings['panelEdgingThickness'];
                      icon: string;
                    }> = [
                      {
                        value: 'Include Edging Thickness',
                        icon: '/icons/maxcut/comboedgingincluded.png',
                      },
                      {
                        value: 'Exclude Edging Thickness',
                        icon: '/icons/maxcut/comboedgingexcluded.png',
                      },
                    ];
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRotDropdownOpen(false);
                            setEdgingDropdownOpen((v) => !v);
                          }}
                          className={`w-full h-[22px] px-2 border text-left text-[11px] text-[#111] flex items-center justify-between cursor-pointer ${
                            edgingDropdownOpen
                              ? 'bg-gradient-to-b from-[#ffd385] to-[#f2952c] border-[#c47a1c]'
                              : 'bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] border-[#7a7a7a] hover:border-[#0078d7]'
                          }`}
                        >
                          <span className="truncate">{edgingThicknessMode}</span>
                          <span className="text-[9px] ml-2 shrink-0">▾</span>
                        </button>
                        {edgingDropdownOpen && (
                          <div className="absolute left-0 right-0 top-full z-50 bg-white border border-[#8e8f8f] shadow-lg">
                            {edgingOpts.map((opt) => {
                              const isSel = opt.value === edgingThicknessMode;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => {
                                    setEdgingThicknessMode(opt.value);
                                    setEdgingDropdownOpen(false);
                                  }}
                                  className={`w-full flex items-center gap-3 px-3 py-2 text-left cursor-pointer border-b border-[#efefef] last:border-b-0 ${
                                    isSel ? 'bg-[#fff7b2]' : 'bg-white hover:bg-[#fff7b2]'
                                  }`}
                                >
                                  <img
                                    src={opt.icon}
                                    alt=""
                                    className="w-[46px] h-[36px] object-contain shrink-0"
                                  />
                                  <span className="text-[12px] text-[#111]">{opt.value}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Row 3: Smallest Allowed Length */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Smallest Allowed Length
                </label>
                <div className="col-span-8">
                  <input
                    type="text"
                    value={smallestLength}
                    onChange={(e) => setSmallestLength(e.target.value)}
                    className="w-full h-[21px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  />
                </div>
              </div>

              {/* Row 4: Smallest Allowed Width */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Smallest Allowed Width
                </label>
                <div className="col-span-8">
                  <input
                    type="text"
                    value={smallestWidth}
                    onChange={(e) => setSmallestWidth(e.target.value)}
                    className="w-full h-[21px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Group 2: Panel Expansions */}
          <div>
            <div className="relative flex items-center justify-center mb-3">
              <div className="w-full border-t border-[#c5c5c5]" />
              <span className="absolute bg-[#f0f0f0] px-3 text-[12px] text-[#111]">
                Panel Expansions
              </span>
            </div>

            <div className="space-y-2">
              {/* Row 1: Long Expansion */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Long Expansion
                </label>
                <div className="col-span-8">
                  <input
                    type="text"
                    value={longExp}
                    onChange={(e) => setLongExp(e.target.value)}
                    className="w-full h-[21px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  />
                </div>
              </div>

              {/* Row 2: Short Expansion */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Short Expansion
                </label>
                <div className="col-span-8">
                  <input
                    type="text"
                    value={shortExp}
                    onChange={(e) => setShortExp(e.target.value)}
                    className="w-full h-[21px] border border-[#7f9db9] bg-white px-2 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  />
                </div>
              </div>

              {/* Row 3: Expansion Behavior */}
              <div className="grid grid-cols-12 items-center gap-3">
                <label className="col-span-4 text-[11px] text-[#111] text-right whitespace-nowrap">
                  Expansion Behavior
                </label>
                <div className="col-span-8">
                  <select
                    value={expBehavior}
                    onChange={(e) =>
                      setExpBehavior(e.target.value as PanelDefaultsSettings['expansionBehavior'])
                    }
                    className="w-full h-[21px] border border-[#7f9db9] bg-white px-2 py-0 text-[11px] text-[#111] focus:outline-none focus:border-[#0078d7]"
                  >
                    <option>Default for Start of Job</option>
                    <option>Always Prompt</option>
                    <option>Apply to All Panels</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Footer Bar */}
        <div className="relative px-6 py-3 bg-[#f0f0f0] flex items-center justify-between">
          <div className="w-16" /> {/* Spacer */}
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="text-[11px] text-[#0000ee] underline hover:text-[#0000aa] cursor-pointer"
          >
            Restore Defaults
          </button>
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="w-[75px] h-[23px] border border-[#8e8f8f] bg-gradient-to-b from-[#f4f4f4] to-[#dcdcdc] hover:from-[#e5f1fb] hover:to-[#cce4f7] hover:border-[#0078d7] active:from-[#c8e2ff] active:to-[#99cbff] text-[11px] text-[#111] rounded-[1px] shadow-[0_1px_1px_rgba(0,0,0,0.1)] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
