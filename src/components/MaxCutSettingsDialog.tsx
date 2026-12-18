import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { DEFAULT_COMPANY_PROFILE, useProjectStore } from '../store/useProjectStore';
import { formatDimension, parseDimension } from '../core/units';
import { MAX_SHEET_TURNS, normalizeSheetTurns } from '../core/optimizationMethod';
import {
  CompanyProfile,
  CostingMethod,
  OptimizationEngine,
  OptimizationMode,
  PanelLabellingType,
  TaxSettings,
  UnitSystem,
  WastagePlacement,
} from '../core/types';
import { MaxCutLogo } from './MaxCutLogo';
import { NormalStripOption } from './NormalStripOption';

export type SettingsDialogMode =
  | 'general'
  | 'layout'
  | 'item_defaults'
  | 'wizard'
  | 'language'
  | 'currency'
  | 'tax'
  | 'theme'
  | 'imperial_metric'
  | 'print'
  | null;

interface MaxCutSettingsDialogProps {
  mode: SettingsDialogMode;
  initialSubTab?: string;
  onClose: () => void;
}

const GENERAL_TABS = [
  'Your Details',
  'Company Profile',
  'Job Details',
  'Customer Details',
  'Delivery Details',
  'Data Settings',
  'Experimental Features',
] as const;

const PRINT_TABS = [
  'Company Details',
  'Company Logo',
  'Terms and Conditions',
  'Banking Details',
] as const;

const BUSINESS_TYPES = [
  'Professional Cabinetmaking / Joinery',
  'Commercial shop fitting / Office fit-out',
  'Kitchens',
  'Manufacturer',
  'Cut and Edge Supplier',
  'Granite / Marble Supplier',
  'Glass Supplier',
  'Metal Fabricator',
  'Windows, Doors and Facades',
  'Hobbyist',
  'Other',
  'I would prefer not to say',
] as const;

const BUSINESS_SIZES = [
  'Just me',
  '1 to 3 employees',
  '4 to 10 employees',
  '11 to 50 employees',
  '50+ employees',
] as const;

const LAYOUT_TABS = [
  'Sheet Trim Settings',
  'Optimization Method',
  'Optimization Engine',
  'Saw Kerf',
  'Wastage Placement',
  'Panel Labelling',
  'Layout Grouping',
] as const;

const ITEM_DEFAULT_TABS = [
  'Input Panel',
  'Input Edging',
  'Grooving Settings',
  'Hole Settings',
  'Unrecognized Item',
] as const;

