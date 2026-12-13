import React, { useState, useEffect, useRef } from 'react';
import { Settings, Globe, X } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import {
  UnitSystem,
  OptimizationMode,
  WastagePlacement,
  PanelLabellingType,
  PanelIdDisplay,
} from '../core/types';
import { formatDimension, parseDimension } from '../core/units';
import { MAX_SHEET_TURNS, normalizeSheetTurns } from '../core/optimizationMethod';
import { MaxCutLogo } from './MaxCutLogo';

interface SetupWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReOptimize?: () => void;
}

type WizardStep =
  | 'settings_selector'
  | 'language'
  | 'measurement'
  | 'industry'
  | 'size_of_business'
  | 'theme'
  | 'optimization_method'
  | 'saw_kerf'
  | 'wastage_placement'
  | 'panel_labelling'
  | 'sheet_trim'
  | 'tax_setting'
  | 'panel_defaults'
  | 'edging_defaults'
  | 're_optimize_prompt';

interface LanguageOption {
  native: string;
  english: string;
  code: string;
}

const LANGUAGES: LanguageOption[] = [
  { native: 'I speak English', english: 'English (Great Britain)', code: 'en-GB' },
  { native: 'I speak English', english: 'English (United States)', code: 'en-US' },
  { native: 'Ek praat Afrikaans', english: 'Afrikaans (South Africa)', code: 'af' },
  { native: 'أنا أتحدث العربية', english: 'Arabic', code: 'ar' },
  { native: 'Аз говоря български', english: 'Bulgarian (Bulgaria)', code: 'bg' },
  { native: 'Mluvím česky', english: 'Czech (Czech Republic)', code: 'cs' },
  { native: 'Jeg taler dansk', english: 'Danish (Denmark)', code: 'da' },
  { native: 'Ich spreche Deutsch', english: 'German (Germany)', code: 'de' },
  { native: 'Hablo Español', english: 'Spanish', code: 'es-ES' },
  { native: 'Je parle Français', english: 'French', code: 'fr' },
  { native: 'אני מדבר עברית', english: 'Hebrew', code: 'he' },
  { native: 'Én beszélek magyarul', english: 'Hungarian (Hungary)', code: 'hu' },
  { native: 'Parlo italiano', english: 'Italian (Italy)', code: 'it' },
  { native: '私が日本語を話す', english: 'Japanese (Japan)', code: 'ja' },
  { native: 'Ik spreek Nederlands', english: 'Dutch', code: 'nl' },
  { native: 'Mówię po polsku', english: 'Polish (Poland)', code: 'pl' },
  { native: 'Falo Português', english: 'Portuguese (Brazil)', code: 'pt-BR' },
  { native: 'Falo Português', english: 'Portuguese', code: 'pt-PT' },
  { native: 'Vorbesc limba română', english: 'Romanian (Romania)', code: 'ro' },
  { native: 'Я говорю на русском', english: 'Russian (Russia)', code: 'ru' },
  { native: 'Govorim Slovensko', english: 'Slovenian (Slovenia)', code: 'sl' },
];

interface MeasurementOption {
  id: string;
  name: string;
  example: string;
  unitSystem: UnitSystem;
}

const MEASUREMENT_TYPES: MeasurementOption[] = [
  { id: 'generic', name: 'Generic', example: '123.4', unitSystem: 'mm' },
  { id: 'mm', name: 'Millimetres', example: '123.4mm', unitSystem: 'mm' },
  { id: 'cm', name: 'Centimeters', example: '123.4cm', unitSystem: 'cm' },
  { id: 'in_frac_32', name: 'Inches - Precision 32', example: '12 31/32"', unitSystem: 'in_frac' },
  { id: 'in_frac_64', name: 'Inches - Precision 64', example: '12 63/64"', unitSystem: 'in_frac' },
  { id: 'in_dec', name: 'Inches - Precision Decimal', example: '12.94"', unitSystem: 'in_dec' },
  { id: 'feet_32', name: 'Feet - Precision 32', example: "1' 12 31/32\"", unitSystem: 'in_frac' },
  { id: 'feet_dec', name: 'Feet - Decimal Precision', example: "1' 12.94\"", unitSystem: 'in_dec' },
];

const INDUSTRY_OPTIONS = [
  { id: 'cabinetmaking', label: 'Professional Cabinetmaking / Joinery', defaultChecked: true },
  { id: 'commercial', label: 'Commercial shop fitting / Office fit-out', defaultChecked: true },
  { id: 'kitchens', label: 'Kitchens', defaultChecked: true },
  { id: 'manufacturer', label: 'Manufacturer', defaultChecked: true },
  { id: 'cutedge', label: 'Cut and Edge Supplier', defaultChecked: true },
  { id: 'granite', label: 'Granite / Marble Supplier', defaultChecked: true },
  { id: 'glass', label: 'Glass Supplier', defaultChecked: false },
  { id: 'metal', label: 'Metal Fabricator', defaultChecked: false },
  { id: 'windows', label: 'Windows, Doors and Facades', defaultChecked: false },
  { id: 'hobbyist', label: 'Hobbyist', defaultChecked: false },
  { id: 'other', label: 'Other', defaultChecked: false },
  { id: 'prefer_not', label: 'I would prefer not to say', defaultChecked: false },
];

const BUSINESS_SIZES = [
  'Just me',
  '1 to 3 employees',
  '4 to 9 employees',
  '10 to 19 employees',
  '20 to 99 employees',
  '100+ employees',
  'I would prefer not to say',
];

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  isOpen,
  onClose,
  onReOptimize,
}) => {
  const { unit, setUnit, settings, setSettings, materials, setMaterials, setActiveTab } =
    useProjectStore();

  const [step, setStep] = useState<WizardStep>('settings_selector');
  const [setupMode, setSetupMode] = useState<'simple' | 'detailed'>('detailed');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('en-US');
  const [selectedMeasurement, setSelectedMeasurement] = useState<string>('Millimetres');
  const [selectedIndustries, setSelectedIndustries] = useState<Record<string, boolean>>({
    cabinetmaking: true,
    commercial: true,
    kitchens: true,
    manufacturer: true,
    cutedge: true,
    granite: true,
    glass: false,
    metal: false,
    windows: false,
    hobbyist: false,
    other: false,
    prefer_not: false,
  });
  const [selectedBusinessSize, setSelectedBusinessSize] = useState<string>('1 to 3 employees');
  const [selectedTheme, setSelectedTheme] = useState<'classic' | 'dark'>('classic');

  // Optimization method state
  const [selectedMethod, setSelectedMethod] = useState<OptimizationMode>(settings.mode || 'normal');
  const [multiStageLevels, setMultiStageLevels] = useState<number>(2);

  // Saw Kerf state
  const currentKerf = materials[0]?.kerf ?? 3.5 / 25.4;
  const [kerfInput, setKerfInput] = useState<string>(formatDimension(currentKerf, unit, true));

  // Wastage placement state
  const [selectedWastage, setSelectedWastage] = useState<WastagePlacement>(
    settings.wastagePlacement || 'maximize'
  );

  // Panel labelling state
  const [screenLabelling, setScreenLabelling] = useState<PanelLabellingType>(
    settings.diagramLabelling || 'numbers'
  );
  const [repLabelling, setRepLabelling] = useState<PanelLabellingType>(
    settings.reportLabelling || 'numbers'
  );
  const [panelIdDisp, setPanelIdDisp] = useState<PanelIdDisplay>(
    settings.panelIdDisplay || 'none'
  );

  // Sheet trim state
  const [trimTop, setTrimTop] = useState(
    formatDimension(materials[0]?.trimTop ?? 10 / 25.4, unit, true)
  );
  const [trimBottom, setTrimBottom] = useState(
    formatDimension(materials[0]?.trimBottom ?? 10 / 25.4, unit, true)
  );
  const [trimLeft, setTrimLeft] = useState(
    formatDimension(materials[0]?.trimLeft ?? 10 / 25.4, unit, true)
  );
  const [trimRight, setTrimRight] = useState(
    formatDimension(materials[0]?.trimRight ?? 10 / 25.4, unit, true)
  );

  // Tax settings state
  const [taxPercent, setTaxPercent] = useState<number>(settings.taxPercent || 15);
  const [taxRegNo, setTaxRegNo] = useState<string>('');

  // Panel defaults state (Screenshot 2: media_1792980635687_7792f06a.png)
  const [panelRotation, setPanelRotation] = useState<string>('Allow Rotation When Sheet Has No Grain');
  const [panelEdgingThicknessMode, setPanelEdgingThicknessMode] = useState<string>('Include Edging Thickness');
  const [smallestAllowedLength, setSmallestAllowedLength] = useState<string>('0 mm');
  const [smallestAllowedWidth, setSmallestAllowedWidth] = useState<string>('0 mm');
  const [longExpansion, setLongExpansion] = useState<string>('0 mm');
  const [shortExpansion, setShortExpansion] = useState<string>('0 mm');
  const [expansionBehavior, setExpansionBehavior] = useState<string>('Default for Start of Job');

  // Edging defaults state (Screenshot 3: media_1792980691881_2ebe2527.png)
  const [machiningCharge, setMachiningCharge] = useState<string>('None');

  // Re-Optimize prompt modal state
  const [showReOptimizeModal, setShowReOptimizeModal] = useState<boolean>(false);
  const isInitializedRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      if (!isInitializedRef.current) {
        isInitializedRef.current = true;
        setStep('settings_selector');
        setSetupMode('detailed');
        setSelectedLanguage('en-US');
        setSelectedMeasurement(
          unit === 'mm'
            ? 'Millimetres'
            : unit === 'cm'
            ? 'Centimeters'
            : 'Inches - Precision 32'
        );
        setSelectedBusinessSize('1 to 3 employees');
        setSelectedTheme('classic');
        setSelectedMethod(settings.mode || 'normal');
        setMultiStageLevels(2);
        setKerfInput(formatDimension(currentKerf, unit, true));
        setSelectedWastage(settings.wastagePlacement || 'maximize');
        setScreenLabelling(settings.diagramLabelling || 'numbers');
        setRepLabelling(settings.reportLabelling || 'numbers');
        setPanelIdDisp(settings.panelIdDisplay || 'none');
        setShowReOptimizeModal(false);
      }
    } else {
      isInitializedRef.current = false;
      setShowReOptimizeModal(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTutorialsClick = () => {
    alert(
      'MaxCut Setup Tutorials:\n\n' +
        '1. Getting Started: How to configure units, materials, and workshop preferences.\n' +
        '2. Sheet Layouts: Best practices for blade kerf, trim settings, and multistage nesting.\n' +
        '3. Import / Export: Integrating with CSV, Cabinet Vision, and CAD formats.'
    );
  };

  const handleFinishWizard = () => {
    const matched = MEASUREMENT_TYPES.find((m) => m.name === selectedMeasurement);
    const targetUnit = matched ? matched.unitSystem : unit;
    if (matched) {
      setUnit(matched.unitSystem);
    }

    const parsedKerf = parseDimension(kerfInput, targetUnit);
    const parsedTTop = parseDimension(trimTop, targetUnit);
    const parsedTBottom = parseDimension(trimBottom, targetUnit);
    const parsedTLeft = parseDimension(trimLeft, targetUnit);
    const parsedTRight = parseDimension(trimRight, targetUnit);

    setMaterials((prev) =>
      prev.map((m) => ({
        ...m,
        kerf: !m.overrideKerf && parsedKerf !== null && parsedKerf >= 0 ? parsedKerf : m.kerf,
        trimTop: !m.overrideTrim && parsedTTop !== null ? Math.max(0, parsedTTop) : m.trimTop,
        trimBottom: !m.overrideTrim && parsedTBottom !== null ? Math.max(0, parsedTBottom) : m.trimBottom,
        trimLeft: !m.overrideTrim && parsedTLeft !== null ? Math.max(0, parsedTLeft) : m.trimLeft,
        trimRight: !m.overrideTrim && parsedTRight !== null ? Math.max(0, parsedTRight) : m.trimRight,
      }))
    );

    const subtractEdging =
      panelEdgingThicknessMode === 'Include Edging Thickness' ||
      panelEdgingThicknessMode === 'Subtract Edging Thickness';

    setSettings((prev) => ({
      ...prev,
      language: selectedLanguage,
      theme: selectedTheme,
      mode: selectedMethod,
      multiStageLevels: normalizeSheetTurns(multiStageLevels, 2),
      wastagePlacement: selectedWastage,
      diagramLabelling: screenLabelling,
      reportLabelling: repLabelling,
      panelIdDisplay: panelIdDisp,
      taxPercent: taxPercent,
      taxSettings: {
        ...(prev.taxSettings || {
          applyTax1: true,
          tax1Name: 'VAT',
          tax1Percent: taxPercent,
          applyTax2: false,
          tax2Name: 'Tax 2',
          tax2Percent: 0,
          applyTax2ToTax1: false,
          taxInclusive: false,
        }),
        applyTax1: taxPercent > 0,
        tax1Percent: taxPercent,
      },
      companyProfile: prev.companyProfile
        ? { ...prev.companyProfile, vatNumber: taxRegNo || prev.companyProfile.vatNumber }
        : undefined,
      subtractEdgingFromCutSize: subtractEdging,
      panelDefaults: {
        optimizerPanelRotation: panelRotation as
          | 'Allow Rotation When Sheet Has No Grain'
          | 'Never Rotate'
          | 'Always Rotate',
        panelEdgingThickness: subtractEdging ? 'Include Edging Thickness' : 'Exclude Edging Thickness',
        smallestAllowedLength: parseDimension(smallestAllowedLength, targetUnit) ?? 0,
        smallestAllowedWidth: parseDimension(smallestAllowedWidth, targetUnit) ?? 0,
        longExpansion: parseDimension(longExpansion, targetUnit) ?? 0,
        shortExpansion: parseDimension(shortExpansion, targetUnit) ?? 0,
        expansionBehavior: expansionBehavior as
          | 'Default for Start of Job'
          | 'Always Prompt'
          | 'Apply to All Panels',
      },
    }));

    setStep('re_optimize_prompt');
    setShowReOptimizeModal(true);
  };

  const handleConfirmReOptimize = () => {
    setShowReOptimizeModal(false);
    onClose();
    if (onReOptimize) {
      onReOptimize();
    }
    setActiveTab('layout');
  };

  const handleDismissReOptimize = () => {
    setShowReOptimizeModal(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/40 backdrop-blur-[0.5px] select-none font-sans p-4">
      {/* ============================================================== */}
      {/* RE-OPTIMIZE PROMPT MODAL (Pops up when wizard finishes)         */}
      {/* ============================================================== */}
      {showReOptimizeModal || step === 're_optimize_prompt' ? (
        <div className="w-[clamp(440px,32vw,560px)] max-w-[95vw] max-h-[90vh] rounded-[6px] border border-[#707070] bg-[#f0f0f0] shadow-2xl overflow-hidden flex flex-col text-[12px] text-[#111]">
          {/* Title Bar */}
          <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8]">
            <div className="flex items-center gap-1.5">
              <MaxCutLogo size={16} className="w-4 h-4 rounded-[1px]" />
              <span className="text-[12px] text-[#222] font-semibold">Re-Optimize Layouts</span>
            </div>
            <button
              type="button"
              onClick={handleDismissReOptimize}
              className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Banner */}
          <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-3 border-b border-[#bebebe]">
            <h2 className="text-[18px] font-normal text-[#111]">Optimization Settings Updated</h2>
            <p className="text-[12px] text-[#444] mt-0.5">
              Your new workshop setup and layout preferences have been saved.
            </p>
          </div>

          {/* Body */}
          <div className="p-5 bg-white space-y-3">
            <p className="text-[12px] text-[#222]">
              Would you like to re-optimize all layouts now using your updated saw kerf, optimization method, and sheet trimming settings?
            </p>
          </div>

          {/* Footer */}
          <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleConfirmReOptimize}
              className="px-4 py-1 border border-[#0078d7] bg-[#0078d7] text-white hover:bg-[#0063b1] text-[12px] rounded-[2px] shadow-xs cursor-pointer font-medium inline-flex items-center gap-1.5"
            >
              <MaxCutLogo size={14} className="w-3.5 h-3.5 rounded-[1px]" />
              <span>Re-Optimize Now</span>
            </button>
            <button
              type="button"
              onClick={handleDismissReOptimize}
              className="px-4 py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
      ) : (
        <div className="w-[clamp(600px,46vw,840px)] max-w-[95vw] h-[clamp(480px,68vh,700px)] max-h-[92vh] rounded-[6px] border border-[#707070] bg-white shadow-2xl overflow-hidden flex flex-col text-[12px] text-[#111]">

          {/* ============================================================== */}
          {/* STEP 1: Settings Selector                                      */}
          {/* ============================================================== */}
          {step === 'settings_selector' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Settings Selector</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="relative bg-gradient-to-b from-[#4a4a4a] to-[#383838] px-6 py-8 text-center text-white shrink-0 overflow-hidden">
                <svg viewBox="0 0 200 200" className="absolute inset-0 m-auto w-48 h-48 opacity-15 pointer-events-none">
                  <circle cx="100" cy="100" r="75" fill="none" stroke="#ffffff" strokeWidth="10" strokeDasharray="8 6" />
                  <circle cx="100" cy="100" r="30" fill="#ffffff" />
                </svg>
                <h1 className="relative text-[26px] font-normal tracking-wide text-white drop-shadow-sm">
                  Lets Get Started!
                </h1>
              </div>

              <div className="p-6 bg-white flex-1 min-h-0 space-y-4 overflow-y-auto">
                <p className="text-[12px] text-[#222]">
                  MaxCut will step you through a first time setup, how would you like to configure your settings?
                </p>
                <div className="space-y-3 pt-2 pl-4">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="setupMode"
                      value="simple"
                      checked={setupMode === 'simple'}
                      onChange={() => setSetupMode('simple')}
                      className="w-4 h-4 text-[#0078d7] cursor-pointer"
                    />
                    <span>Simple Setup</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="setupMode"
                      value="detailed"
                      checked={setupMode === 'detailed'}
                      onChange={() => setSetupMode('detailed')}
                      className="w-4 h-4 text-[#0078d7] cursor-pointer"
                    />
                    <span>Detailed Setup</span>
                  </label>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('language')}
                    className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                  >
                    Start
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 2: Language Selector                                      */}
          {/* ============================================================== */}
          {step === 'language' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#0284c7]" />
                  <span className="text-[12px] text-[#222]">Language Selector</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col space-y-2">
                <p className="text-[12px] text-[#111] shrink-0 font-normal">What language do you speak?</p>
                <div className="flex-1 min-h-0 border border-[#8c8c8c] bg-white overflow-y-auto outline-none">
                  {LANGUAGES.map((lang) => {
                    const isSelected = selectedLanguage === lang.code;
                    return (
                      <div
                        key={`${lang.code}-${lang.english}`}
                        onClick={() => setSelectedLanguage(lang.code)}
                        onDoubleClick={() => {
                          setSelectedLanguage(lang.code);
                          setStep('measurement');
                        }}
                        className={`flex items-center px-3 py-1 cursor-pointer transition select-none ${
                          isSelected
                            ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                            : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                        }`}
                      >
                        <div className="w-[180px] shrink-0 font-normal">{lang.native}</div>
                        <div className="flex-1 font-normal truncate pr-2">{lang.english}</div>
                        <div className="w-16 text-right font-normal text-[#333] shrink-0">{lang.code}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('measurement')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 3: Measurement Selector                                   */}
          {/* ============================================================== */}
          {step === 'measurement' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 grid grid-cols-2 gap-0.5">
                    <div className="bg-[#0284c7]" />
                    <div className="bg-[#e11d48]" />
                    <div className="bg-[#16a34a]" />
                    <div className="bg-[#f59e0b]" />
                  </div>
                  <span className="text-[12px] text-[#222]">Measurement Selector</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col space-y-2">
                <p className="text-[12px] text-[#111] shrink-0 font-normal">Select the measurement type</p>
                <div className="flex-1 min-h-0 border border-[#8c8c8c] bg-white overflow-y-auto">
                  <div className="flex items-center px-3 py-1 bg-[#f5f5f5] border-b border-[#d4d4d4] text-[12px] text-[#333] font-normal sticky top-0">
                    <div className="w-72">Measurement Type</div>
                    <div>Example</div>
                  </div>
                  {MEASUREMENT_TYPES.map((m) => {
                    const isSelected = selectedMeasurement === m.name;
                    return (
                      <div
                        key={m.name}
                        onClick={() => setSelectedMeasurement(m.name)}
                        onDoubleClick={() => {
                          setSelectedMeasurement(m.name);
                          setStep('industry');
                        }}
                        className={`flex items-center px-3 py-1 cursor-pointer transition select-none ${
                          isSelected
                            ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                            : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                        }`}
                      >
                        <div className="w-72 font-normal">{m.name}</div>
                        <div className="font-normal">{m.example}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('industry')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 4: Industry Types                                         */}
          {/* ============================================================== */}
          {step === 'industry' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <span className="text-[12px] text-[#222]">Industry Types</span>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col space-y-3 overflow-y-auto">
                <p className="text-[12px] text-[#222] leading-relaxed shrink-0">
                  MaxCut Business Edition 2.9.6.8 unlocks full commercial costing, multi-tax quoting, custom branding, and unlimited workshop productivity.{' '}
                  <a href="#terms" onClick={(e) => { e.preventDefault(); alert('Terms of Use: Free for personal and evaluation use.'); }} className="text-[#0066cc] hover:underline">
                    View our terms of use.
                  </a>{' '}
                  In order to help us to prioritise future development of features we would like to know what type of work you use MaxCut for:
                </p>

                <div className="space-y-2 pt-1 pl-2">
                  {INDUSTRY_OPTIONS.map((ind) => (
                    <label key={ind.id} className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedIndustries[ind.id])}
                        onChange={(e) =>
                          setSelectedIndustries((prev) => ({ ...prev, [ind.id]: e.target.checked }))
                        }
                        className="w-4 h-4 rounded-[2px] text-[#0078d7] border-[#767676] cursor-pointer"
                      />
                      <span className="text-[12px] text-[#111]">{ind.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setStep('size_of_business')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 5: Size Of Business                                       */}
          {/* ============================================================== */}
          {step === 'size_of_business' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <span className="text-[12px] text-[#222]">Size Of Business</span>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col space-y-2">
                <p className="text-[12px] text-[#111] shrink-0 font-normal">How big is your business?</p>
                <div className="border border-[#8c8c8c] bg-white flex-1 min-h-0 p-0.5 overflow-y-auto">
                  {BUSINESS_SIZES.map((sz) => {
                    const isSelected = selectedBusinessSize === sz;
                    return (
                      <div
                        key={sz}
                        onClick={() => setSelectedBusinessSize(sz)}
                        onDoubleClick={() => setStep('theme')}
                        className={`px-2 py-1 text-[12px] cursor-pointer transition select-none ${
                          isSelected
                            ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                            : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                        }`}
                      >
                        {sz}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setStep('theme')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 6: Theme Selector (media_1792980419014_17e3522c.png)      */}
          {/* ============================================================== */}
          {step === 'theme' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 grid grid-cols-2 gap-0.5">
                    <div className="bg-[#0284c7]" />
                    <div className="bg-[#e11d48]" />
                    <div className="bg-[#16a34a]" />
                    <div className="bg-[#f59e0b]" />
                  </div>
                  <span className="text-[12px] text-[#222]">Theme Selector</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col">
                <div className="grid grid-cols-2 gap-3 flex-1 min-h-0">
                  {/* Left Column: Theme List */}
                  <div className="flex flex-col min-h-0">
                    <p className="text-[12px] text-[#111] mb-1 font-normal">Select your theme.</p>
                    <div className="border border-[#8c8c8c] bg-white flex-1 min-h-0 p-0.5">
                      {(['classic', 'dark'] as const).map((th) => {
                        const isSelected = selectedTheme === th;
                        const label = th === 'classic' ? 'MaxCut Classic' : 'MaxCut Dark';
                        return (
                          <div
                            key={th}
                            onClick={() => setSelectedTheme(th)}
                            onDoubleClick={() => setStep('optimization_method')}
                            className={`px-2 py-1 text-[12px] cursor-pointer transition select-none ${
                              isSelected
                                ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                                : 'border border-transparent hover:bg-[#e5f1fb] text-[#111]'
                            }`}
                          >
                            {label}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Column: Theme Preview (Matches Screenshot 1) */}
                  <div className="flex flex-col min-h-0">
                    <p className="text-[12px] text-[#111] mb-1 font-normal">Preview</p>
                    <div className="border border-[#8c8c8c] bg-[#e0e0e0] flex-1 min-h-0 p-3 space-y-3 flex flex-col justify-between overflow-hidden">
                      <div className="text-[18px] font-semibold text-[#111]">Preview</div>
                      {/* Top Preview Sub-box */}
                      <div className="border border-[#8c8c8c] bg-white p-2">
                        <div className="text-[11px] text-[#555] mb-1">Preview</div>
                        <div className="border border-[#ccc] bg-white p-2 text-[12px] text-[#333]">
                          Preview
                        </div>
                      </div>
                      {/* Bottom Preview Sub-box */}
                      <div className="border border-[#8c8c8c] bg-white p-2">
                        <div className="text-[11px] text-[#555] mb-1">Preview</div>
                        <div className="space-y-1">
                          {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="flex items-center justify-between text-[11px]">
                              <span>Preview</span>
                              <div className="w-32 border border-[#ccc] bg-white px-1.5 py-0.5 text-[#333]">
                                Preview
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('optimization_method')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 7: Optimization Method                                    */}
          {/* ============================================================== */}
          {step === 'optimization_method' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Optimization Method</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2 border-b border-[#bebebe] flex items-center justify-between shrink-0">
                <div>
                  <h2 className="text-[18px] font-normal text-[#111]">Optimization Method</h2>
                  <p className="text-[11px] text-[#444]">Choose your optimization preferences</p>
                </div>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col space-y-3 overflow-y-auto">
                <p className="text-[12px] text-[#111]">Which optimization method do you prefer?</p>
                <div className="grid grid-cols-2 gap-3 h-[180px]">
                  <div className="border border-[#7a7a7a] bg-white overflow-y-auto">
                    {[
                      { id: 'normal', label: 'Normal' },
                      { id: 'length_first', label: 'Multistage - First cut follows sheet length' },
                      { id: 'width_first', label: 'Multistage - First cut follows sheet width' },
                    ].map((m) => (
                      <div
                        key={m.id}
                        onClick={() => setSelectedMethod(m.id as OptimizationMode)}
                        className={`px-2.5 py-1.5 cursor-pointer text-[12px] select-none ${
                          selectedMethod === m.id
                            ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                            : 'hover:bg-[#f0f6fc] text-[#111]'
                        }`}
                      >
                        {m.label}
                      </div>
                    ))}
                  </div>

                  <div className="border border-[#7a7a7a] bg-white flex items-center justify-center p-2">
                    <svg viewBox="0 0 150 100" className="w-40 h-28 border border-[#222] bg-white shadow-xs">
                      {selectedMethod === 'normal' && (
                        <g>
                          <rect x="0" y="16" width="38" height="42" fill="#c53030" stroke="#222" strokeWidth="1" />
                          <rect x="38" y="16" width="70" height="30" fill="#337ab7" stroke="#222" strokeWidth="1" />
                          <rect x="108" y="16" width="42" height="20" fill="#d02f82" stroke="#222" strokeWidth="1" />
                          <rect x="108" y="36" width="42" height="24" fill="#6f5499" stroke="#222" strokeWidth="1" />
                          <rect x="86" y="60" width="64" height="26" fill="#91b94d" stroke="#222" strokeWidth="1" />
                        </g>
                      )}
                      {selectedMethod === 'length_first' && (
                        <g>
                          <rect x="0" y="16" width="58" height="22" fill="#91b94d" stroke="#222" strokeWidth="1" />
                          <rect x="58" y="16" width="24" height="22" fill="#76a82f" stroke="#222" strokeWidth="1" />
                          <rect x="82" y="16" width="68" height="22" fill="#91b94d" stroke="#222" strokeWidth="1" />
                          <rect x="0" y="38" width="46" height="22" fill="#c53030" stroke="#222" strokeWidth="1" />
                          <rect x="46" y="38" width="54" height="22" fill="#a82020" stroke="#222" strokeWidth="1" />
                          <rect x="0" y="60" width="36" height="25" fill="#337ab7" stroke="#222" strokeWidth="1" />
                          <rect x="36" y="60" width="34" height="19" fill="#1e60b0" stroke="#222" strokeWidth="1" />
                          <rect x="70" y="60" width="50" height="19" fill="#337ab7" stroke="#222" strokeWidth="1" />
                        </g>
                      )}
                      {selectedMethod === 'width_first' && (
                        <g>
                          <rect x="0" y="14" width="56" height="23" fill="#91b94d" stroke="#222" strokeWidth="1" />
                          <rect x="0" y="37" width="48" height="23" fill="#76a82f" stroke="#222" strokeWidth="1" />
                          <rect x="0" y="60" width="38" height="25" fill="#91b94d" stroke="#222" strokeWidth="1" />
                          <rect x="56" y="14" width="25" height="44" fill="#c53030" stroke="#222" strokeWidth="1" />
                          <rect x="56" y="58" width="20" height="27" fill="#a82020" stroke="#222" strokeWidth="1" />
                          <rect x="81" y="14" width="54" height="34" fill="#337ab7" stroke="#222" strokeWidth="1" />
                          <rect x="81" y="48" width="22" height="17" fill="#1e60b0" stroke="#222" strokeWidth="1" />
                          <rect x="81" y="65" width="36" height="20" fill="#337ab7" stroke="#222" strokeWidth="1" />
                        </g>
                      )}
                    </svg>
                  </div>
                </div>

                <div className="pt-2">
                  <p className="text-[12px] text-[#111] mb-1">What is the maximum number of turns per sheet?</p>
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] text-[#111]">Multi Stage Levels</span>
                    <input
                      type="number"
                      min={1}
                      max={MAX_SHEET_TURNS}
                      value={multiStageLevels}
                      onChange={(e) => setMultiStageLevels(Number(e.target.value) || 2)}
                      className="w-16 border border-[#8e8f8f] bg-white px-2 py-0.5 text-center text-[12px]"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('saw_kerf')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 8: Saw Kerf                                               */}
          {/* ============================================================== */}
          {step === 'saw_kerf' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Saw Kerf</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2 border-b border-[#bebebe] shrink-0">
                <h2 className="text-[18px] font-normal text-[#111]">Saw Kerf</h2>
                <p className="text-[11px] text-[#444]">What is your saw kerf?</p>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col space-y-3">
                <div className="grid grid-cols-2 gap-3 flex-1 min-h-0">
                  <div className="border border-[#8c8c8c] bg-white p-2">
                    <input
                      type="text"
                      value={kerfInput}
                      onChange={(e) => setKerfInput(e.target.value)}
                      className="w-full border border-[#0078d7] bg-white px-2 py-1 text-[12px] outline-none"
                    />
                  </div>
                  <div className="border border-[#8c8c8c] bg-white flex items-center justify-center p-3">
                    <svg viewBox="0 0 240 180" className="w-48 h-36 drop-shadow-md">
                      <polygon points="50,90 88,74 112,112 75,128" fill="#2c1d10" stroke="#1a0f07" strokeWidth="1" />
                      <polygon points="120,70 158,54 186,94 148,110" fill="#2c1d10" stroke="#1a0f07" strokeWidth="1" />
                      <polygon points="132,140 132,129 126,129 135,112 144,129 138,129 138,140" fill="#ea580c" stroke="#c2410c" strokeWidth="1" />
                    </svg>
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('wastage_placement')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 9: Wastage Placement                                      */}
          {/* ============================================================== */}
          {step === 'wastage_placement' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Wastage Placement</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2 border-b border-[#bebebe] shrink-0">
                <h2 className="text-[18px] font-normal text-[#111]">Wastage Placement</h2>
                <p className="text-[11px] text-[#444]">Where would you like your wastage placed?</p>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 flex flex-col">
                <div className="grid grid-cols-2 gap-3 flex-1 min-h-0">
                  <div className="border border-[#8c8c8c] bg-white p-0.5">
                    {(['maximize', 'group_bottom'] as const).map((opt) => (
                      <div
                        key={opt}
                        onClick={() => setSelectedWastage(opt)}
                        className={`px-2 py-1 text-[12px] cursor-pointer transition select-none ${
                          selectedWastage === opt
                            ? 'bg-[#cce8ff] border border-[#0078d7] text-[#111]'
                            : 'hover:bg-[#e5f1fb] text-[#111]'
                        }`}
                      >
                        {opt === 'maximize' ? 'Maximize' : 'Group at Bottom'}
                      </div>
                    ))}
                  </div>

                  <div className="border border-[#8c8c8c] bg-white flex flex-col items-center justify-center p-3 relative">
                    <span className="absolute top-2 text-[12px] text-[#333]">
                      {selectedWastage === 'maximize' ? 'Maximize' : 'Group at Bottom'}
                    </span>
                    <svg viewBox="0 0 160 110" className="w-40 h-28 border border-[#222] bg-white mt-4 shadow-xs">
                      {selectedWastage === 'group_bottom' ? (
                        <g>
                          <rect x="0" y="0" width="66" height="24" fill="#cc3333" stroke="#222" strokeWidth="1" />
                          <rect x="66" y="0" width="48" height="24" fill="#6f5499" stroke="#222" strokeWidth="1" />
                          <rect x="114" y="0" width="46" height="38" fill="#91b94d" stroke="#222" strokeWidth="1" />
                          <rect x="0" y="24" width="38" height="24" fill="#d02f82" stroke="#222" strokeWidth="1" />
                          <rect x="38" y="24" width="76" height="32" fill="#337ab7" stroke="#222" strokeWidth="1" />
                        </g>
                      ) : (
                        <g>
                          <rect x="0" y="0" width="40" height="46" fill="#cc3333" stroke="#222" strokeWidth="1" />
                          <rect x="40" y="0" width="78" height="32" fill="#337ab7" stroke="#222" strokeWidth="1" />
                          <rect x="118" y="0" width="42" height="20" fill="#d02f82" stroke="#222" strokeWidth="1" />
                          <rect x="118" y="20" width="42" height="24" fill="#6f5499" stroke="#222" strokeWidth="1" />
                          <rect x="94" y="44" width="66" height="28" fill="#91b94d" stroke="#222" strokeWidth="1" />
                        </g>
                      )}
                    </svg>
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('panel_labelling')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 10: Panel Optimization Labelling                          */}
          {/* ============================================================== */}
          {step === 'panel_labelling' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Panel Optimization Labelling</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2 border-b border-[#bebebe] shrink-0">
                <h2 className="text-[18px] font-normal text-[#111]">Panel Optimization Labelling</h2>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 space-y-3 overflow-y-auto">
                <div>
                  <p className="text-[11px] text-[#111] mb-1">How would you like your panels labeled on the screen diagram?</p>
                  <div className="grid grid-cols-2 gap-2 h-20">
                    <div className="border border-[#8c8c8c] bg-white p-0.5 overflow-y-auto">
                      {(['Letters', 'Numbers', 'Panel Name', 'Panel Name + Group Name'] as const).map((lbl) => {
                        const id = lbl === 'Letters' ? 'letters' : lbl === 'Numbers' ? 'numbers' : lbl === 'Panel Name' ? 'name' : 'name_group';
                        return (
                          <div
                            key={lbl}
                            onClick={() => setScreenLabelling(id as PanelLabellingType)}
                            className={`px-2 py-0.5 text-[11px] cursor-pointer ${screenLabelling === id ? 'bg-[#cce8ff] border border-[#0078d7]' : ''}`}
                          >
                            {lbl}
                          </div>
                        );
                      })}
                    </div>
                    <div className="border border-[#8c8c8c] bg-white flex flex-col items-center justify-center">
                      <span className="text-[11px] text-[#333]">{screenLabelling === 'letters' ? 'Letters' : 'Numbers'}</span>
                      <span className="text-[24px] font-extrabold text-[#d35400] tracking-wider drop-shadow-sm">
                        {screenLabelling === 'letters' ? 'A B C...' : '1 2 3...'}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] text-[#111] mb-1">How would you like your panels labeled on the reports?</p>
                  <div className="grid grid-cols-2 gap-2 h-20">
                    <div className="border border-[#8c8c8c] bg-white p-0.5 overflow-y-auto">
                      {(['Letters', 'Numbers', 'Panel Name', 'Panel Name + Group Name'] as const).map((lbl) => {
                        const id = lbl === 'Letters' ? 'letters' : lbl === 'Numbers' ? 'numbers' : lbl === 'Panel Name' ? 'name' : 'name_group';
                        return (
                          <div
                            key={lbl}
                            onClick={() => setRepLabelling(id as PanelLabellingType)}
                            className={`px-2 py-0.5 text-[11px] cursor-pointer ${repLabelling === id ? 'bg-[#cce8ff] border border-[#0078d7]' : ''}`}
                          >
                            {lbl}
                          </div>
                        );
                      })}
                    </div>
                    <div className="border border-[#8c8c8c] bg-white flex flex-col items-center justify-center">
                      <span className="text-[11px] text-[#333]">{repLabelling === 'letters' ? 'Letters' : 'Numbers'}</span>
                      <span className="text-[24px] font-extrabold text-[#d35400] tracking-wider drop-shadow-sm">
                        {repLabelling === 'letters' ? 'A B C...' : '1 2 3...'}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] text-[#111] mb-1">How would you like to display the unique panel ID?</p>
                  <div className="grid grid-cols-2 gap-2 h-16">
                    <div className="border border-[#8c8c8c] bg-white p-0.5">
                      {(["Don't Display", 'Before the Panel Label', 'After the Panel Label'] as const).map((d) => {
                        const id = d === "Don't Display" ? 'none' : d === 'Before the Panel Label' ? 'before' : 'after';
                        return (
                          <div
                            key={d}
                            onClick={() => setPanelIdDisp(id as PanelIdDisplay)}
                            className={`px-2 py-0.5 text-[11px] cursor-pointer ${panelIdDisp === id ? 'bg-[#cce8ff] border border-[#0078d7]' : ''}`}
                          >
                            {d}
                          </div>
                        );
                      })}
                    </div>
                    <div className="border border-[#8c8c8c] bg-white flex items-center justify-center text-[11px] text-[#333]">
                      {panelIdDisp === 'none' ? "Don't Display" : panelIdDisp === 'before' ? '[#101] 1' : '1 [#101]'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('sheet_trim')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 11: Sheet Trim Settings                                   */}
          {/* ============================================================== */}
          {step === 'sheet_trim' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Sheet Trim Settings</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2 border-b border-[#bebebe] shrink-0">
                <h2 className="text-[18px] font-normal text-[#111]">Sheet Trim Settings</h2>
                <p className="text-[11px] text-[#444]">What are your sheet trim settings?</p>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 space-y-3 overflow-y-auto">
                <div className="space-y-2.5 max-w-md mx-auto pt-2">
                  <div className="grid grid-cols-12 items-center gap-2">
                    <label className="col-span-4 text-right text-[12px]">Trim Top:</label>
                    <input
                      type="text"
                      value={trimTop}
                      onChange={(e) => setTrimTop(e.target.value)}
                      className="col-span-8 border border-[#8e8f8f] bg-white px-2 py-1 text-[12px]"
                    />
                  </div>
                  <div className="grid grid-cols-12 items-center gap-2">
                    <label className="col-span-4 text-right text-[12px]">Trim Bottom:</label>
                    <input
                      type="text"
                      value={trimBottom}
                      onChange={(e) => setTrimBottom(e.target.value)}
                      className="col-span-8 border border-[#8e8f8f] bg-white px-2 py-1 text-[12px]"
                    />
                  </div>
                  <div className="grid grid-cols-12 items-center gap-2">
                    <label className="col-span-4 text-right text-[12px]">Trim Left:</label>
                    <input
                      type="text"
                      value={trimLeft}
                      onChange={(e) => setTrimLeft(e.target.value)}
                      className="col-span-8 border border-[#8e8f8f] bg-white px-2 py-1 text-[12px]"
                    />
                  </div>
                  <div className="grid grid-cols-12 items-center gap-2">
                    <label className="col-span-4 text-right text-[12px]">Trim Right:</label>
                    <input
                      type="text"
                      value={trimRight}
                      onChange={(e) => setTrimRight(e.target.value)}
                      className="col-span-8 border border-[#8e8f8f] bg-white px-2 py-1 text-[12px]"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('tax_setting')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 12: Tax Settings                                          */}
          {/* ============================================================== */}
          {step === 'tax_setting' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#333]" />
                  <span className="text-[12px] text-[#222]">Tax Settings</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2 border-b border-[#bebebe] shrink-0">
                <h2 className="text-[18px] font-normal text-[#111]">Tax Settings</h2>
                <p className="text-[11px] text-[#444]">Configure your default tax percentages</p>
              </div>

              <div className="p-6 bg-white flex-1 min-h-0 space-y-4 overflow-y-auto">
                <div className="space-y-3 max-w-md mx-auto pt-4">
                  <div className="grid grid-cols-12 items-center gap-2">
                    <label className="col-span-5 text-right text-[12px]">Default Tax / VAT (%):</label>
                    <input
                      type="number"
                      step="0.25"
                      value={taxPercent}
                      onChange={(e) => setTaxPercent(parseFloat(e.target.value) || 0)}
                      className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-1 text-[12px]"
                    />
                  </div>
                  <div className="grid grid-cols-12 items-center gap-2">
                    <label className="col-span-5 text-right text-[12px]">Tax Registration No:</label>
                    <input
                      type="text"
                      value={taxRegNo}
                      onChange={(e) => setTaxRegNo(e.target.value)}
                      placeholder="Optional"
                      className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-1 text-[12px]"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('panel_defaults')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 13: Panel Defaults (media_1792980635687_7792f06a.png)     */}
          {/* ============================================================== */}
          {step === 'panel_defaults' && (
            <div className="flex-1 flex flex-col min-h-0">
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
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-2.5 border-b border-[#bebebe] flex items-center justify-between shrink-0">
                <div>
                  <h2 className="text-[18px] font-normal text-[#111]">Panel Defaults</h2>
                  <p className="text-[11px] text-[#444]">Please select the default settings for when a new panel is added.</p>
                </div>
                <div className="w-5 h-5 rounded-full bg-[#0078d7] text-white flex items-center justify-center text-[12px] font-bold">
                  ?
                </div>
              </div>

              <div className="p-4 bg-white flex-1 min-h-0 space-y-4 overflow-y-auto">
                {/* General Section */}
                <div>
                  <div className="relative flex items-center justify-center mb-2.5">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-[#d8d8d8]" /></div>
                    <span className="relative bg-white px-3 text-[12px] text-[#333]">General</span>
                  </div>
                  <div className="space-y-2 max-w-lg mx-auto">
                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Optimizer Panel Rotation</label>
                      <select
                        value={panelRotation}
                        onChange={(e) => setPanelRotation(e.target.value)}
                        className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-0.5 text-[11px]"
                      >
                        <option>Allow Rotation When Sheet Has No Grain</option>
                        <option>Never Rotate</option>
                        <option>Always Rotate</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Panel Edging Thickness</label>
                      <select
                        value={panelEdgingThicknessMode}
                        onChange={(e) => setPanelEdgingThicknessMode(e.target.value)}
                        className="col-span-7 border border-[#f59e0b] bg-white px-2 py-0.5 text-[11px]"
                      >
                        <option>Include Edging Thickness</option>
                        <option>Subtract Edging Thickness</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Smallest Allowed Length</label>
                      <input
                        type="text"
                        value={smallestAllowedLength}
                        onChange={(e) => setSmallestAllowedLength(e.target.value)}
                        className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-0.5 text-[11px]"
                      />
                    </div>

                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Smallest Allowed Width</label>
                      <input
                        type="text"
                        value={smallestAllowedWidth}
                        onChange={(e) => setSmallestAllowedWidth(e.target.value)}
                        className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-0.5 text-[11px]"
                      />
                    </div>
                  </div>
                </div>

                {/* Panel Expansions Section */}
                <div>
                  <div className="relative flex items-center justify-center mb-2.5">
                    <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-[#d8d8d8]" /></div>
                    <span className="relative bg-white px-3 text-[12px] text-[#333]">Panel Expansions</span>
                  </div>
                  <div className="space-y-2 max-w-lg mx-auto">
                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Long Expansion</label>
                      <input
                        type="text"
                        value={longExpansion}
                        onChange={(e) => setLongExpansion(e.target.value)}
                        className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-0.5 text-[11px]"
                      />
                    </div>

                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Short Expansion</label>
                      <input
                        type="text"
                        value={shortExpansion}
                        onChange={(e) => setShortExpansion(e.target.value)}
                        className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-0.5 text-[11px]"
                      />
                    </div>

                    <div className="grid grid-cols-12 items-center gap-2">
                      <label className="col-span-5 text-right text-[11px] text-[#111]">Expansion Behavior</label>
                      <select
                        value={expansionBehavior}
                        onChange={(e) => setExpansionBehavior(e.target.value)}
                        className="col-span-7 border border-[#8e8f8f] bg-white px-2 py-0.5 text-[11px]"
                      >
                        <option>Default for Start of Job</option>
                        <option>Apply to All Panels</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => setStep('edging_defaults')}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 14: Edging Defaults (media_1792980691881_2ebe2527.png)    */}
          {/* ============================================================== */}
          {step === 'edging_defaults' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between bg-white px-2.5 py-1.5 border-b border-[#d8d8d8] shrink-0">
                <div className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 grid grid-cols-2 gap-0.5">
                    <div className="bg-[#0284c7]" />
                    <div className="bg-[#e11d48]" />
                    <div className="bg-[#16a34a]" />
                    <div className="bg-[#f59e0b]" />
                  </div>
                  <span className="text-[12px] text-[#222]">Edging Defaults</span>
                </div>
                <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center text-[#444] hover:bg-[#e81123] hover:text-white rounded-[2px]">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="bg-gradient-to-b from-[#e4e4e4] to-[#d3d3d3] px-4 py-3 border-b border-[#bebebe] shrink-0">
                <h2 className="text-[18px] font-normal text-[#111]">Edging Defaults</h2>
                <p className="text-[11px] text-[#444]">Please select the default settings for when a new edging is added.</p>
              </div>

              <div className="p-6 bg-white flex-1 min-h-0 space-y-4">
                <div className="flex items-center gap-4 pt-4 max-w-lg mx-auto">
                  <label className="text-[12px] text-[#111] shrink-0">Machining Charge</label>
                  <select
                    value={machiningCharge}
                    onChange={(e) => setMachiningCharge(e.target.value)}
                    className="flex-1 border border-[#f59e0b] bg-white px-2 py-1 text-[12px] rounded-[2px]"
                  >
                    <option>None</option>
                    <option>Per Metre</option>
                    <option>Per Foot</option>
                    <option>Fixed Per Edge</option>
                  </select>
                </div>
              </div>

              <div className="bg-[#f0f0f0] px-4 py-2.5 border-t border-[#d8d8d8] flex items-center justify-between shrink-0">
                <button type="button" onClick={handleTutorialsClick} className="text-[#0066cc] text-[12px] hover:underline cursor-pointer">
                  View Setup Tutorials
                </button>
                <button
                  type="button"
                  onClick={handleFinishWizard}
                  className="w-[82px] py-1 border border-[#8e8f8f] bg-[#e1e1e1] hover:bg-[#e5f1fb] text-[12px] text-[#111] rounded-[2px] shadow-2xs cursor-pointer font-medium"
                >
                  Finish
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