export const MaxCutSettingsDialog: React.FC<MaxCutSettingsDialogProps> = ({
  mode,
  initialSubTab,
  onClose,
}) => {
  const {
    unit,
    setUnit,
    materials,
    setMaterials,
    edgingMaterials,
    jobDetails,
    setJobDetails,
    settings,
    setSettings,
  } = useProjectStore();

  const [activeSubTab, setActiveSubTab] = useState<string>('Company Profile');
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Company Profile & Banking/Terms
  const [company, setCompany] = useState<CompanyProfile>(settings.companyProfile!);

  // Job Details & Auto Job Code
  const [jobReference, setJobReference] = useState('');
  const [autoCodeEnabled, setAutoCodeEnabled] = useState(false);
  const [autoCodePrefix, setAutoCodePrefix] = useState('JOB-');
  const [autoCodeCounter, setAutoCodeCounter] = useState(1001);
  const [autoCodeSuffix, setAutoCodeSuffix] = useState('');

  // General Settings -> Customer & Delivery Defaults (synced with jobDetails)
  const [custName, setCustName] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custCell, setCustCell] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custFax, setCustFax] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [delivAddr1, setDelivAddr1] = useState('');
  const [delivAddr2, setDelivAddr2] = useState('');
  const [delivAreaName, setDelivAreaName] = useState('');
  const [delivAreaCode, setDelivAreaCode] = useState('');
  const [delivProvince, setDelivProvince] = useState('');
  const [delivCountry, setDelivCountry] = useState('');
  const [delivGps, setDelivGps] = useState('');
  const [delivCharge, setDelivCharge] = useState(0);

  // Data Settings (Business Edition unlocked)
  const [dataPathMode, setDataPathMode] = useState<'default' | 'custom'>(
    () => (localStorage.getItem('maxcut_data_path_mode') as 'default' | 'custom') || 'default'
  );
  const [dataCustomPath, setDataCustomPath] = useState<string>(
    () => localStorage.getItem('maxcut_data_custom_path') || 'C:\\ProgramData\\MaxCut Software\\MaxCut\\'
  );
  const [settingsPathMode, setSettingsPathMode] = useState<'default' | 'custom'>(
    () => (localStorage.getItem('maxcut_settings_path_mode') as 'default' | 'custom') || 'default'
  );
  const [settingsCustomPath, setSettingsCustomPath] = useState<string>(
    () => localStorage.getItem('maxcut_settings_custom_path') || 'C:\\ProgramData\\MaxCut Software\\MaxCut\\Settings.xml'
  );

  // Summary & Markup
  const [costingMethod, setCostingMethod] = useState<CostingMethod>('full_sheets');
  const [markupPercent, setMarkupPercent] = useState(0);
  const [customerDiscount, setCustomerDiscount] = useState(0);
  const [partialThreshold, setPartialThreshold] = useState(100);
  const [costPerCut, setCostPerCut] = useState(0);
  const [edgingChargePerFoot, setEdgingChargePerFoot] = useState(0);
  const [showProfit, setShowProfit] = useState(true);
  const [showPricingGraph, setShowPricingGraph] = useState(true);
  const [showUtilGraph, setShowUtilGraph] = useState(true);

  // Dual Tax
  const [tax, setTax] = useState<TaxSettings>(settings.taxSettings!);

  // Layout
  const [optMode, setOptMode] = useState<OptimizationMode>('normal');
  const [multiStageLevels, setMultiStageLevels] = useState(3);
  const [optEngine, setOptEngine] = useState<OptimizationEngine>('legacy');
  const [optSeed, setOptSeed] = useState(1854737584);
  const [wastagePlacement, setWastagePlacement] = useState<WastagePlacement>('maximize');
  const [preferNormalStripCuts, setPreferNormalStripCuts] = useState(false);
  const [diagramLabelling, setDiagramLabelling] = useState<PanelLabellingType>('numbers');
  const [layoutGrouping, setLayoutGrouping] = useState(settings.layoutGrouping!);
  const [globalKerfText, setGlobalKerfText] = useState('3.5 mm');
  const [trimTopText, setTrimTopText] = useState('0 mm');
  const [trimBottomText, setTrimBottomText] = useState('0 mm');
  const [trimLeftText, setTrimLeftText] = useState('0 mm');
  const [trimRightText, setTrimRightText] = useState('0 mm');

  // Item Defaults
  const [defaultMatId, setDefaultMatId] = useState('');
  const [defaultEdgeId, setDefaultEdgeId] = useState('');
  const [subtractEdging, setSubtractEdging] = useState(false);
  const [grooveWidth, setGrooveWidth] = useState(4);
  const [grooveDepth, setGrooveDepth] = useState(8);
  const [grooveOffset, setGrooveOffset] = useState(18);
  const [holeDia, setHoleDia] = useState(35);
  const [holeDepth, setHoleDepth] = useState(12);
  const [holeEdgeOffset, setHoleEdgeOffset] = useState(22);
  const [holeEndDist, setHoleEndDist] = useState(100);
  const [unrecognizedAction, setUnrecognizedAction] = useState<'prompt' | 'auto_create' | 'skip'>('auto_create');

  // Units, Language, Theme
  const [selectedUnit, setSelectedUnit] = useState<UnitSystem>(unit);
  const [imperialPrecision, setImperialPrecision] = useState<8 | 16 | 32 | 64>(64);
  const [language, setLanguage] = useState('English (US)');
  const [theme, setTheme] = useState<'classic' | 'dark'>('classic');

  // Always re-sync from store when dialog opens
  useEffect(() => {
    if (!mode) return;
    if (mode === 'general') {
      const valid =
        GENERAL_TABS.includes(initialSubTab as (typeof GENERAL_TABS)[number]) ||
        initialSubTab === 'Summary & Markup'
          ? initialSubTab!
          : 'Your Details';
      setActiveSubTab(valid);
    } else if (mode === 'print') {
      const valid = PRINT_TABS.includes(initialSubTab as (typeof PRINT_TABS)[number])
        ? initialSubTab!
        : 'Company Details';
      setActiveSubTab(valid);
    } else if (mode === 'layout') {
      const valid = LAYOUT_TABS.includes(initialSubTab as (typeof LAYOUT_TABS)[number])
        ? initialSubTab!
        : 'Sheet Trim Settings';
      setActiveSubTab(valid);
    } else if (mode === 'item_defaults') {
      const valid = ITEM_DEFAULT_TABS.includes(initialSubTab as (typeof ITEM_DEFAULT_TABS)[number])
        ? initialSubTab!
        : 'Input Panel';
      setActiveSubTab(valid);
    }

    setCompany({ ...settings.companyProfile! });
    setJobReference(jobDetails.jobReference || '');
    setCustName(jobDetails.customerName || '');
    setCustAddress(jobDetails.address || '');
    setCustCell(jobDetails.cell || '');
    setCustPhone(jobDetails.phone || '');
    setCustFax(jobDetails.faxNo || '');
    setCustEmail(jobDetails.email || '');
    setDelivAddr1(jobDetails.deliveryAddress1 || '');
    setDelivAddr2(jobDetails.deliveryAddress2 || '');
    setDelivAreaName(jobDetails.areaName || '');
    setDelivAreaCode(jobDetails.areaCode || '');
    setDelivProvince(jobDetails.province || '');
    setDelivCountry(jobDetails.country || '');
    setDelivGps(jobDetails.gpsCoords || '');
    setDelivCharge(jobDetails.deliveryCharge || 0);
    setAutoCodeEnabled(Boolean(settings.autoJobCode?.enabled));
    setAutoCodePrefix(settings.autoJobCode?.prefix ?? 'JOB-');
    setAutoCodeCounter(settings.autoJobCode?.counter ?? 1001);
    setAutoCodeSuffix(settings.autoJobCode?.suffix ?? '');

    setCostingMethod(settings.costingMethod || 'full_sheets');
    setMarkupPercent(settings.markupPercent || 0);
    setCustomerDiscount(settings.summaryDisplay?.customerDiscountPercent ?? 0);
    setPartialThreshold(settings.summaryDisplay?.partialSheetThresholdPercent ?? 100);
    setCostPerCut(settings.costPerCut || 0);
    setEdgingChargePerFoot(settings.edgingChargePerFoot || 0);
    setShowProfit(settings.summaryDisplay?.showProfit !== false);
    setShowPricingGraph(settings.summaryDisplay?.showPricingGraph !== false);
    setShowUtilGraph(settings.summaryDisplay?.showSheetUtilizationGraph !== false);

    setTax({
      ...(settings.taxSettings || {
        applyTax1: true,
        tax1Name: 'VAT',
        tax1Percent: settings.taxPercent || 16,
        applyTax2: false,
        tax2Name: 'Tax 2',
        tax2Percent: 0,
        applyTax2ToTax1: false,
        taxInclusive: false,
      }),
    });

    setOptMode(settings.mode || 'normal');
    setMultiStageLevels(settings.multiStageLevels ?? 3);
    setOptEngine(settings.engine || 'legacy');
    setOptSeed(settings.optimizationSeed ?? 1854737584);
    setWastagePlacement(settings.wastagePlacement || 'maximize');
    setPreferNormalStripCuts(!!settings.preferNormalStripCuts);
    setDiagramLabelling(settings.diagramLabelling || 'numbers');
    setLayoutGrouping({ ...settings.layoutGrouping! });

    const refMat = materials[0];
    setGlobalKerfText(formatDimension(refMat?.kerf ?? 3.5 / 25.4, unit, true));
    setTrimTopText(formatDimension(refMat?.trimTop ?? 0, unit, true));
    setTrimBottomText(formatDimension(refMat?.trimBottom ?? 0, unit, true));
    setTrimLeftText(formatDimension(refMat?.trimLeft ?? 0, unit, true));
    setTrimRightText(formatDimension(refMat?.trimRight ?? 0, unit, true));

    setDefaultMatId(settings.defaultMaterialId || '');
    setDefaultEdgeId(settings.defaultEdgingId || '');
    setSubtractEdging(Boolean(settings.subtractEdgingFromCutSize));
    setGrooveWidth(settings.defaultGroove?.widthMm ?? 4);
    setGrooveDepth(settings.defaultGroove?.depthMm ?? 8);
    setGrooveOffset(settings.defaultGroove?.offsetMm ?? 18);
    setHoleDia(settings.defaultHole?.diameterMm ?? 35);
    setHoleDepth(settings.defaultHole?.depthMm ?? 12);
    setHoleEdgeOffset(settings.defaultHole?.edgeOffsetMm ?? 22);
    setHoleEndDist(settings.defaultHole?.endDistanceMm ?? 100);
    setUnrecognizedAction(settings.unrecognizedItemAction || 'auto_create');

    setSelectedUnit(unit);
    setImperialPrecision(settings.imperialFractionPrecision || 64);
    setLanguage(settings.language || 'English (US)');
    setTheme(settings.theme || 'classic');
  }, [mode, initialSubTab]);

  if (!mode) return null;

  const handleSave = () => {
    if (mode === 'general') {
      setJobDetails((prev) => ({
        ...prev,
        jobReference,
        customerName: custName,
        address: custAddress,
        cell: custCell,
        phone: custPhone,
        faxNo: custFax,
        email: custEmail,
        deliveryAddress1: delivAddr1,
        deliveryAddress2: delivAddr2,
        areaName: delivAreaName,
        areaCode: delivAreaCode,
        province: delivProvince,
        country: delivCountry,
        gpsCoords: delivGps,
        deliveryCharge: Math.max(0, delivCharge),
      }));
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({
        ...prev,
        companyProfile: { ...company },
        autoJobCode: {
          enabled: autoCodeEnabled,
          prefix: autoCodePrefix,
          counter: Math.max(1, autoCodeCounter),
          suffix: autoCodeSuffix,
        },
        costingMethod,
        markupPercent: Math.max(0, markupPercent),
        costPerCut: Math.max(0, costPerCut),
        edgingChargePerFoot: Math.max(0, edgingChargePerFoot),
        summaryDisplay: {
          showProfit,
          showPricingGraph,
          showSheetUtilizationGraph: showUtilGraph,
          customerDiscountPercent: Math.max(0, Math.min(100, customerDiscount)),
          partialSheetThresholdPercent: Math.max(10, Math.min(100, partialThreshold)),
        },
      }));
    } else if (mode === 'tax') {
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({
        ...prev,
        taxPercent: tax.applyTax1 ? tax.tax1Percent : 0,
        taxSettings: { ...tax },
      }));
    } else if (mode === 'imperial_metric') {
      setUnit(selectedUnit);
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({ ...prev, imperialFractionPrecision: imperialPrecision }));
    } else if (mode === 'language') {
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({ ...prev, language }));
    } else if (mode === 'theme') {
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({ ...prev, theme }));
    } else if (mode === 'print') {
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({
        ...prev,
        companyProfile: { ...company },
      }));
    } else if (mode === 'layout') {
      const parsedKerf = parseDimension(globalKerfText, unit);
      const tTop = parseDimension(trimTopText, unit) ?? 0;
      const tBot = parseDimension(trimBottomText, unit) ?? 0;
      const tLeft = parseDimension(trimLeftText, unit) ?? 0;
      const tRight = parseDimension(trimRightText, unit) ?? 0;

      setMaterials((prev) =>
        prev.map((m) => ({
          ...m,
          kerf: !m.overrideKerf && parsedKerf !== null && parsedKerf >= 0 ? parsedKerf : m.kerf,
          trimTop: !m.overrideTrim ? Math.max(0, tTop) : m.trimTop,
          trimBottom: !m.overrideTrim ? Math.max(0, tBot) : m.trimBottom,
          trimLeft: !m.overrideTrim ? Math.max(0, tLeft) : m.trimLeft,
          trimRight: !m.overrideTrim ? Math.max(0, tRight) : m.trimRight,
        }))
      );

      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({
        ...prev,
        mode: optMode,
        multiStageLevels: normalizeSheetTurns(multiStageLevels),
        engine: optEngine,
        optimizationSeed: optSeed,
        wastagePlacement,
        preferNormalStripCuts,
        diagramLabelling,
        layoutGrouping: { ...layoutGrouping },
      }));
    } else if (mode === 'item_defaults') {
      localStorage.setItem('maxcut_data_path_mode', dataPathMode);
      localStorage.setItem('maxcut_data_custom_path', dataCustomPath);
      localStorage.setItem('maxcut_settings_path_mode', settingsPathMode);
      localStorage.setItem('maxcut_settings_custom_path', settingsCustomPath);
      setSettings((prev) => ({
        ...prev,
        defaultMaterialId: defaultMatId,
        defaultEdgingId: defaultEdgeId,
        subtractEdgingFromCutSize: subtractEdging,
        defaultGroove: {
          widthMm: Math.max(0.5, grooveWidth),
          depthMm: Math.max(0.5, grooveDepth),
          offsetMm: Math.max(0, grooveOffset),
        },
        defaultHole: {
          diameterMm: Math.max(1, holeDia),
          depthMm: Math.max(1, holeDepth),
          edgeOffsetMm: Math.max(0, holeEdgeOffset),
          endDistanceMm: Math.max(0, holeEndDist),
        },
        unrecognizedItemAction: unrecognizedAction,
      }));
    }
    onClose();
  };

  const titleMap: Record<Exclude<SettingsDialogMode, null>, string> = {
    general: 'General Settings',
    layout: 'Layout & Optimization Settings',
    item_defaults: 'Item Defaults',
    wizard: 'Setup Wizard',
    language: 'Language Settings',
    currency: 'Currency Settings',
    tax: 'Tax & VAT Settings',
    theme: 'Theme Selector',
    imperial_metric: 'Measurement Units',
    print: 'Print Settings',
  };

  const sidebarTabs =
    mode === 'general'
      ? GENERAL_TABS
      : mode === 'print'
        ? PRINT_TABS
        : mode === 'layout'
          ? LAYOUT_TABS
          : mode === 'item_defaults'
            ? ITEM_DEFAULT_TABS
            : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 select-none text-[12px] text-[#111]">
      <div
        className={`w-full ${sidebarTabs ? 'max-w-[min(980px,95vw)] h-[clamp(500px,72vh,760px)] max-h-[90vh]' : 'max-w-[min(640px,95vw)] max-h-[90vh]'} bg-[#f0f0f0] border border-[#666] shadow-2xl rounded-[3px] flex flex-col overflow-hidden`}
      >
        {/* Title Bar */}
        <div className="h-[30px] bg-white border-b border-[#dcdcdc] px-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <MaxCutLogo className="w-4 h-4" />
            <span className="font-semibold">{titleMap[mode]}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center text-[#555] hover:bg-[#e81123] hover:text-white rounded-[2px]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {sidebarTabs && (
            <div
              className={`w-[175px] shrink-0 overflow-y-auto ${
                mode === 'general' || mode === 'print'
                  ? 'bg-[#d4d4d4] border-r border-[#999] pt-2 pl-2 pr-0 space-y-1'
                  : 'bg-[#e8e8e8] border-r border-[#c5c5c5] p-1.5 space-y-0.5'
              }`}
            >
              {sidebarTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveSubTab(tab)}
                  className={
                    mode === 'general' || mode === 'print'
                      ? `w-full text-center px-2 py-2 rounded-l-[4px] text-[12px] cursor-pointer ${
                          activeSubTab === tab
                            ? 'bg-[#f4f4f4] border-y border-l border-[#999] font-normal text-[#000] -mr-[1px] relative z-10'
                            : 'bg-[#bdbdbd] hover:bg-[#c8c8c8] border border-[#a5a5a5] text-[#111] mr-1.5 rounded-[3px]'
                        }`
                      : `w-full text-left px-2.5 py-1.5 rounded-[2px] text-[11.5px] ${
                          activeSubTab === tab
                            ? 'bg-[#cce8ff] border border-[#7eb4ea] font-semibold text-[#000]'
                            : 'hover:bg-[#dcdcdc] text-[#222] border border-transparent'
                        }`
                  }
                >
                  {tab}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-3" data-settings-content>
            {(mode === 'general' || mode === 'print') &&
              activeSubTab !== 'Summary & Markup' &&
              !(mode === 'general' && activeSubTab === 'Company Profile') && (
              <button
                type="button"
                onClick={() => {
                  if (mode === 'print') {
                    if (activeSubTab === 'Company Details') {
                      setCompany((c) => ({
                        ...c,
                        companyName: DEFAULT_COMPANY_PROFILE.companyName,
                        regNumber: '',
                        vatNumber: '',
                        phone: '',
                        fax: '',
                        email: '',
                        website: '',
                        address: '',
                        address2: '',
                        area: '',
                        province: '',
                        country: '',
                      }));
                    } else if (activeSubTab === 'Company Logo') {
                      setCompany((c) => ({ ...c, logoDataUrl: null, logoPlacement: 'center' }));
                    } else if (activeSubTab === 'Terms and Conditions') {
                      setCompany((c) => ({
                        ...c,
                        quoteTermsEnabled: false,
                        quoteTerms: '',
                        invoiceTermsEnabled: false,
                        invoiceTerms: '',
                      }));
                    } else if (activeSubTab === 'Banking Details') {
                      setCompany((c) => ({
                        ...c,
                        accountHolder: '',
                        bankName: '',
                        branchName: '',
                        branchCode: '',
                        accountNumber: '',
                        swiftCode: '',
                      }));
                    }
                  } else if (mode === 'general') {
                    if (activeSubTab === 'Your Details') {
                      setCompany((c) => ({ ...c, contactName: '', userEmail: '', userTitle: '' }));
                    } else if (activeSubTab === 'Company Profile') {
                      setCompany((c) => ({ ...c, businessSize: '1 to 3 employees', businessTypes: [] }));
                    } else if (activeSubTab === 'Job Details') {
                      setJobReference('');
                      setAutoCodeEnabled(false);
                      setAutoCodePrefix('JOB-');
                      setAutoCodeCounter(1001);
                      setAutoCodeSuffix('');
                    } else if (activeSubTab === 'Customer Details') {
                      setCustName('');
                      setCustAddress('');
                      setCustCell('');
                      setCustPhone('');
                      setCustFax('');
                      setCustEmail('');
                    } else if (activeSubTab === 'Delivery Details') {
                      setDelivAddr1('');
                      setDelivAddr2('');
                      setDelivAreaName('');
                      setDelivAreaCode('');
                      setDelivProvince('');
                      setDelivCountry('');
                      setDelivGps('');
                      setDelivCharge(0);
                    } else if (activeSubTab === 'Experimental Features') {
                      setCompany((c) => ({ ...c, experimentalFeatures: false }));
                    }
                  }
                }}
                className="w-full h-[26px] bg-[#e5e5e5] hover:bg-[#dadada] border border-[#999] text-[11.5px] cursor-pointer"
              >
                Restore Current Tab to Default Settings
              </button>
            )}

            {/* GENERAL: Your Details */}
            {mode === 'general' && activeSubTab === 'Your Details' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">User Details</div>
                <div className="p-3 space-y-2">
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Name</span>
                    <input
                      type="text"
                      value={company.contactName}
                      onChange={(e) => setCompany({ ...company, contactName: e.target.value })}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Email Address</span>
                    <input
                      type="email"
                      value={company.userEmail || ''}
                      onChange={(e) => setCompany({ ...company, userEmail: e.target.value })}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Title</span>
                    <input
                      type="text"
                      value={company.userTitle || ''}
                      onChange={(e) => setCompany({ ...company, userTitle: e.target.value })}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* GENERAL: Company Profile */}
            {mode === 'general' && activeSubTab === 'Company Profile' && (
              <div className="space-y-3">
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">
                    Size Of Business
                  </div>
                  <div className="p-3">
                    <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">How big is your business?</span>
                      <select
                        value={company.businessSize || '1 to 3 employees'}
                        onChange={(e) => setCompany({ ...company, businessSize: e.target.value })}
                        className="h-[24px] px-2 bg-white border border-[#999] w-full"
                      >
                        {BUSINESS_SIZES.map((sz) => (
                          <option key={sz} value={sz}>{sz}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">
                    Industry Types
                  </div>
                  <div className="p-3 space-y-1.5">
                    {BUSINESS_TYPES.map((bt) => {
                      const checked = (company.businessTypes || []).includes(bt);
                      return (
                        <label
                          key={bt}
                          className="grid grid-cols-[245px_20px] items-center gap-3 cursor-pointer"
                        >
                          <span className="text-right">{bt}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const prev = company.businessTypes || [];
                              setCompany({
                                ...company,
                                businessTypes: e.target.checked
                                  ? [...prev, bt]
                                  : prev.filter((x) => x !== bt),
                              });
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* GENERAL: Customer Details */}
            {mode === 'general' && activeSubTab === 'Customer Details' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Default Customer Details</div>
                <div className="p-3 space-y-2">
                  {[
                    ['Client Name', custName, setCustName],
                    ['Address', custAddress, setCustAddress],
                    ['Cell No', custCell, setCustCell],
                    ['Phone No', custPhone, setCustPhone],
                    ['Fax No', custFax, setCustFax],
                    ['Email', custEmail, setCustEmail],
                  ].map(([lbl, val, setter]) => (
                    <div key={lbl as string} className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">{lbl as string}</span>
                      <input
                        type="text"
                        value={val as string}
                        onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* GENERAL: Delivery Details */}
            {mode === 'general' && activeSubTab === 'Delivery Details' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Default Delivery Details</div>
                <div className="p-3 space-y-2">
                  {[
                    ['Address 1', delivAddr1, setDelivAddr1],
                    ['Address 2', delivAddr2, setDelivAddr2],
                    ['Area Name', delivAreaName, setDelivAreaName],
                    ['Area Code', delivAreaCode, setDelivAreaCode],
                    ['Province', delivProvince, setDelivProvince],
                    ['Country', delivCountry, setDelivCountry],
                    ['GPS Co-ords', delivGps, setDelivGps],
                  ].map(([lbl, val, setter]) => (
                    <div key={lbl as string} className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">{lbl as string}</span>
                      <input
                        type="text"
                        value={val as string}
                        onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                  ))}
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Charge</span>
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={delivCharge}
                      onChange={(e) => setDelivCharge(parseFloat(e.target.value) || 0)}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* GENERAL: Experimental Features */}
            {mode === 'general' && activeSubTab === 'Experimental Features' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Experimental Features</div>
                <div className="p-3 space-y-3">
                  <p className="text-[11.5px] text-[#222] leading-relaxed">
                    Enable features that are still in development. These features may be incomplete, change in future updates, or have issues. Use them if you’d like to try new functionality early and share feedback.
                  </p>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(company.experimentalFeatures)}
                      onChange={(e) => setCompany({ ...company, experimentalFeatures: e.target.checked })}
                    />
                    <span>Enable Experimental Features:</span>
                  </label>
                </div>
              </div>
            )}

            {/* PRINT SETTINGS: Company Details */}
            {mode === 'print' && activeSubTab === 'Company Details' && (
              <div className="space-y-3">
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">General Company Details</div>
                  <div className="p-3 space-y-1.5">
                    {[
                      ['Company Name', company.companyName, (v: string) => setCompany({ ...company, companyName: v })],
                      ['Reg Number', company.regNumber, (v: string) => setCompany({ ...company, regNumber: v })],
                      ['Tax Registration No', company.vatNumber, (v: string) => setCompany({ ...company, vatNumber: v })],
                      ['Phone', company.phone, (v: string) => setCompany({ ...company, phone: v })],
                      ['Fax', company.fax || '', (v: string) => setCompany({ ...company, fax: v })],
                      ['Email', company.email, (v: string) => setCompany({ ...company, email: v })],
                      ['Website', company.website || '', (v: string) => setCompany({ ...company, website: v })],
                    ].map(([lbl, val, onChg]) => (
                      <div key={lbl as string} className="grid grid-cols-[175px_1fr] items-center gap-3">
                        <span className="text-right">{lbl as string}</span>
                        <input
                          type="text"
                          value={val as string}
                          onChange={(e) => (onChg as (v: string) => void)(e.target.value)}
                          className="h-[24px] px-2 bg-white border border-[#999]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Company Physical Address</div>
                  <div className="p-3 space-y-1.5">
                    <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">Address</span>
                      <input
                        type="text"
                        value={company.address}
                        onChange={(e) => setCompany({ ...company, address: e.target.value })}
                        placeholder="Your Company Address 1"
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span />
                      <input
                        type="text"
                        value={company.address2 || ''}
                        onChange={(e) => setCompany({ ...company, address2: e.target.value })}
                        placeholder="Your Company Address 2"
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">Area</span>
                      <input
                        type="text"
                        value={company.area || ''}
                        onChange={(e) => setCompany({ ...company, area: e.target.value })}
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">Province</span>
                      <input
                        type="text"
                        value={company.province || ''}
                        onChange={(e) => setCompany({ ...company, province: e.target.value })}
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">Country</span>
                      <input
                        type="text"
                        value={company.country || ''}
                        onChange={(e) => setCompany({ ...company, country: e.target.value })}
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* PRINT SETTINGS: Company Logo */}
            {mode === 'print' && activeSubTab === 'Company Logo' && (
              <div className="space-y-3">
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Company Logo</div>
                  <div className="p-3 space-y-2.5">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () =>
                          setCompany((c) => ({ ...c, logoDataUrl: String(reader.result || '') }));
                        reader.readAsDataURL(file);
                      }}
                    />
                    <div className="h-[110px] w-[72%] border border-[#c0c0c0] bg-[#d4d4d4] flex items-center justify-center overflow-hidden">
                      {company.logoDataUrl ? (
                        <img src={company.logoDataUrl} alt="Company Logo" className="max-h-[104px] max-w-full object-contain" />
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 w-[72%]">
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="flex-1 h-[24px] bg-[#e2e2e2] border border-[#999] hover:bg-[#e5f1fb] cursor-pointer"
                      >
                        Select Image
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompany((c) => ({ ...c, logoDataUrl: null }))}
                        className="flex-1 h-[24px] bg-[#e2e2e2] border border-[#999] hover:bg-[#eee] cursor-pointer"
                      >
                        Clear Image
                      </button>
                    </div>
                  </div>
                </div>

                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Report Settings</div>
                  <div className="p-3 space-y-2.5">
                    <div className="text-[12px] text-[#111]">Recommended logo width is 2480px at 300ppi</div>
                    <div className="flex items-center gap-5">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="print_logo_place"
                          checked={company.logoPlacement !== 'center_scale'}
                          onChange={() => setCompany({ ...company, logoPlacement: 'center' })}
                        />
                        <span>Center logo</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="print_logo_place"
                          checked={company.logoPlacement === 'center_scale'}
                          onChange={() => setCompany({ ...company, logoPlacement: 'center_scale' })}
                        />
                        <span>Center logo and scale image to fit width of page</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* PRINT SETTINGS: Terms and Conditions */}
            {mode === 'print' && activeSubTab === 'Terms and Conditions' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Terms and Conditions</div>
                <div className="p-3 space-y-3">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <span>Quote Terms and Conditions</span>
                      <input
                        type="checkbox"
                        checked={Boolean(company.quoteTermsEnabled)}
                        onChange={(e) => setCompany({ ...company, quoteTermsEnabled: e.target.checked })}
                      />
                    </label>
                    <textarea
                      rows={5}
                      disabled={!company.quoteTermsEnabled}
                      value={company.quoteTerms}
                      onChange={(e) => setCompany({ ...company, quoteTerms: e.target.value })}
                      className="w-full p-2 bg-white border border-[#999] disabled:bg-[#eaeaea] disabled:text-[#777]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <span>Invoice Terms and Conditions</span>
                      <input
                        type="checkbox"
                        checked={Boolean(company.invoiceTermsEnabled)}
                        onChange={(e) => setCompany({ ...company, invoiceTermsEnabled: e.target.checked })}
                      />
                    </label>
                    <textarea
                      rows={5}
                      disabled={!company.invoiceTermsEnabled}
                      value={company.invoiceTerms}
                      onChange={(e) => setCompany({ ...company, invoiceTerms: e.target.value })}
                      className="w-full p-2 bg-white border border-[#999] disabled:bg-[#eaeaea] disabled:text-[#777]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* PRINT SETTINGS: Banking Details */}
            {mode === 'print' && activeSubTab === 'Banking Details' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Banking Details</div>
                <div className="p-3 space-y-2">
                  {[
                    ['Account Holder', company.accountHolder, (v: string) => setCompany({ ...company, accountHolder: v })],
                    ['Bank Name', company.bankName, (v: string) => setCompany({ ...company, bankName: v })],
                    ['Bank Branch', company.branchName, (v: string) => setCompany({ ...company, branchName: v })],
                    ['Branch Code', company.branchCode, (v: string) => setCompany({ ...company, branchCode: v })],
                    ['Account Number', company.accountNumber, (v: string) => setCompany({ ...company, accountNumber: v })],
                    ['Swift Code', company.swiftCode, (v: string) => setCompany({ ...company, swiftCode: v })],
                  ].map(([lbl, val, onChg]) => (
                    <div key={lbl as string} className="grid grid-cols-[175px_1fr] items-center gap-3">
                      <span className="text-right">{lbl as string}</span>
                      <input
                        type="text"
                        value={val as string}
                        onChange={(e) => (onChg as (v: string) => void)(e.target.value)}
                        className="h-[24px] px-2 bg-white border border-[#999]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* GENERAL: Job Details */}
            {mode === 'general' && activeSubTab === 'Job Details' && (
              <div className="border border-[#444] bg-[#eeeeee]">
                <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Job</div>
                <div className="p-3 space-y-2">
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Job Reference</span>
                    <input
                      type="text"
                      value={jobReference}
                      onChange={(e) => setJobReference(e.target.value)}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                  <div className="grid grid-cols-[175px_20px] items-center gap-3">
                    <span className="text-right">Job Code Auto Generate</span>
                    <input
                      type="checkbox"
                      checked={autoCodeEnabled}
                      onChange={(e) => setAutoCodeEnabled(e.target.checked)}
                    />
                  </div>
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Job Code Prefix</span>
                    <input
                      type="text"
                      value={autoCodePrefix}
                      onChange={(e) => setAutoCodePrefix(e.target.value)}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Job Code Counter</span>
                    <input
                      type="number"
                      min={1}
                      value={autoCodeCounter}
                      onChange={(e) => setAutoCodeCounter(parseInt(e.target.value, 10) || 1)}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                  <div className="grid grid-cols-[175px_1fr] items-center gap-3">
                    <span className="text-right">Job Code Suffix</span>
                    <input
                      type="text"
                      value={autoCodeSuffix}
                      onChange={(e) => setAutoCodeSuffix(e.target.value)}
                      className="h-[24px] px-2 bg-white border border-[#999]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* GENERAL: Summary & Markup */}
            {mode === 'general' && activeSubTab === 'Summary & Markup' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Pricing, Markup, Discounts & Summary Display
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span>Default Sheet Costing Method</span>
                    <select
                      value={costingMethod}
                      onChange={(e) => setCostingMethod(e.target.value as CostingMethod)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    >
                      <option value="full_sheets">Full Sheets</option>
                      <option value="exact_area">Exact Used Area + Wastage</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Fallback Global Markup (%)</span>
                    <input
                      type="number"
                      step="1"
                      min={0}
                      value={markupPercent}
                      onChange={(e) => setMarkupPercent(parseFloat(e.target.value) || 0)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Customer Discount (%)</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={customerDiscount}
                      onChange={(e) => setCustomerDiscount(parseFloat(e.target.value) || 0)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Partial Last-Sheet Billing Threshold (%)</span>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={partialThreshold}
                      onChange={(e) => setPartialThreshold(parseFloat(e.target.value) || 100)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Default Cost per Cut ({settings.currencySymbol})</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      value={costPerCut}
                      onChange={(e) => setCostPerCut(parseFloat(e.target.value) || 0)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Default Edging Charge / Foot ({settings.currencySymbol})</span>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={edgingChargePerFoot}
                      onChange={(e) => setEdgingChargePerFoot(parseFloat(e.target.value) || 0)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    />
                  </label>
                </div>
                <div className="border border-[#ccc] bg-white p-3 space-y-1.5">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={showProfit} onChange={(e) => setShowProfit(e.target.checked)} />
                    <span>Show Cost & Profit Columns on Summary Tab</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={showPricingGraph} onChange={(e) => setShowPricingGraph(e.target.checked)} />
                    <span>Show Pricing Breakdown Graph</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={showUtilGraph} onChange={(e) => setShowUtilGraph(e.target.checked)} />
                    <span>Show Sheet Utilization Graph</span>
                  </label>
                </div>
              </div>
            )}

            {/* GENERAL: Data Settings (Business Edition Unlocked) */}
            {mode === 'general' && activeSubTab === 'Data Settings' && (
              <div className="space-y-3">
                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Data Settings</div>
                  <div className="p-3 space-y-2">
                    <label className="grid grid-cols-[175px_20px] items-center gap-3 cursor-pointer">
                      <span className="text-right">Default Path</span>
                      <input
                        type="radio"
                        name="data_path_mode"
                        checked={dataPathMode === 'default'}
                        onChange={() => setDataPathMode('default')}
                      />
                    </label>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-2">
                      <span />
                      <input
                        type="text"
                        readOnly
                        value="C:\ProgramData\MaxCut Software\MaxCut\"
                        className="h-[24px] px-2 bg-white border border-[#999] text-[#222]"
                      />
                    </div>
                    <label className="grid grid-cols-[175px_20px] items-center gap-3 cursor-pointer">
                      <span className="text-right">Specify Path</span>
                      <input
                        type="radio"
                        name="data_path_mode"
                        checked={dataPathMode === 'custom'}
                        onChange={() => setDataPathMode('custom')}
                      />
                    </label>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-2">
                      <span />
                      <input
                        type="text"
                        disabled={dataPathMode !== 'custom'}
                        value={dataCustomPath}
                        onChange={(e) => setDataCustomPath(e.target.value)}
                        className="h-[24px] px-2 bg-white border border-[#999] disabled:bg-[#eaeaea] disabled:text-[#888]"
                      />
                    </div>
                  </div>
                </div>

                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Settings File Location</div>
                  <div className="p-3 space-y-2">
                    <label className="grid grid-cols-[175px_20px] items-center gap-3 cursor-pointer">
                      <span className="text-right">Default Path</span>
                      <input
                        type="radio"
                        name="settings_path_mode"
                        checked={settingsPathMode === 'default'}
                        onChange={() => setSettingsPathMode('default')}
                      />
                    </label>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-2">
                      <span />
                      <input
                        type="text"
                        readOnly
                        value="C:\ProgramData\MaxCut Software\MaxCut\Settings.xml"
                        className="h-[24px] px-2 bg-white border border-[#999] text-[#222]"
                      />
                    </div>
                    <label className="grid grid-cols-[175px_20px] items-center gap-3 cursor-pointer">
                      <span className="text-right">Specify Path</span>
                      <input
                        type="radio"
                        name="settings_path_mode"
                        checked={settingsPathMode === 'custom'}
                        onChange={() => setSettingsPathMode('custom')}
                      />
                    </label>
                    <div className="grid grid-cols-[175px_1fr] items-center gap-2">
                      <span />
                      <input
                        type="text"
                        disabled={settingsPathMode !== 'custom'}
                        value={settingsCustomPath}
                        onChange={(e) => setSettingsCustomPath(e.target.value)}
                        className="h-[24px] px-2 bg-white border border-[#999] disabled:bg-[#eaeaea] disabled:text-[#888]"
                      />
                    </div>
                  </div>
                </div>

                <div className="border border-[#444] bg-[#eeeeee]">
                  <div className="bg-[#d0d0d0] border-b border-[#666] px-2.5 py-1 text-[12px]">Application Path</div>
                  <div className="p-3">
                    <div className="grid grid-cols-[175px_1fr] items-center gap-2">
                      <span />
                      <input
                        type="text"
                        readOnly
                        value="desktop-bin\"
                        className="h-[24px] px-2 bg-white border border-[#999] text-[#222]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAX */}
            {mode === 'tax' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Dual-Tax / VAT Configuration (Business Edition)
                </div>
                <div className="border border-[#ccc] bg-white p-3 space-y-2.5">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={tax.applyTax1}
                      onChange={(e) => setTax({ ...tax, applyTax1: e.target.checked })}
                    />
                    <span>Enable Primary Tax (Tax 1)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3 pl-5">
                    <label className="flex flex-col gap-1">
                      <span>Tax 1 Name</span>
                      <input
                        type="text"
                        value={tax.tax1Name}
                        onChange={(e) => setTax({ ...tax, tax1Name: e.target.value })}
                        className="h-[25px] px-2 border border-[#999]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Tax 1 Rate (%)</span>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={100}
                        value={tax.tax1Percent}
                        onChange={(e) => setTax({ ...tax, tax1Percent: parseFloat(e.target.value) || 0 })}
                        className="h-[25px] px-2 border border-[#999]"
                      />
                    </label>
                  </div>
                </div>

                <div className="border border-[#ccc] bg-white p-3 space-y-2.5">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={tax.applyTax2}
                      onChange={(e) => setTax({ ...tax, applyTax2: e.target.checked })}
                    />
                    <span>Enable Secondary Tax (Tax 2)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3 pl-5">
                    <label className="flex flex-col gap-1">
                      <span>Tax 2 Name</span>
                      <input
                        type="text"
                        value={tax.tax2Name}
                        onChange={(e) => setTax({ ...tax, tax2Name: e.target.value })}
                        className="h-[25px] px-2 border border-[#999]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span>Tax 2 Rate (%)</span>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={100}
                        value={tax.tax2Percent}
                        onChange={(e) => setTax({ ...tax, tax2Percent: parseFloat(e.target.value) || 0 })}
                        className="h-[25px] px-2 border border-[#999]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 pl-5">
                    <input
                      type="checkbox"
                      checked={tax.applyTax2ToTax1}
                      onChange={(e) => setTax({ ...tax, applyTax2ToTax1: e.target.checked })}
                    />
                    <span>Compound Tax 2 on top of Tax 1</span>
                  </label>
                </div>

                <label className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    checked={tax.taxInclusive}
                    onChange={(e) => setTax({ ...tax, taxInclusive: e.target.checked })}
                  />
                  <span>Material selling prices already include tax (Tax-Inclusive Pricing)</span>
                </label>
              </div>
            )}

            {/* IMPERIAL / METRIC */}
            {mode === 'imperial_metric' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Measurement System & Precision
                </div>
                <div className="space-y-1.5 bg-white border border-[#ccc] p-3">
                  {(
                    [
                      ['mm', 'Metric — Millimeters (mm)'],
                      ['cm', 'Metric — Centimeters (cm)'],
                      ['m', 'Metric — Meters (m)'],
                      ['in_frac', 'Imperial — Fractional Inches (e.g. 24 3/8")'],
                      ['in_dec', 'Imperial — Decimal Inches (e.g. 24.375")'],
                    ] as const
                  ).map(([val, label]) => (
                    <label key={val} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="unit_system"
                        checked={selectedUnit === val}
                        onChange={() => setSelectedUnit(val)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                {selectedUnit === 'in_frac' && (
                  <label className="flex items-center gap-2">
                    <span>Fractional Rounding Precision:</span>
                    <select
                      value={imperialPrecision}
                      onChange={(e) => setImperialPrecision(Number(e.target.value) as 8 | 16 | 32 | 64)}
                      className="h-[25px] px-2 bg-white border border-[#999]"
                    >
                      <option value={8}>1/8&quot;</option>
                      <option value={16}>1/16&quot;</option>
                      <option value={32}>1/32&quot;</option>
                      <option value={64}>1/64&quot;</option>
                    </select>
                  </label>
                )}
              </div>
            )}

            {/* THEME */}
            {mode === 'theme' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Application Theme
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setTheme('classic')}
                    className={`p-3 text-left border rounded-[2px] bg-[#f0f0f0] text-[#111] ${
                      theme === 'classic' ? 'border-2 border-[#0078d7]' : 'border-[#aaa]'
                    }`}
                  >
                    <div className="font-semibold">MaxCut Classic (Office 2013 Silver)</div>
                    <div className="text-[11px] text-[#555] mt-1">High-contrast classic Windows desktop look</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`p-3 text-left border rounded-[2px] bg-[#1e242c] text-[#f1f5f9] ${
                      theme === 'dark' ? 'border-2 border-[#38bdf8]' : 'border-[#475569]'
                    }`}
                  >
                    <div className="font-semibold">MaxCut Dark</div>
                    <div className="text-[11px] text-[#cbd5e1] mt-1">Low-glare dark workshop theme</div>
                  </button>
                </div>
              </div>
            )}

            {/* LANGUAGE */}
            {mode === 'language' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Interface Language
                </div>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="h-[26px] w-full px-2 bg-white border border-[#999]"
                >
                  {[
                    'English (US)',
                    'English (UK)',
                    'Afrikaans',
                    'Deutsch',
                    'Español',
                    'Français',
                    'Italiano',
                    'Nederlands',
                    'Polski',
                    'Português',
                  ].map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* PRINT SETTINGS handled by 4-tab layout above */}

            {/* LAYOUT TABS */}
            {mode === 'layout' && activeSubTab === 'Sheet Trim Settings' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Global Sheet Edge Trim (Squaring Cuts)
                </div>
                <div className="grid grid-cols-2 gap-3 bg-white border border-[#ccc] p-3">
                  <label className="flex flex-col gap-1">
                    <span>Trim Top</span>
                    <input
                      type="text"
                      value={trimTopText}
                      onChange={(e) => setTrimTopText(e.target.value)}
                      className="h-[25px] px-2 border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Trim Bottom</span>
                    <input
                      type="text"
                      value={trimBottomText}
                      onChange={(e) => setTrimBottomText(e.target.value)}
                      className="h-[25px] px-2 border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Trim Left</span>
                    <input
                      type="text"
                      value={trimLeftText}
                      onChange={(e) => setTrimLeftText(e.target.value)}
                      className="h-[25px] px-2 border border-[#999]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span>Trim Right</span>
                    <input
                      type="text"
                      value={trimRightText}
                      onChange={(e) => setTrimRightText(e.target.value)}
                      className="h-[25px] px-2 border border-[#999]"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-[#555]">
                  Applies to all sheet materials that do not have per-material Override Trim enabled.
                </p>
              </div>
            )}

            {mode === 'layout' && activeSubTab === 'Optimization Method' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Optimization Method & Multi-Stage Levels
                </div>
                <div className="space-y-1.5 bg-white border border-[#ccc] p-3">
                  {(
                    [
                      ['normal', 'Normal (Best Yield — Free Guillotine)'],
                      ['length_first', 'Multistage — First Cut Follows Sheet Length (Rip First)'],
                      ['width_first', 'Multistage — First Cut Follows Sheet Width (Crosscut First)'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <label key={val} className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" checked={optMode === val} onChange={() => setOptMode(val)} />
                      <span>{lbl}</span>
                    </label>
                  ))}
                  <label className="flex items-center gap-2 pt-2">
                    <span>Maximum turns per sheet:</span>
                    <input
                      type="number"
                      min={1}
                      max={MAX_SHEET_TURNS}
                      disabled={optMode === 'normal'}
                      value={multiStageLevels}
                      onChange={(e) => setMultiStageLevels(parseInt(e.target.value, 10) || 3)}
                      className="h-[24px] w-16 px-2 border border-[#999]"
                    />
                  </label>
                </div>
              </div>
            )}

            {mode === 'layout' && activeSubTab === 'Optimization Engine' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Optimization Engine & Deterministic Seed
                </div>
                <div className="space-y-1.5 bg-white border border-[#ccc] p-3">
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={optEngine === 'legacy'} onChange={() => setOptEngine('legacy')} />
                    <span>MaxCut Legacy Optimization Engine (Fast Guillotine)</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={optEngine === 'new_beta'} onChange={() => setOptEngine('new_beta')} />
                    <span>MaxCut New Optimization Engine (Multi-Pass Strip & Seeded Search)</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      checked={optEngine === 'packing_solver'}
                      onChange={() => setOptEngine('packing_solver')}
                    />
                    <span>Extended Pattern Search</span>
                  </label>
                  <div className="flex items-center gap-2 pt-2">
                    <span>Seed:</span>
                    <input
                      type="number"
                      value={optSeed}
                      onChange={(e) => setOptSeed(parseInt(e.target.value, 10) || 1)}
                      className="h-[24px] w-36 px-2 border border-[#999]"
                    />
                    <button
                      type="button"
                      onClick={() => setOptSeed(Math.floor(Math.random() * 2_000_000_000))}
                      className="h-[24px] px-2 bg-[#f0f0f0] border border-[#999] hover:bg-[#e5f3ff]"
                    >
                      Random Seed
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mode === 'layout' && activeSubTab === 'Saw Kerf' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Global Saw Blade Kerf Thickness
                </div>
                <label className="flex items-center gap-2 bg-white border border-[#ccc] p-3">
                  <span>Blade Thickness:</span>
                  <input
                    type="text"
                    value={globalKerfText}
                    onChange={(e) => setGlobalKerfText(e.target.value)}
                    className="h-[25px] w-32 px-2 border border-[#999]"
                  />
                </label>
              </div>
            )}

            {mode === 'layout' && activeSubTab === 'Wastage Placement' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Wastage Placement Strategy
                </div>
                <div className="space-y-1.5 bg-white border border-[#ccc] p-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      checked={wastagePlacement === 'maximize'}
                      onChange={() => setWastagePlacement('maximize')}
                    />
                    <span>Maximize Yield (Best overall fit)</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      checked={wastagePlacement === 'group_bottom'}
                      onChange={() => setWastagePlacement('group_bottom')}
                    />
                    <span>Group Wastage at Bottom (Consolidate reusable offcut)</span>
                  </label>
                  {optMode === 'normal' && wastagePlacement === 'maximize' && (
                    <NormalStripOption checked={preferNormalStripCuts} onChange={setPreferNormalStripCuts} />
                  )}
                </div>
              </div>
            )}

            {mode === 'layout' && activeSubTab === 'Panel Labelling' && (
              <div className="space-y-3">
                <div className="font-semibold text-[13px] border-b border-[#ccc] pb-1">
                  Diagram Panel Labelling
                </div>
                <select
                  value={diagramLabelling}
                  onChange={(e) => setDiagramLabelling(e.target.value as PanelLabellingType)}
                  className="h-[26px] w-full px-2 bg-white border border-[#999]"
                >
                  <option value="numbers">Numbers (1, 2, 3...)</option>
                  <option value="letters">Letters (A, B, C...)</option>
                  <option value="name">Panel Name</option>
                  <option value="name_group">Panel Name + Group Name</option>
                </select>
              </div>
            )}

            {mode === 'layout' && activeSubTab === 'Layout Grouping' && (
              <div className="space-y-2 bg-white border border-[#ccc] p-3">
                <div className="font-semibold text-[12.5px] mb-1">How would you like your optimization layouts grouped?</div>
                {(
                  [
                    ['size', 'Size'],
                    ['grooving', 'Grooving'],
                    ['holes', 'Holes'],
                    ['edging', 'Edging'],
                    ['labeling', 'Labeling'],
                  ] as const
                ).map(([key, lbl]) => (
                  <label
                    key={key}
                    className={`flex items-center gap-2 ${key === 'size' ? 'opacity-65 cursor-default' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={key === 'size' ? true : layoutGrouping[key]}
                      disabled={key === 'size'}
                      onChange={(e) => {
                        if (key === 'size') return;
                        setLayoutGrouping({ ...layoutGrouping, [key]: e.target.checked });
                      }}
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
            )}

            {/* ITEM DEFAULTS */}
            {mode === 'item_defaults' && activeSubTab === 'Input Panel' && (
              <div className="space-y-3 bg-white border border-[#ccc] p-3">
                <label className="flex flex-col gap-1">
                  <span>Default Sheet Material</span>
                  <select
                    value={defaultMatId}
                    onChange={(e) => setDefaultMatId(e.target.value)}
                    className="h-[26px] px-2 border border-[#999] bg-white"
                  >
                    <option value="">-- First Available Material --</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={subtractEdging}
                    onChange={(e) => setSubtractEdging(e.target.checked)}
                  />
                  <span>Subtract edging thickness from cut size (Include Edging Thickness)</span>
                </label>
              </div>
            )}

            {mode === 'item_defaults' && activeSubTab === 'Input Edging' && (
              <div className="space-y-3 bg-white border border-[#ccc] p-3">
                <label className="flex flex-col gap-1">
                  <span>Default Edging Material</span>
                  <select
                    value={defaultEdgeId}
                    onChange={(e) => setDefaultEdgeId(e.target.value)}
                    className="h-[26px] px-2 border border-[#999] bg-white"
                  >
                    <option value="">-- None --</option>
                    {edgingMaterials.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {mode === 'item_defaults' && activeSubTab === 'Grooving Settings' && (
              <div className="grid grid-cols-3 gap-3 bg-white border border-[#ccc] p-3">
                <label className="flex flex-col gap-1">
                  <span>Default Width (mm)</span>
                  <input
                    type="number"
                    step="0.5"
                    value={grooveWidth}
                    onChange={(e) => setGrooveWidth(parseFloat(e.target.value) || 4)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Default Depth (mm)</span>
                  <input
                    type="number"
                    step="0.5"
                    value={grooveDepth}
                    onChange={(e) => setGrooveDepth(parseFloat(e.target.value) || 8)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Edge Offset (mm)</span>
                  <input
                    type="number"
                    step="1"
                    value={grooveOffset}
                    onChange={(e) => setGrooveOffset(parseFloat(e.target.value) || 18)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
              </div>
            )}

            {mode === 'item_defaults' && activeSubTab === 'Hole Settings' && (
              <div className="grid grid-cols-2 gap-3 bg-white border border-[#ccc] p-3">
                <label className="flex flex-col gap-1">
                  <span>Default Diameter (mm)</span>
                  <input
                    type="number"
                    step="1"
                    value={holeDia}
                    onChange={(e) => setHoleDia(parseFloat(e.target.value) || 35)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Default Depth (mm)</span>
                  <input
                    type="number"
                    step="1"
                    value={holeDepth}
                    onChange={(e) => setHoleDepth(parseFloat(e.target.value) || 12)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Edge Offset (mm)</span>
                  <input
                    type="number"
                    step="1"
                    value={holeEdgeOffset}
                    onChange={(e) => setHoleEdgeOffset(parseFloat(e.target.value) || 22)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>End Distance (mm)</span>
                  <input
                    type="number"
                    step="1"
                    value={holeEndDist}
                    onChange={(e) => setHoleEndDist(parseFloat(e.target.value) || 100)}
                    className="h-[25px] px-2 border border-[#999]"
                  />
                </label>
              </div>
            )}

            {mode === 'item_defaults' && activeSubTab === 'Unrecognized Item' && (
              <div className="space-y-2 bg-white border border-[#ccc] p-3">
                <div className="font-semibold text-[12px]">When importing an unrecognized material:</div>
                {(
                  [
                    ['auto_create', 'Automatically create missing material with default sheet dimensions'],
                    ['prompt', 'Flag & highlight unrecognized material rows for manual mapping'],
                    ['skip', 'Skip rows with unrecognized materials'],
                  ] as const
                ).map(([val, lbl]) => (
                  <label key={val} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="unrecognized_item"
                      checked={unrecognizedAction === val}
                      onChange={() => setUnrecognizedAction(val)}
                    />
                    <span>{lbl}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#f0f0f0] border-t border-[#ccc] flex items-center justify-between gap-2 shrink-0">
          <div>
            {(mode === 'general' || mode === 'print') && (
              <button
                type="button"
                onClick={() => {
                  if (mode === 'print') {
                    setCompany((c) => ({
                      ...c,
                      companyName: DEFAULT_COMPANY_PROFILE.companyName,
                      regNumber: '',
                      vatNumber: '',
                      phone: '',
                      fax: '',
                      email: '',
                      website: '',
                      address: '',
                      address2: '',
                      area: '',
                      province: '',
                      country: '',
                      logoDataUrl: null,
                      logoPlacement: 'center',
                      quoteTermsEnabled: false,
                      quoteTerms: '',
                      invoiceTermsEnabled: false,
                      invoiceTerms: '',
                      accountHolder: '',
                      bankName: '',
                      branchName: '',
                      branchCode: '',
                      accountNumber: '',
                      swiftCode: '',
                    }));
                  } else {
                    setCompany((c) => ({
                      ...c,
                      contactName: '',
                      userEmail: '',
                      userTitle: '',
                      businessSize: '1 to 3 employees',
                      businessTypes: [],
                      experimentalFeatures: false,
                    }));
                    setJobReference('');
                    setAutoCodeEnabled(false);
                    setAutoCodePrefix('JOB-');
                    setAutoCodeCounter(1001);
                    setAutoCodeSuffix('');
                  }
                }}
                className="h-[26px] px-3 bg-white border border-[#999] hover:bg-[#eee] rounded-[2px] cursor-pointer"
              >
                Restore All Tabs to Defaults
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="h-[26px] px-5 bg-gradient-to-b from-white to-[#e4e4e4] hover:from-[#e5f1fb] hover:to-[#cce4f7] border border-[#0078d7] rounded-[2px] font-semibold cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-[26px] px-5 bg-white border border-[#999] hover:bg-[#eee] rounded-[2px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
