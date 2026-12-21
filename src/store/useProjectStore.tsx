import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CompanyProfile,
  CustomerRecord,
  EdgingInputItem,
  EdgingMaterial,
  GrainMatchGroupDef,
  GroupItem,
  HardwareCatalogItem,
  HardwareItem,
  JobDetails,
  LabourCatalogItem,
  LabourItem,
  LibraryCabinetTemplate,
  LibraryItemRecord,
  OptimizationResult,
  OdooAddonSettings,
  OptimizationSettings,
  PanelItem,
  RecentFileEntry,
  SelectedInputItem,
  SheetMaterial,
  TaxSettings,
  UnitSystem,
} from '../core/types';
import { MissingMaterialsDialog } from '../components/MissingMaterialsDialog';
import { ImportedProjectData, ImportedMaterialReference, resolveImportMaterials, mergeMaterialLibrary } from '../core/importMaterialMatching';
import { runOptimization } from '../core/guillotineOptimizer';
import { prepareBoardOptimization } from '../core/prepareBoardOptimization';
import { WORKSHOP_SHEET_MATERIALS } from './workshopMaterials';
import { loadPanelNameHistory, savePanelNameHistory } from '../core/panelNameHistory';
import { exportProjectToMc3Xml, parseMc3File } from '../core/maxcutProjectFile';
import { DEFAULT_ODOO_ADDON_SETTINGS, loadOdooProfile, saveOdooProfile, withoutOdooAddon } from '../core/odooProfile';
import { ensureOdooCustomer } from '../core/odooClient';
import { enqueueOdooOfflineAction, isLikelyOfflineError } from '../core/odooOfflineQueue';
import { loadPersistentUserData, savePersistentUserData } from '../core/persistentUserData';

export type ActiveTab = 'job_details' | 'input' | 'layout' | 'summary';

const STORAGE_KEY = 'maxcut_business_v2_9_6_8_full_catalog';
const HARDWARE_CATALOG_KEY = 'maxcut_hardware_catalog_v1';
const LABOUR_CATALOG_KEY = 'maxcut_labour_catalog_v1';
const LIBRARY_ITEMS_KEY = 'maxcut_library_items_v1';
const CUSTOMERS_CATALOG_KEY = 'maxcut_customers_catalog';
const RECENT_FILES_KEY = 'maxcut_recent_files_v1';

function clearLegacyOdooSettings() {
  try {
    const keys = [STORAGE_KEY, 'maxcut_business_v2_9_6_7_full_catalog'];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key?.startsWith('maxcut_project_data_')) keys.push(key);
    }
    const removeFromSnapshot = (storage: Storage, key: string) => {
      try {
        const raw = storage.getItem(key);
        if (!raw?.includes('"odooAddon"')) return;
        const snapshot = JSON.parse(raw);
        if (!snapshot.settings?.odooAddon) return;
        storage.setItem(key, JSON.stringify({ ...snapshot, settings: withoutOdooAddon(snapshot.settings) }));
      } catch { /* An unreadable legacy snapshot can be left alone. */ }
    };
    keys.forEach((key) => removeFromSnapshot(localStorage, key));
    removeFromSnapshot(sessionStorage, 'maxcut_window_project');
  } catch { /* The desktop profile is stored independently of the WebView cache. */ }
}

export const DEFAULT_SHEET_MATERIALS: SheetMaterial[] = WORKSHOP_SHEET_MATERIALS;

const makeEdging = (
  id: string,
  name: string,
  thicknessMm: number,
  shortCode = '',
  widthMm = 22
): EdgingMaterial => ({
  id,
  name,
  code: shortCode,
  importCode: shortCode,
  materialTag: '',
  supplier: '',
  thickness: thicknessMm / 25.4,
  displayThickness: thicknessMm / 25.4,
  width: widthMm / 25.4,
  rollLength: 15000 / 25.4,
  costPerFoot: 0,
  pricePerFoot: 0,
  costPerMeter: 0,
  pricePerMeter: 60,
  costPerRoll: 0,
  pricePerRoll: 900,
  sellMethod: 'linear',
  wastagePercent: 0,
  machiningCostPerMeter: 0,
  machiningPricePerMeter: 0,
  taxApply1: true,
  taxApply2: false,
  color: '#f6f195',
});

export const DEFAULT_EDGING_MATERIALS: EdgingMaterial[] = [
  makeEdging('edge-8-13-1mm', '8-13 1mm', 1),
  makeEdging('edge-9-2-1mm', '9-2 1mm', 1),
  makeEdging('edge-9-22-1mm', '9-22 1mm', 1),
  makeEdging('edge-amaya-1mm', 'Amaya 1mm', 1),
  makeEdging('edge-american-1mm', 'American 1mm', 1),
  makeEdging('edge-beech-1mm', 'Beech 1mm', 1),
  makeEdging('edge-black-1mm', 'Black 1mm', 1),
  makeEdging('edge-black-cherry-1mm', 'Black cherry 1mm', 1),
  makeEdging('edge-cadbury-oak-1mm', 'Cadbury oak 1mm', 1),
  makeEdging('edge-cappuccino-1mm', 'Cappuccino 1mm', 1),
  makeEdging('edge-caraz-1mm', 'Caraz 1mm', 1),
  makeEdging('edge-cherry-1mm', 'Cherry 1mm', 1),
  makeEdging('edge-coimbra-1mm', 'Coimbra 1mm', 1),
  makeEdging('edge-color-example-36mm', 'Color Example Edging 36mm', 1, 'Col Ex Ed', 36),
  makeEdging('edge-congo-1mm', 'Congo 1mm', 1),
  makeEdging('edge-dark-grey-1mm', 'Dark grey 1mm', 1),
  makeEdging('edge-dark-grey-36mm', 'Dark grey 36mm', 1, '', 36),
  makeEdging('edge-honey-bee-1mm', 'Honey Bee 1mm', 1),
  makeEdging('edge-light-grey-1mm', 'Light grey 1mm', 1),
  makeEdging('edge-light-grey-36mm', 'Light grey 36mm', 1, '', 36),
  makeEdging('edge-marble-1mm', 'Marble 1mm', 1),
  makeEdging('edge-mirror-1mm', 'Mirror 1mm', 1),
  makeEdging('edge-monument-oak-1mm', 'Monument Oak 1mm', 1),
  makeEdging('edge-natural-oak-1mm', 'Natural oak 1mm', 1),
  makeEdging('edge-neuro-1mm', 'Neuro 1mm', 1),
  makeEdging('edge-off-white-1mm', 'Off White 1mm', 1),
  makeEdging('edge-petrol-blue-1mm', 'Petrol Blue 1mm', 1),
  makeEdging('edge-piana-oak-1mm', 'Piana Oak 1mm', 1),
  makeEdging('edge-royal-teak-1mm', 'Royal teak 1mm', 1),
  makeEdging('edge-sapeli-1mm', 'Sapeli 1mm', 1),
  makeEdging('edge-savina-1mm', 'Savina 1mm', 1),
  makeEdging('edge-silver-brush-1mm', 'Silver brush 1mm', 1),
  makeEdging('edge-stone-grey-1mm', 'Stone Grey 1mm', 1),
  makeEdging('edge-summer-oak-1mm', 'Summer oak 1mm', 1),
  makeEdging('edge-swiz-oak-1mm', 'Swiz Oak 1mm', 1),
  makeEdging('edge-versasca-1mm', 'Versasca 1mm', 1),
  makeEdging('edge-white-1mm', 'White 1mm', 1),
  makeEdging('edge-white-36mm', 'White 36mm', 1, '', 36),
];

export const DEFAULT_HARDWARE_CATALOG: HardwareCatalogItem[] = [
  { id: 'hwcat-hinge', name: '110° Clip-On Hinge + Plate', code: 'HNG-110', importCode: 'HNG-110', unitDescription: 'each', costPerUnit: 180, pricePerUnit: 250, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-handle', name: 'Brushed Steel Cabinet Handle 160mm', code: 'HDL-160', importCode: 'HDL-160', unitDescription: 'each', costPerUnit: 220, pricePerUnit: 320, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-runner', name: 'Soft-Close Drawer Runner 500mm', code: 'RNR-500', importCode: 'RNR-500', unitDescription: 'pair', costPerUnit: 650, pricePerUnit: 950, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-leg', name: '150mm Adjustable Plinth Leg', code: 'LEG-150', importCode: 'LEG-150', unitDescription: 'each', costPerUnit: 85, pricePerUnit: 140, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-shelfstud', name: '5mm Metal Shelf Stud', code: 'STD-5MM', importCode: 'STD-5MM', unitDescription: 'each', costPerUnit: 10, pricePerUnit: 20, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-wallanchor', name: 'Cabinet Wall Hanging Bracket', code: 'WAB-01', importCode: 'WAB-01', unitDescription: 'pair', costPerUnit: 150, pricePerUnit: 240, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-screw-8x16', name: 'Chipboard Screw 4x16mm (Box 100)', code: 'SCR-416', importCode: 'SCR-416', unitDescription: 'box', costPerUnit: 180, pricePerUnit: 260, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-screw-8x30', name: 'Chipboard Screw 4x30mm (Box 100)', code: 'SCR-430', importCode: 'SCR-430', unitDescription: 'box', costPerUnit: 240, pricePerUnit: 340, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
  { id: 'hwcat-screw-8x40', name: 'Chipboard Screw 4x40mm (Box 100)', code: 'SCR-440', importCode: 'SCR-440', unitDescription: 'box', costPerUnit: 290, pricePerUnit: 400, machiningCostPerUnit: 0, machiningPricePerUnit: 0, taxApply1: true, taxApply2: false },
];

export const DEFAULT_LABOUR_CATALOG: LabourCatalogItem[] = [
  { id: 'labcat-assembly', name: 'Cabinet Assembly', code: 'LAB-ASM', importCode: 'LAB-ASM', unitDescription: 'hours', calcMode: 'per_hour', costPerUnit: 800, pricePerUnit: 1500, taxApply1: true, taxApply2: false },
  { id: 'labcat-install', name: 'Site Installation', code: 'LAB-INS', importCode: 'LAB-INS', unitDescription: 'hours', calcMode: 'per_hour', costPerUnit: 1000, pricePerUnit: 1800, taxApply1: true, taxApply2: false },
  { id: 'labcat-cnc', name: 'CNC Drilling & Grooving', code: 'LAB-CNC', importCode: 'LAB-CNC', unitDescription: 'panels', calcMode: 'per_panel', costPerUnit: 50, pricePerUnit: 120, taxApply1: true, taxApply2: false },
  { id: 'labcat-design', name: 'CAD / Shop Drawings', code: 'LAB-CAD', importCode: 'LAB-CAD', unitDescription: 'fixed', calcMode: 'fixed', costPerUnit: 1500, pricePerUnit: 3000, taxApply1: true, taxApply2: false },
];

export const DEFAULT_LIBRARY_TEMPLATES: LibraryCabinetTemplate[] = [
  {
    id: 'lib-f300',
    code: 'F300',
    name: 'F300 — Floor Base Unit (300mm / Single Door)',
    defaultHeight: 720 / 25.4,
    defaultWidth: 300 / 25.4,
    defaultDepth: 560 / 25.4,
    parts: [
      {
        name: 'F300 Gable (Left/Right Side)',
        lengthFormula: 'height',
        widthFormula: 'depth',
        quantity: 2,
        edgeFrontOnly: true,
      },
      {
        name: 'F300 Bottom Deck',
        lengthFormula: 'inner_width',
        widthFormula: 'depth',
        quantity: 1,
        edgeFrontOnly: true,
      },
      {
        name: 'F300 Adjustable Shelf',
        lengthFormula: 'inner_width',
        widthFormula: 'depth',
        quantity: 1,
        edgeFrontOnly: true,
      },
      {
        name: 'F300 Door Front',
        lengthFormula: 'height',
        widthFormula: 'width',
        quantity: 1,
        edgeAllRound: true,
      },
    ],
  },
  {
    id: 'lib-fc90',
    code: 'FC90',
    name: 'FC90 — Floor Corner Unit 90° (900x900mm)',
    defaultHeight: 720 / 25.4,
    defaultWidth: 900 / 25.4,
    defaultDepth: 560 / 25.4,
    parts: [
      {
        name: 'FC90 End Gables',
        lengthFormula: 'height',
        widthFormula: 'depth',
        quantity: 2,
        edgeFrontOnly: true,
      },
      {
        name: 'FC90 Corner Deck & Top',
        lengthFormula: 'width',
        widthFormula: 'depth',
        quantity: 2,
        edgeFrontOnly: true,
      },
      {
        name: 'FC90 Bi-Fold Doors',
        lengthFormula: 'height',
        widthFormula: 'inner_width',
        quantity: 2,
        edgeAllRound: true,
      },
    ],
  },
];

const SAMPLE_SHEET_ID = WORKSHOP_SHEET_MATERIALS[0]?.id || 'mat-white-example-board-0';

export const SAMPLE_PANELS: PanelItem[] = [
  {
    id: 'panel-1',
    name: 'Cabinet Side Gable',
    groupTag: 'F300',
    materialId: SAMPLE_SHEET_ID,
    length: 720 / 25.4,
    width: 560 / 25.4,
    quantity: 4,
    grain: 'length',
    rotationMode: 'allow_when_no_grain',
    edging: {
      length1: 'edge-white-1mm',
    },
    longExpansion: 0,
    shortExpansion: 0,
    enabled: true,
    notes: 'Front edge 1mm White PVC',
  },
  {
    id: 'panel-2',
    name: 'Base Bottom Shelf',
    groupTag: 'F300',
    materialId: SAMPLE_SHEET_ID,
    length: 568 / 25.4,
    width: 560 / 25.4,
    quantity: 2,
    grain: 'length',
    rotationMode: 'allow_when_no_grain',
    edging: {
      length1: 'edge-white-1mm',
    },
    longExpansion: 0,
    shortExpansion: 0,
    enabled: true,
  },
  {
    id: 'panel-3',
    name: 'Door Panel',
    groupTag: 'F300',
    materialId: SAMPLE_SHEET_ID,
    length: 715 / 25.4,
    width: 296 / 25.4,
    quantity: 4,
    grain: 'length',
    rotationMode: 'never_rotate',
    edging: {
      length1: 'edge-white-1mm',
      length2: 'edge-white-1mm',
      width1: 'edge-white-1mm',
      width2: 'edge-white-1mm',
    },
    longExpansion: 0,
    shortExpansion: 0,
    holes: {
      enabled: true,
      edge: 'length1',
      offsetFromEdge: 22 / 25.4,
      distanceFromEnds: 100 / 25.4,
      diameter: 35 / 25.4,
      depth: 12 / 25.4,
    },
    holesList: [
      { id: 'h-sample-1', edge: 'length1', xPos: 100 / 25.4, yPos: 22 / 25.4, diameter: 35 / 25.4, depth: 12 / 25.4, label: 'Top Hinge' },
      { id: 'h-sample-2', edge: 'length1', xPos: 615 / 25.4, yPos: 22 / 25.4, diameter: 35 / 25.4, depth: 12 / 25.4, label: 'Bottom Hinge' },
    ],
    enabled: true,
    notes: '1mm PVC all round + 35mm hinge holes',
  },
];

export const DEFAULT_HARDWARE: HardwareItem[] = [
  {
    id: 'hw-1',
    catalogId: 'hwcat-hinge',
    name: '110° Clip-On Hinge + Plate',
    code: 'HNG-110',
    unitDescription: 'each',
    unitCost: 180,
    sellPrice: 250,
    quantity: 8,
    enabled: true,
    taxApply1: true,
    taxApply2: false,
  },
  {
    id: 'hw-2',
    catalogId: 'hwcat-leg',
    name: '150mm Adjustable Plinth Leg',
    code: 'LEG-150',
    unitDescription: 'each',
    unitCost: 85,
    sellPrice: 140,
    quantity: 8,
    enabled: true,
    taxApply1: true,
    taxApply2: false,
  },
];

export const DEFAULT_LABOUR: LabourItem[] = [
  {
    id: 'lab-1',
    catalogId: 'labcat-assembly',
    name: 'Cabinet Assembly',
    unitDescription: 'hours',
    calcMode: 'per_hour',
    ratePerUnit: 800,
    sellRate: 1500,
    quantity: 3,
    enabled: true,
    taxApply1: true,
    taxApply2: false,
  },
];

export const DEFAULT_CUSTOMERS: CustomerRecord[] = [
  {
    id: 'cust-1',
    name: 'Urban Vibe Interior Design Ltd',
    contactPerson: 'David Miller',
    email: 'info@urbanvibe.design',
    phone: '+254 20 123 4567',
    cell: '+254 712 345 678',
    faxNo: '',
    address: 'Suite 401, Westlands Business Park, Nairobi, Kenya',
    taxRegistrationNo: 'P051234567Z',
    deliveryAddress1: 'Westlands Business Park',
    deliveryAddress2: 'Suite 401',
    areaName: 'Westlands',
    areaCode: '00100',
    province: 'Nairobi',
    country: 'Kenya',
  },
  {
    id: 'cust-2',
    name: 'Apex Kitchens & Joinery',
    contactPerson: 'Sarah Jenkins',
    email: 'orders@apexjoinery.com',
    phone: '+254 20 890 1234',
    cell: '+254 722 987 654',
    faxNo: '',
    address: 'Warehouse 12, Industrial Area, Nairobi, Kenya',
    taxRegistrationNo: 'P059876543A',
  },
  {
    id: 'cust-3',
    name: 'Modern Edge Custom Furniture',
    contactPerson: 'Brian Ochieng',
    email: 'brian@modernedge.ke',
    phone: '+254 20 555 7890',
    cell: '+254 733 456 789',
    faxNo: '',
    address: 'Kilimani Commercial Centre, Argwings Kodhek Rd',
    taxRegistrationNo: 'P051122334K',
  },
];

export const DEFAULT_JOB_DETAILS: JobDetails = {
  jobName: 'New Job',
  jobCode: 'New Job',
  jobReference: '',
  quoteNumber: '',
  invoiceNumber: '',
  dateRequired: '',
  customerName: '',
  contactPerson: '',
  taxRegistrationNo: '',
  cell: '',
  phone: '',
  faxNo: '',
  email: '',
  address: '',
  deliveryAddress1: '',
  deliveryAddress2: '',
  province: '',
  country: '',
  areaName: '',
  gpsCoords: '',
  areaCode: '',
  deliveryCharge: 0,
  notes: '',
  status: 'Draft',
};

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
  applyTax1: true,
  tax1Name: 'VAT',
  tax1Percent: 16,
  applyTax2: false,
  tax2Name: 'Tax 2',
  tax2Percent: 0,
  applyTax2ToTax1: false,
  taxInclusive: false,
};

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  companyName: 'MaxCut Workshop & Joinery',
  contactName: '',
  email: '',
  phone: '',
  fax: '',
  website: '',
  address: '',
  address2: '',
  area: '',
  province: '',
  country: '',
  regNumber: '',
  vatNumber: '',
  logoDataUrl: null,
  logoPlacement: 'center',
  bankName: '',
  accountHolder: '',
  accountNumber: '',
  branchName: '',
  branchCode: '',
  swiftCode: '',
  quoteTerms: '',
  invoiceTerms: '',
  quoteTermsEnabled: false,
  invoiceTermsEnabled: false,
  userTitle: '',
  userEmail: '',
  businessSize: '1 to 3 employees',
  businessTypes: [],
  experimentalFeatures: false,
};

export const DEFAULT_SETTINGS: OptimizationSettings = {
  mode: 'normal',
  multiStageLevels: 3,
  optimizationSeed: 1854737584,
  previousSeeds: [1854737584],
  subtractEdgingFromCutSize: false,
  costingMethod: 'full_sheets',
  costPerCut: 0,
  edgingChargePerFoot: 0,
  markupPercent: 0,
  taxPercent: 16,
  taxSettings: DEFAULT_TAX_SETTINGS,
  currencySymbol: 'Ksh',
  currencySettings: {
    useRegionalSettings: false,
    currencySymbol: 'Ksh',
    symbolPosition: 'Before',
  },
  companyProfile: DEFAULT_COMPANY_PROFILE,
  summaryDisplay: {
    showProfit: true,
    showPricingGraph: true,
    showSheetUtilizationGraph: true,
    customerDiscountPercent: 0,
    partialSheetThresholdPercent: 100,
  },
  autoJobCode: {
    enabled: false,
    prefix: 'JOB-',
    counter: 1001,
    suffix: '',
  },
  defaultGroove: {
    widthMm: 4,
    depthMm: 8,
    offsetMm: 18,
  },
  defaultHole: {
    diameterMm: 35,
    depthMm: 12,
    edgeOffsetMm: 22,
    endDistanceMm: 100,
  },
  dxfSettings: {
    layerNamePrefix: '',
    useLegacyDxfLayers: false,
    sheetLayer: 'SHEET',
    panelLayer: 'PANELS',
    cutLineLayer: 'CUTLINES',
    holeLayer: 'HOLES',
    grooveLayer: 'GROOVING',
    labelLayer: 'LABELS',
    offcutLayer: 'OFFCUTS',
    preset: 'generic',
  },
  theme: 'classic',
  language: 'English (US)',
  unrecognizedItemAction: 'auto_create',
  imperialFractionPrecision: 64,
  minReusableOffcutDimension: 6,
  minReusableOffcutWidth: 6,
  projectTitle: 'New Job',
  customerName: '',
  defaultMaterialId: '',
  defaultEdgingId: '',
  engine: 'legacy',
  diagramLabelling: 'numbers',
  reportLabelling: 'numbers',
  panelIdDisplay: 'none',
  wastagePlacement: 'maximize',
  layoutGrouping: {
    size: true,
    grooving: true,
    holes: true,
    edging: true,
    labeling: true,
  },
  fontSettings: {
    screenPanelFontSize: 48,
    screenPanelDimFontSize: 42,
    screenSheetDimFontSize: 42,
    screenFontColor: '#000000',
    printPanelFontSize: 30,
    printPanelDimFontSize: 26,
    printSheetDimFontSize: 26,
    printFontColor: '#000000',
  },
  textSettings: {
    screenHideDimensionsThatDoNotFit: true,
    screenRotateLabelToLongestSide: true,
    printHideDimensionsThatDoNotFit: true,
    printRotateLabelToLongestSide: true,
    displayLengthBeforeWidth: true,
  },
  lineFillSettings: {
    screenSheetLineThickness: 6,
    screenSheetLineColor: '#000000',
    screenSheetFillColor: '#ffcc00',
    screenEdgingLineThickness: 6,
    screenEdgingLineColor: '#000000',
    screenPanelLineThickness: 6,
    screenPanelLineColor: '#000000',
    screenPanelFillColor: '#f48636',
    screenDisplayCutLines: true,
    screenCutLineColor: '#0066cc',
    screenDisplayGrooveLines: true,
    screenGrooveLineColor: '#00aa44',
    screenDisplayHoles: true,
    screenHoleLineColor: '#7b2cbf',

    printSheetLineThickness: 1,
    printSheetLineColor: '#000000',
    printSheetFillColor: '#ffffff',
    printEdgingLineThickness: 3,
    printEdgingLineColor: '#000000',
    printPanelLineThickness: 3,
    printPanelLineColor: '#000000',
    printPanelFillColor: '#ffffff',
    printDisplayCutLines: true,
    printCutLineColor: '#000000',
    printDisplayGrooveLines: true,
    printGrooveLineColor: '#000000',
    printDisplayHoles: true,
    printHoleLineColor: '#000000',
  },
  panelDefaults: {
    optimizerPanelRotation: 'Allow Rotation When Sheet Has No Grain',
    panelEdgingThickness: 'Exclude Edging Thickness',
    smallestAllowedLength: 0,
    smallestAllowedWidth: 0,
    longExpansion: 0,
    shortExpansion: 0,
    expansionBehavior: 'Default for Start of Job',
  },
  lockedSheetIds: [],
  manualPlacementOverrides: {},
};

function mergeSettings(raw?: Partial<OptimizationSettings>): OptimizationSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    currencySettings: {
      ...DEFAULT_SETTINGS.currencySettings!,
      ...(raw.currencySettings || {}),
    },
    taxSettings: {
      ...DEFAULT_SETTINGS.taxSettings!,
      ...(raw.taxSettings || {}),
    },
    companyProfile: {
      ...DEFAULT_SETTINGS.companyProfile!,
      ...(raw.companyProfile || {}),
    },
    summaryDisplay: {
      ...DEFAULT_SETTINGS.summaryDisplay!,
      ...(raw.summaryDisplay || {}),
    },
    autoJobCode: {
      ...DEFAULT_SETTINGS.autoJobCode!,
      ...(raw.autoJobCode || {}),
    },
    defaultGroove: {
      ...DEFAULT_SETTINGS.defaultGroove!,
      ...(raw.defaultGroove || {}),
    },
    defaultHole: {
      ...DEFAULT_SETTINGS.defaultHole!,
      ...(raw.defaultHole || {}),
    },
    dxfSettings: {
      ...DEFAULT_SETTINGS.dxfSettings!,
      ...(raw.dxfSettings || {}),
    },
    layoutGrouping: {
      ...DEFAULT_SETTINGS.layoutGrouping!,
      ...(raw.layoutGrouping || {}),
    },
    fontSettings: {
      ...DEFAULT_SETTINGS.fontSettings!,
      ...(raw.fontSettings || {}),
    },
    textSettings: {
      ...DEFAULT_SETTINGS.textSettings!,
      ...(raw.textSettings || {}),
    },
    lineFillSettings: {
      ...DEFAULT_SETTINGS.lineFillSettings!,
      ...(raw.lineFillSettings || {}),
    },
    panelDefaults: {
      ...DEFAULT_SETTINGS.panelDefaults!,
      ...(raw.panelDefaults || {}),
    },
    lockedSheetIds: [],
    manualPlacementOverrides: {},
  };
}

export function computeGroupMultiplier(groupId: string | undefined, groups: GroupItem[]): { multiplier: number; enabled: boolean } {
  if (!groupId) return { multiplier: 1, enabled: true };
  let multiplier = 1;
  let enabled = true;
  let curr: string | undefined = groupId;
  const visited = new Set<string>();
  while (curr && !visited.has(curr)) {
    visited.add(curr);
    const grp = groups.find((g) => g.id === curr);
    if (!grp) break;
    if (!grp.enabled) enabled = false;
    multiplier *= Math.max(1, grp.quantity || 1);
    curr = grp.parentGroupId;
  }
  return { multiplier, enabled };
}

export interface ProjectStateSnapshot {
  unit: UnitSystem;
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  panels: PanelItem[];
  edgingItems: EdgingInputItem[];
  hardware: HardwareItem[];
  labour: LabourItem[];
  groups: GroupItem[];
  grainMatchGroups: GrainMatchGroupDef[];
  jobDetails: JobDetails;
  settings: OptimizationSettings;
  activeTab?: ActiveTab;
}

interface HistoryPayload {
  panels: PanelItem[];
  edgingItems: EdgingInputItem[];
  hardware: HardwareItem[];
  labour: LabourItem[];
  groups: GroupItem[];
  jobDetails: JobDetails;
}

interface ProjectContextValue extends ProjectStateSnapshot {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isDirty: boolean;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  markJobSaved: (newJobName?: string, filePath?: string | null) => void;
  currentFilePath: string | null;
  setCurrentFilePath: React.Dispatch<React.SetStateAction<string | null>>;
  recentFiles: RecentFileEntry[];
  addRecentFile: (name: string, path?: string) => void;
  setUnit: (unit: UnitSystem) => void;
  setMaterials: React.Dispatch<React.SetStateAction<SheetMaterial[]>>;
  setEdgingMaterials: React.Dispatch<React.SetStateAction<EdgingMaterial[]>>;
  hardwareCatalog: HardwareCatalogItem[];
  setHardwareCatalog: React.Dispatch<React.SetStateAction<HardwareCatalogItem[]>>;
  labourCatalog: LabourCatalogItem[];
  setLabourCatalog: React.Dispatch<React.SetStateAction<LabourCatalogItem[]>>;
  setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>>;
  setEdgingItems: React.Dispatch<React.SetStateAction<EdgingInputItem[]>>;
  setHardware: React.Dispatch<React.SetStateAction<HardwareItem[]>>;
  setLabour: React.Dispatch<React.SetStateAction<LabourItem[]>>;
  setGroups: React.Dispatch<React.SetStateAction<GroupItem[]>>;
  setGrainMatchGroups: React.Dispatch<React.SetStateAction<GrainMatchGroupDef[]>>;
  setJobDetails: React.Dispatch<React.SetStateAction<JobDetails>>;
  setSettings: React.Dispatch<React.SetStateAction<OptimizationSettings>>;
  odooProfileLoading: boolean;
  odooProfileError?: string;
  saveOdooAddon: (profile: OdooAddonSettings) => Promise<void>;
  libraryTemplates: LibraryCabinetTemplate[];
  libraryItems: LibraryItemRecord[];
  setLibraryItems: React.Dispatch<React.SetStateAction<LibraryItemRecord[]>>;
  saveToLibrary: (item: LibraryItemRecord) => void;
  deleteLibraryItem: (id: string) => void;
  optimizationResult: OptimizationResult;
  selectedSheetIndex: number;
  setSelectedSheetIndex: (index: number) => void;
  isOptimizationStale: boolean;
  isOptimizing: boolean;
  reOptimize: () => void;
  optimizeWithoutReference: () => OptimizationResult;
  effectivePanels: PanelItem[];
  customers: CustomerRecord[];
  setCustomers: React.Dispatch<React.SetStateAction<CustomerRecord[]>>;
  addCustomer: (customer: CustomerRecord) => void;
  updateCustomer: (customer: CustomerRecord) => void;
  deleteCustomer: (id: string) => void;
  selectedItem: SelectedInputItem | null;
  setSelectedItem: React.Dispatch<React.SetStateAction<SelectedInputItem | null>>;
  selectedIds: string[];
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  loadSampleJob: () => void;
  clearNewProject: () => void;
  combineProjectData: (fileContent: string) => Promise<{ ok: boolean; error?: string; canceled?: boolean; addedCount?: number }>;
  exportProjectJson: () => string;
  exportProjectMc3Xml: () => string;
  importProjectJson: (jsonText: string, fileName?: string, filePath?: string) => Promise<{ ok: boolean; error?: string; canceled?: boolean }>;
  importInputItems: (data: ImportedProjectData) => Promise<boolean>;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

const MAX_HISTORY = 50;

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const windowId = useMemo<string>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const fromUrl = urlParams.get('windowId');
      if (fromUrl) {
        sessionStorage.setItem('maxcut_window_id', fromUrl);
        return fromUrl;
      }
      const fromSession = sessionStorage.getItem('maxcut_window_id');
      if (fromSession) return fromSession;
    } catch {}
    const newId = 'win_' + Math.random().toString(36).slice(2, 10);
    try {
      sessionStorage.setItem('maxcut_window_id', newId);
    } catch {}
    return newId;
  }, []);

  const isNewJob = useMemo<boolean>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('newJob') === 'true' || urlParams.get('new') === 'true') {
        return true;
      }
      if (sessionStorage.getItem('maxcut_window_initialized') === 'true') {
        return false;
      }
      // Fresh app / window launch always opens a clean New Job (like Real MaxCut)
      return true;
    } catch {}
    return true;
  }, [windowId]);

  useEffect(() => {
    const activeKey = `maxcut_window_active_${windowId}`;
    const beat = () => {
      try {
        localStorage.setItem(activeKey, String(Date.now()));
      } catch {}
    };
    beat();
    const interval = setInterval(beat, 1500);
    const cleanup = () => {
      try {
        localStorage.removeItem(activeKey);
      } catch {}
    };
    window.addEventListener('beforeunload', cleanup);
    return () => {
      clearInterval(interval);
      cleanup();
      window.removeEventListener('beforeunload', cleanup);
    };
  }, [windowId]);

  useEffect(() => {
    try {
      sessionStorage.setItem('maxcut_window_initialized', 'true');
    } catch {}
  }, []);

  const [activeTab, setActiveTabState] = useState<ActiveTab>(() => {
    // Projects open on their source items before the first optimisation.
    return 'input';
  });

  const setActiveTab = useCallback((tab: ActiveTab) => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem('maxcut_active_tab', tab);
      localStorage.setItem(`maxcut_active_tab_${windowId}`, tab);
      localStorage.setItem('maxcut_active_tab', tab);
    } catch {}
  }, [windowId]);

  const initialData = useMemo<ProjectStateSnapshot>(() => {
    const blank: ProjectStateSnapshot = {
      unit: 'mm',
      materials: DEFAULT_SHEET_MATERIALS,
      edgingMaterials: DEFAULT_EDGING_MATERIALS,
      panels: [],
      edgingItems: [],
      hardware: [],
      labour: [],
      groups: [],
      grainMatchGroups: [],
      jobDetails: DEFAULT_JOB_DETAILS,
      settings: DEFAULT_SETTINGS,
      activeTab: 'input',
    };
    try {
      const sessionSaved = !isNewJob ? sessionStorage.getItem('maxcut_window_project') : null;
      const targetSource =
        sessionSaved ||
        (!isNewJob ? localStorage.getItem(`maxcut_project_data_${windowId}`) : null) ||
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('maxcut_business_v2_9_6_7_full_catalog');

      if (targetSource) {
        const parsed = JSON.parse(targetSource);
        if (parsed && Array.isArray(parsed.materials) && Array.isArray(parsed.panels)) {
          const existingMatNames = new Set(parsed.materials.map((m: SheetMaterial) => m.name.toLowerCase().trim()));
          const mergedMaterials = [
            ...parsed.materials,
            ...WORKSHOP_SHEET_MATERIALS.filter((m) => !existingMatNames.has(m.name.toLowerCase().trim())),
          ];

          if (isNewJob) {
            // Fresh launch: preserve user's persistent catalogs & settings, but start a clean New Job
            return {
              ...blank,
              unit: parsed.unit || 'mm',
              materials: mergedMaterials,
              edgingMaterials: parsed.edgingMaterials || DEFAULT_EDGING_MATERIALS,
              grainMatchGroups: parsed.grainMatchGroups || [],
              settings: mergeSettings(parsed.settings),
              activeTab: 'input',
            };
          }

          return {
            unit: parsed.unit || 'mm',
            materials: mergedMaterials,
            edgingMaterials: parsed.edgingMaterials || DEFAULT_EDGING_MATERIALS,
            panels: parsed.panels,
            edgingItems: parsed.edgingItems || [],
            hardware: parsed.hardware || [],
            labour: parsed.labour || [],
            groups: parsed.groups || [],
            grainMatchGroups: parsed.grainMatchGroups || [],
            jobDetails: { ...DEFAULT_JOB_DETAILS, ...(parsed.jobDetails || {}) },
            settings: mergeSettings(parsed.settings),
            activeTab: 'input',
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return blank;
  }, [windowId, isNewJob]);

  const [unit, setUnit] = useState<UnitSystem>(initialData.unit);
  const [materials, setMaterials] = useState<SheetMaterial[]>(initialData.materials);
  const [edgingMaterials, setEdgingMaterials] = useState<EdgingMaterial[]>(initialData.edgingMaterials);
  const [panels, setPanelsRaw] = useState<PanelItem[]>(initialData.panels);
  const [edgingItems, setEdgingItemsRaw] = useState<EdgingInputItem[]>(initialData.edgingItems || []);
  const [hardware, setHardwareRaw] = useState<HardwareItem[]>(initialData.hardware);
  const [labour, setLabourRaw] = useState<LabourItem[]>(initialData.labour);
  const [groups, setGroupsRaw] = useState<GroupItem[]>(initialData.groups || []);
  const [grainMatchGroups, setGrainMatchGroups] = useState<GrainMatchGroupDef[]>(initialData.grainMatchGroups || []);
  const [jobDetails, setJobDetailsRaw] = useState<JobDetails>(initialData.jobDetails);
  const legacyOdooAddon = useRef(initialData.settings.odooAddon).current;
  const [projectSettings, setProjectSettings] = useState<OptimizationSettings>(() => withoutOdooAddon(initialData.settings));
  const [odooAddon, setOdooAddon] = useState<OdooAddonSettings>();
  const [odooProfileLoading, setOdooProfileLoading] = useState(true);
  const [odooProfileError, setOdooProfileError] = useState<string>();
  const settings = useMemo(() => odooAddon ? { ...projectSettings, odooAddon } : projectSettings, [projectSettings, odooAddon]);
  const setSettings = useCallback<React.Dispatch<React.SetStateAction<OptimizationSettings>>>((update) => {
    setProjectSettings((previous) => withoutOdooAddon(typeof update === 'function' ? update(previous) : update));
  }, []);

  useEffect(() => {
    let active = true;
    const legacy = legacyOdooAddon ? { ...DEFAULT_ODOO_ADDON_SETTINGS, ...legacyOdooAddon } : undefined;
    void (async () => {
      try {
        const saved = await loadOdooProfile();
        if (!active) return;
        if (saved) setOdooAddon(saved);
        else if (legacy) {
          // Upgrade the existing local connection once before removing it from project snapshots.
          await saveOdooProfile(legacy);
          if (active) setOdooAddon(legacy);
        }
        if (active) clearLegacyOdooSettings();
      } catch (error) {
        if (active) {
          setOdooAddon(legacy);
          setOdooProfileError(error instanceof Error ? error.message : 'Could not load the saved Odoo connection.');
        }
      } finally {
        if (active) setOdooProfileLoading(false);
      }
    })();
    return () => { active = false; };
  }, [legacyOdooAddon]);

  const saveOdooAddon = async (profile: OdooAddonSettings) => {
    await saveOdooProfile(profile);
    clearLegacyOdooSettings();
    setOdooAddon(profile);
    setOdooProfileError(undefined);
  };
  const CURRENT_FILE_PATH_KEY = 'maxcut_current_file_path_v1';
  const [currentFilePath, setCurrentFilePathRaw] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(CURRENT_FILE_PATH_KEY);
      // Only restore if it looks like an absolute path (drive letter or UNC/root)
      return saved && (/^[a-zA-Z]:[\\/]/.test(saved) || saved.startsWith('\\\\') || saved.startsWith('/'))
        ? saved
        : null;
    } catch {
      return null;
    }
  });
  const setCurrentFilePath: React.Dispatch<React.SetStateAction<string | null>> = useCallback((update) => {
    setCurrentFilePathRaw((prev) => {
      const next = typeof update === 'function' ? update(prev) : update;
      try {
        if (next) localStorage.setItem(CURRENT_FILE_PATH_KEY, next);
        else localStorage.removeItem(CURRENT_FILE_PATH_KEY);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);
  const [selectedItem, setSelectedItem] = useState<SelectedInputItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Undo / Redo History Stack
  const undoStackRef = useRef<HistoryPayload[]>([]);
  const redoStackRef = useRef<HistoryPayload[]>([]);
  const isRestoringHistoryRef = useRef(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const liveStateRef = useRef<HistoryPayload>({
    panels,
    edgingItems,
    hardware,
    labour,
    groups,
    jobDetails,
  });
  liveStateRef.current = { panels, edgingItems, hardware, labour, groups, jobDetails };

  const recordUndoCheckpoint = useCallback(() => {
    if (isRestoringHistoryRef.current) return;
    const snap: HistoryPayload = JSON.parse(JSON.stringify(liveStateRef.current));
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > MAX_HISTORY) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
  }, []);

  const setPanels: React.Dispatch<React.SetStateAction<PanelItem[]>> = useCallback(
    (updater) => {
      recordUndoCheckpoint();
      setPanelsRaw(updater);
    },
    [recordUndoCheckpoint]
  );

  const setEdgingItems: React.Dispatch<React.SetStateAction<EdgingInputItem[]>> = useCallback(
    (updater) => {
      recordUndoCheckpoint();
      setEdgingItemsRaw(updater);
    },
    [recordUndoCheckpoint]
  );

  const setHardware: React.Dispatch<React.SetStateAction<HardwareItem[]>> = useCallback(
    (updater) => {
      recordUndoCheckpoint();
      setHardwareRaw(updater);
    },
    [recordUndoCheckpoint]
  );

  const setLabour: React.Dispatch<React.SetStateAction<LabourItem[]>> = useCallback(
    (updater) => {
      recordUndoCheckpoint();
      setLabourRaw(updater);
    },
    [recordUndoCheckpoint]
  );

  const setGroups: React.Dispatch<React.SetStateAction<GroupItem[]>> = useCallback(
    (updater) => {
      recordUndoCheckpoint();
      setGroupsRaw(updater);
    },
    [recordUndoCheckpoint]
  );

  const setJobDetails: React.Dispatch<React.SetStateAction<JobDetails>> = useCallback((updater) => {
    setJobDetailsRaw(updater);
  }, []);

  const undo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    isRestoringHistoryRef.current = true;
    redoStackRef.current.push(JSON.parse(JSON.stringify(liveStateRef.current)));
    setPanelsRaw(prev.panels);
    setEdgingItemsRaw(prev.edgingItems);
    setHardwareRaw(prev.hardware);
    setLabourRaw(prev.labour);
    setGroupsRaw(prev.groups);
    setJobDetailsRaw(prev.jobDetails);
    setHistoryVersion((v) => v + 1);
    setTimeout(() => {
      isRestoringHistoryRef.current = false;
    }, 0);
  }, []);

  const redo = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    isRestoringHistoryRef.current = true;
    undoStackRef.current.push(JSON.parse(JSON.stringify(liveStateRef.current)));
    setPanelsRaw(next.panels);
    setEdgingItemsRaw(next.edgingItems);
    setHardwareRaw(next.hardware);
    setLabourRaw(next.labour);
    setGroupsRaw(next.groups);
    setJobDetailsRaw(next.jobDetails);
    setHistoryVersion((v) => v + 1);
    setTimeout(() => {
      isRestoringHistoryRef.current = false;
    }, 0);
  }, []);

  const canUndo = useMemo(() => undoStackRef.current.length > 0, [historyVersion]);
  const canRedo = useMemo(() => redoStackRef.current.length > 0, [historyVersion]);

  // Persistent Catalogs (Hardware, Labour, Customers, Library Items, Recent Files)
  const [hardwareCatalog, setHardwareCatalog] = useState<HardwareCatalogItem[]>(() => {
    try {
      const saved = localStorage.getItem(HARDWARE_CATALOG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return DEFAULT_HARDWARE_CATALOG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(HARDWARE_CATALOG_KEY, JSON.stringify(hardwareCatalog));
    } catch {}
  }, [hardwareCatalog]);

  const [labourCatalog, setLabourCatalog] = useState<LabourCatalogItem[]>(() => {
    try {
      const saved = localStorage.getItem(LABOUR_CATALOG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return DEFAULT_LABOUR_CATALOG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(LABOUR_CATALOG_KEY, JSON.stringify(labourCatalog));
    } catch {}
  }, [labourCatalog]);

  const [libraryItems, setLibraryItems] = useState<LibraryItemRecord[]>(() => {
    try {
      const saved = localStorage.getItem(LIBRARY_ITEMS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_ITEMS_KEY, JSON.stringify(libraryItems));
    } catch {}
  }, [libraryItems]);

  const saveToLibrary = (item: LibraryItemRecord) => {
    setLibraryItems((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
  };

  const deleteLibraryItem = (id: string) => {
    setLibraryItems((prev) => prev.filter((x) => x.id !== id));
  };

  const [customers, setCustomers] = useState<CustomerRecord[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOMERS_CATALOG_KEY);
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {}
    return DEFAULT_CUSTOMERS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOMERS_CATALOG_KEY, JSON.stringify(customers));
    } catch {}
  }, [customers]);

  const addCustomer = (customer: CustomerRecord) => {
    setCustomers((prev) => [customer, ...prev.filter((c) => c.id !== customer.id)]);
    // Immediately check Odoo for existence and create if absent when Odoo Addon is active
    if (odooAddon?.enabled && odooAddon.serverUrl?.trim() && odooAddon.apiKey?.trim() && !customer.odooPartnerId) {
      const queueCustomer = () => {
        enqueueOdooOfflineAction({
          id: `odoo-cust-${customer.id}-${Date.now()}`,
          kind: 'create_customer',
          createdAt: new Date().toISOString(),
          jobLabel: customer.name,
          customerId: customer.id,
          customer: {
            name: customer.name,
            email: customer.email,
            phone: customer.phone,
            cell: customer.cell,
            address: customer.address,
            deliveryAddress1: customer.deliveryAddress1,
            deliveryAddress2: customer.deliveryAddress2,
            areaName: customer.areaName,
            areaCode: customer.areaCode,
            taxRegistrationNo: customer.taxRegistrationNo,
          },
        });
      };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueCustomer();
      } else {
        void ensureOdooCustomer(odooAddon, customer)
          .then((res) => {
            setCustomers((prev) =>
              prev.map((c) => (c.id === customer.id ? { ...c, odooPartnerId: res.partnerId } : c))
            );
          })
          .catch((err) => {
            if (isLikelyOfflineError(err)) queueCustomer();
          });
      }
    }
  };

  const updateCustomer = (customer: CustomerRecord) => {
    setCustomers((prev) => prev.map((c) => (c.id === customer.id ? customer : c)));
  };

  const deleteCustomer = (id: string) => {
    setCustomers((prev) => prev.filter((c) => c.id !== id));
  };

  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => {
    try {
      const saved = localStorage.getItem(RECENT_FILES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const addRecentFile = useCallback((name: string, path?: string) => {
    if (!name) return;
    setRecentFiles((prev) => {
      const normName = name.replace(/\.mc3$/i, '').replace(/[\s_]+/g, ' ').trim().toLowerCase();
      const preservedPath =
        path ||
        prev.find(
          (r) =>
            r.path &&
            r.name.replace(/\.mc3$/i, '').replace(/[\s_]+/g, ' ').trim().toLowerCase() === normName
        )?.path;
      const filtered = prev.filter((r) =>
        preservedPath
          ? r.path !== preservedPath &&
            r.name.replace(/\.mc3$/i, '').replace(/[\s_]+/g, ' ').trim().toLowerCase() !== normName
          : r.name.replace(/\.mc3$/i, '').replace(/[\s_]+/g, ' ').trim().toLowerCase() !== normName
      );
      const updated = [{ name, path: preservedPath, openedAt: Date.now() }, ...filtered].slice(0, 12);
      try {
        localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  // Theme application on document element
  useEffect(() => {
    const theme = settings.theme || 'classic';
    document.documentElement.setAttribute('data-maxcut-theme', theme);
  }, [settings.theme]);

  // Fixed dirty state tracking (never dirty on clean initial mount)
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const hasMountedRef = useRef(false);
  const suppressNextDirtyRef = useRef(false);

  // Durable disk persistence (%LOCALAPPDATA%\MaxCutStudio\UserData\catalog.json)
  // Ensures imported contacts, materials, edging, catalogs, and settings survive version upgrades.
  const userDataHydratedRef = useRef(false);
  const userDataSaveTimerRef = useRef<number | null>(null);
  const userDataPayloadRef = useRef({
    unit,
    materials,
    edgingMaterials,
    customers,
    hardwareCatalog,
    labourCatalog,
    libraryItems,
    recentFiles,
    panelNameHistory: loadPanelNameHistory(),
    settings: projectSettings,
  });
  userDataPayloadRef.current = {
    unit,
    materials,
    edgingMaterials,
    customers,
    hardwareCatalog,
    labourCatalog,
    libraryItems,
    recentFiles,
    panelNameHistory: loadPanelNameHistory(),
    settings: projectSettings,
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const disk = await loadPersistentUserData();
        if (!active) return;
        if (disk) {
          suppressNextDirtyRef.current = true;
          if (disk.unit) setUnit(disk.unit);
          if (disk.materials && disk.materials.length > 0) setMaterials(disk.materials);
          if (disk.edgingMaterials && disk.edgingMaterials.length > 0) setEdgingMaterials(disk.edgingMaterials);
          if (disk.customers) setCustomers(disk.customers);
          if (disk.hardwareCatalog) setHardwareCatalog(disk.hardwareCatalog);
          if (disk.labourCatalog) setLabourCatalog(disk.labourCatalog);
          if (disk.libraryItems) setLibraryItems(disk.libraryItems);
          if (disk.recentFiles) setRecentFiles(disk.recentFiles);
          if (disk.panelNameHistory && disk.panelNameHistory.length > 0) {
            savePanelNameHistory(disk.panelNameHistory, false);
          }
          if (disk.settings) setProjectSettings(withoutOdooAddon(mergeSettings(disk.settings)));
        } else {
          // First run on this version: migrate existing localStorage data to durable disk storage immediately.
          await savePersistentUserData(userDataPayloadRef.current);
        }
      } finally {
        if (active) userDataHydratedRef.current = true;
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!userDataHydratedRef.current) return;
    if (userDataSaveTimerRef.current !== null) {
      window.clearTimeout(userDataSaveTimerRef.current);
    }
    userDataSaveTimerRef.current = window.setTimeout(() => {
      userDataSaveTimerRef.current = null;
      void savePersistentUserData(userDataPayloadRef.current);
    }, 400);
    return () => {
      if (userDataSaveTimerRef.current !== null) {
        window.clearTimeout(userDataSaveTimerRef.current);
        userDataSaveTimerRef.current = null;
      }
    };
  }, [unit, materials, edgingMaterials, customers, hardwareCatalog, labourCatalog, libraryItems, recentFiles, projectSettings]);

  useEffect(() => {
    const flushUserData = () => {
      if (!userDataHydratedRef.current) return;
      if (userDataSaveTimerRef.current !== null) {
        window.clearTimeout(userDataSaveTimerRef.current);
        userDataSaveTimerRef.current = null;
      }
      void savePersistentUserData(userDataPayloadRef.current);
    };
    window.addEventListener('beforeunload', flushUserData);
    const onNameHistoryUpdated = () => {
      userDataPayloadRef.current = {
        ...userDataPayloadRef.current,
        panelNameHistory: loadPanelNameHistory(),
      };
      flushUserData();
    };
    window.addEventListener('maxcut-panel-name-history-updated', onNameHistoryUpdated);
    return () => {
      window.removeEventListener('beforeunload', flushUserData);
      window.removeEventListener('maxcut-panel-name-history-updated', onNameHistoryUpdated);
    };
  }, []);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (suppressNextDirtyRef.current) {
      suppressNextDirtyRef.current = false;
      return;
    }
    setIsDirty(true);
  }, [panels, edgingItems, hardware, labour, groups, jobDetails, materials, edgingMaterials, settings]);

  const markJobSaved = (newJobName?: string, filePath?: string | null) => {
    if (newJobName && newJobName.trim()) {
      const cleaned = newJobName.trim();
      suppressNextDirtyRef.current = true;
      setJobDetailsRaw((prev) => ({
        ...prev,
        jobName: cleaned,
      }));
      setSettings((prev) => ({
        ...prev,
        projectTitle: cleaned,
      }));
      addRecentFile(cleaned.endsWith('.mc3') ? cleaned : `${cleaned}.mc3`, filePath || undefined);
    }
    if (filePath !== undefined) {
      setCurrentFilePath(filePath);
    }
    setIsDirty(false);
  };

  useEffect(() => {
    if (odooProfileLoading) return;
    try {
      const snapshot: ProjectStateSnapshot = {
        unit,
        materials,
        edgingMaterials,
        panels,
        edgingItems,
        hardware,
        labour,
        groups,
        grainMatchGroups,
        jobDetails,
        settings: projectSettings,
        activeTab,
      };
      const serialized = JSON.stringify(snapshot);
      sessionStorage.setItem('maxcut_window_project', serialized);
      sessionStorage.setItem('maxcut_active_tab', activeTab);
      localStorage.setItem(`maxcut_project_data_${windowId}`, serialized);
      localStorage.setItem(`maxcut_active_tab_${windowId}`, activeTab);

      if (!isNewJob || panels.length > 0 || hardware.length > 0 || labour.length > 0 || edgingItems.length > 0) {
        localStorage.setItem(STORAGE_KEY, serialized);
        localStorage.setItem('maxcut_active_tab', activeTab);
      }
    } catch {
      // ignore quota errors
    }
  }, [
    unit,
    materials,
    edgingMaterials,
    panels,
    edgingItems,
    hardware,
    labour,
    groups,
    grainMatchGroups,
    jobDetails,
    projectSettings,
    odooProfileLoading,
    activeTab,
    windowId,
    isNewJob,
  ]);

  // Effective panels expanded with hierarchical Group quantity multipliers & enabled state
  const effectivePanels = useMemo(() => {
    if (groups.length === 0) return panels;
    return panels.map((p) => {
      if (!p.groupId) return p;
      const { multiplier, enabled } = computeGroupMultiplier(p.groupId, groups);
      const grp = groups.find((g) => g.id === p.groupId);
      return {
        ...p,
        enabled: p.enabled && enabled,
        quantity: p.quantity * multiplier,
        groupTag: p.groupTag || (grp?.useForDescendantGroupName !== false ? grp?.name || '' : ''),
      };
    });
  }, [panels, groups]);

  const [optimizationRevision, setOptimizationRevision] = useState(0);
  const [optimizationRequested, setOptimizationRequested] = useState(false);
  const [projectRevision, setProjectRevision] = useState(0);
  // Signature of only the inputs that actually affect cutting/layout optimization.
  // Non-layout changes (Odoo addon config/sync/order linking, project title, customer name,
  // unused Odoo-imported boards, odooProductId metadata, display/font settings, etc.) do NOT
  // invalidate the current optimization or trigger the Re-Optimization Required overlay.
  const packingSignature = useMemo(() => {
    const usedMaterialIds = new Set<string>();
    const usedEdgingIds = new Set<string>();
    for (const p of effectivePanels) {
      if (!p.enabled || p.quantity <= 0) continue;
      usedMaterialIds.add(p.materialId);
      if (p.edging.length1) usedEdgingIds.add(p.edging.length1);
      if (p.edging.length2) usedEdgingIds.add(p.edging.length2);
      if (p.edging.width1) usedEdgingIds.add(p.edging.width1);
      if (p.edging.width2) usedEdgingIds.add(p.edging.width2);
    }

    const groupByLabel = Boolean(projectSettings.layoutGrouping?.labeling);
    const groupByGrooving = Boolean(projectSettings.layoutGrouping?.grooving);
    const groupByHoles = Boolean(projectSettings.layoutGrouping?.holes);
    const relevantPanels = effectivePanels
      .filter((p) => p.enabled && p.quantity > 0)
      .map((p) => ({
        id: p.id,
        ...(groupByLabel ? { name: p.name } : {}),
        ...(groupByGrooving ? { grooving: p.grooving, groovesList: p.groovesList } : {}),
        ...(groupByHoles ? { holes: p.holes, holesList: p.holesList } : {}),
        length: p.length,
        width: p.width,
        quantity: p.quantity,
        materialId: p.materialId,
        grain: p.grain,
        rotationMode: p.rotationMode,
        grainMatchGroup: p.grainMatchGroup,
        grainMatchPosition: p.grainMatchPosition,
        edging: p.edging,
        includeEdgingThicknessOverride: p.includeEdgingThicknessOverride,
        longExpansion: p.longExpansion,
        shortExpansion: p.shortExpansion,
        groupId: p.groupId,
      }));

    const relevantMaterials = materials
      .filter((m) => usedMaterialIds.has(m.id))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((m) => ({
        id: m.id,
        length: m.length,
        width: m.width,
        thickness: m.thickness,
        hasGrain: m.hasGrain,
        kerf: m.kerf,
        trimTop: m.trimTop,
        trimBottom: m.trimBottom,
        trimLeft: m.trimLeft,
        trimRight: m.trimRight,
        subSizes: m.subSizes,
        subSizeMethod: m.subSizeMethod,
      }));

    const relevantEdging = edgingMaterials
      .filter((e) => usedEdgingIds.has(e.id))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((e) => ({
        id: e.id,
        thickness: e.thickness,
      }));

    const relevantSettings = {
      mode: projectSettings.mode,
      multiStageLevels: projectSettings.multiStageLevels,
      optimizationSeed: projectSettings.optimizationSeed,
      subtractEdgingFromCutSize: projectSettings.subtractEdgingFromCutSize,
      minReusableOffcutDimension: projectSettings.minReusableOffcutDimension,
      minReusableOffcutWidth: projectSettings.minReusableOffcutWidth,
      engine: projectSettings.engine,
      wastagePlacement: projectSettings.wastagePlacement,
      preferNormalStripCuts: projectSettings.preferNormalStripCuts,
      layoutGrouping: projectSettings.layoutGrouping,
      lockedSheetIds: projectSettings.lockedSheetIds,
      manualPlacementOverrides: projectSettings.manualPlacementOverrides,
      referenceLayouts: projectSettings.referenceLayouts,
    };

    return JSON.stringify({
      projectRevision,
      optimizationRevision,
      relevantPanels,
      relevantMaterials,
      relevantEdging,
      relevantSettings,
      grainMatchGroups,
    });
  }, [
    projectRevision,
    optimizationRevision,
    effectivePanels,
    materials,
    edgingMaterials,
    projectSettings,
    grainMatchGroups,
  ]);
  const packingInputs = useMemo(() => ({
    args: [effectivePanels, materials, edgingMaterials, projectSettings, grainMatchGroups] as Parameters<typeof runOptimization>,
    projectRevision,
    signature: packingSignature,
  }), [effectivePanels, materials, edgingMaterials, projectSettings, grainMatchGroups,
    projectRevision, packingSignature]);
  const [openedInputs, setOpenedInputs] = useState(packingInputs);
  const openingProject = openedInputs.projectRevision !== projectRevision;
  const [completedPlan, setCompletedPlan] = useState<{ inputs: typeof packingInputs; result: OptimizationResult }>();
  if (openingProject) {
    setOpenedInputs(packingInputs);
    setOptimizationRequested(false);
    if (completedPlan) setCompletedPlan(undefined);
  }
  const hasPanelsToOptimize = useMemo(() =>
    effectivePanels.some(panel => panel.enabled && panel.quantity > 0), [effectivePanels]);
  const emptyResult = useMemo(() => runOptimization([], [], [], projectSettings), [projectSettings]);
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const currentPlan = completedPlan?.inputs.signature === packingSignature ? completedPlan.result : undefined;
  const isOptimizing = !openingProject && optimizationRequested && hasPanelsToOptimize && !currentPlan;
  const isOptimizationStale = !openingProject && !isOptimizing && hasPanelsToOptimize && !currentPlan;

  // Keep a single warm optimization Web Worker across runs so the 4 MB HiGHS WASM
  // solver is compiled once at startup rather than reloaded on every Optimize click.
  const warmWorkerRef = useRef<Worker | null>(null);
  const optJobIdRef = useRef(0);

  const getOrCreateOptimizationWorker = useCallback((): Worker | null => {
    if (warmWorkerRef.current) return warmWorkerRef.current;
    try {
      const w = new Worker(new URL('../core/boardOptimization.worker.ts', import.meta.url), { type: 'module' });
      warmWorkerRef.current = w;
      return w;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const w = getOrCreateOptimizationWorker();
      w?.postMessage({ kind: 'warmup' });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      warmWorkerRef.current?.terminate();
      warmWorkerRef.current = null;
    };
  }, [getOrCreateOptimizationWorker]);

  useLayoutEffect(() => {
    if (!isOptimizing) return;
    setActiveTab('input');
    let cancelled = false;
    let finished = false;
    const jobId = ++optJobIdRef.current;
    const complete = (result: OptimizationResult) => {
      finished = true;
      if (!cancelled) {
        setCompletedPlan({ inputs: packingInputs, result });
        setOptimizationRequested(false);
        setSelectedSheetIndex(0);
        setActiveTab('layout');
      }
    };
    const fallback = async () => {
      if (cancelled) return;
      const [panels, , , settings] = packingInputs.args;
      await prepareBoardOptimization(panels, settings);
      if (!cancelled) complete(runOptimization(...packingInputs.args));
    };
    let fallbackTimer: number | undefined;
    const worker = getOrCreateOptimizationWorker();
    if (worker) {
      worker.onmessage = ({ data }: MessageEvent<{ id: number; result: OptimizationResult | null } | OptimizationResult | null>) => {
        if (cancelled) return;
        const result = data && typeof data === 'object' && 'id' in data
          ? (data.id === jobId ? data.result : undefined)
          : data;
        if (result === undefined) return;
        if (result) complete(result);
        else fallback();
      };
      worker.onerror = () => {
        if (warmWorkerRef.current === worker) {
          worker.terminate();
          warmWorkerRef.current = null;
        }
        fallback();
      };
      worker.postMessage({ kind: 'run', id: jobId, args: packingInputs.args });
    } else {
      fallbackTimer = window.setTimeout(fallback, 0);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      // Only terminate the warm worker if an optimization was aborted mid-flight;
      // otherwise keep it alive with HiGHS WASM already initialized in memory.
      if (!finished && worker && warmWorkerRef.current === worker) {
        worker.terminate();
        warmWorkerRef.current = null;
      }
    };
  }, [isOptimizing, packingInputs, setActiveTab, getOrCreateOptimizationWorker]);

  const optimizationResult = useMemo(() => {
    const base = currentPlan ?? (completedPlan?.inputs.projectRevision === projectRevision ? completedPlan.result : undefined) ?? emptyResult;

    // Live-sync display-only panel & material metadata (name, notes, holes, grooving,
    // material name) onto the existing sheets so editing those fields updates layouts,
    // labels, cutting lists, and summaries immediately without forcing re-optimization.
    let res = base;
    if (base.sheets.length > 0) {
      const panelById = new Map(effectivePanels.map((p) => [p.id, p]));
      const matById = new Map(materials.map((m) => [m.id, m]));
      const syncPart = (part: typeof base.sheets[number]['parts'][number]) => {
        const live = panelById.get(part.panelId);
        if (!live) return part;
        if (
          part.name === live.name &&
          part.notes === live.notes &&
          part.holes === live.holes &&
          part.holesList === live.holesList &&
          part.grooving === live.grooving &&
          part.groovesList === live.groovesList &&
          part.groupTag === live.groupTag
        ) {
          return part;
        }
        return {
          ...part,
          name: live.name,
          notes: live.notes,
          holes: live.holes,
          holesList: live.holesList,
          grooving: live.grooving,
          groovesList: live.groovesList,
          groupTag: live.groupTag,
        };
      };
      let sheetsChanged = false;
      const syncedSheets = base.sheets.map((sheet) => {
        const liveMat = matById.get(sheet.materialId);
        const nextMatName = liveMat?.name ?? sheet.materialName;
        let partsChanged = nextMatName !== sheet.materialName;
        const nextParts = sheet.parts.map((part) => {
          const updated = syncPart(part);
          if (updated !== part) partsChanged = true;
          return updated;
        });
        let nextRepeated = sheet.repeatedParts;
        if (sheet.repeatedParts) {
          let repChanged = false;
          const mappedRep = sheet.repeatedParts.map((rep) => {
            let groupChanged = false;
            const mapped = rep.map((part) => {
              const updated = syncPart(part);
              if (updated !== part) groupChanged = true;
              return updated;
            });
            if (groupChanged) repChanged = true;
            return groupChanged ? mapped : rep;
          });
          if (repChanged) {
            nextRepeated = mappedRep;
            partsChanged = true;
          }
        }
        if (!partsChanged) return sheet;
        sheetsChanged = true;
        return {
          ...sheet,
          materialName: nextMatName,
          parts: nextParts,
          ...(nextRepeated ? { repeatedParts: nextRepeated } : {}),
        };
      });
      if (sheetsChanged) {
        res = { ...base, sheets: syncedSheets };
      }
    }

    const activeEdgingItems = edgingItems.filter((item) => {
      if (item.enabled === false) return false;
      if (item.groupId) {
        const { enabled } = computeGroupMultiplier(item.groupId, groups);
        if (!enabled) return false;
      }
      return true;
    });

    if (activeEdgingItems.length > 0) {
      const mergedTotals = { ...res.edgingTotalsByMaterial };
      for (const item of activeEdgingItems) {
        const mat = edgingMaterials.find((m) => m.id === item.edgingMaterialId);
        if (!mat) continue;
        const { multiplier } = computeGroupMultiplier(item.groupId, groups);
        const lengthFeet = (item.length * item.quantity * multiplier) / 12;
        if (!mergedTotals[mat.id]) {
          mergedTotals[mat.id] = {
            edgingId: mat.id,
            name: mat.name,
            rawFeet: 0,
            withWastageFeet: 0,
            totalCost: 0,
          };
        }
        mergedTotals[mat.id].rawFeet += lengthFeet;
        const wastePct = item.wastageOverridePercent ?? mat.wastagePercent ?? 0;
        const wasteFactor = 1 + wastePct / 100;
        mergedTotals[mat.id].withWastageFeet += lengthFeet * wasteFactor;
        const unitCostFoot =
          item.costOverride !== undefined
            ? item.costOverride * 0.3048
            : mat.costPerFoot || (mat.costPerMeter ? mat.costPerMeter * 0.3048 : 0);
        mergedTotals[mat.id].totalCost += lengthFeet * wasteFactor * unitCostFoot;
      }
      return {
        ...res,
        edgingTotalsByMaterial: mergedTotals,
      };
    }
    return res;
  }, [currentPlan, completedPlan, projectRevision, emptyResult, effectivePanels, materials, edgingMaterials, edgingItems, groups]);

  const reOptimize = useCallback(() => {
    const curCode = (jobDetails.jobCode || '').trim();
    if (!curCode || curCode === 'New Job') {
      if (jobDetails.originalJobCode) {
        const restored = jobDetails.originalJobCode;
        setJobDetailsRaw((prev) => ({ ...prev, jobCode: restored }));
      } else {
        const auto = projectSettings.autoJobCode || {
          enabled: true,
          prefix: '',
          counter: 1,
          suffix: '',
        };
        const generated = `${auto.prefix}${auto.counter}${auto.suffix}`;
        setJobDetailsRaw((prev) => ({
          ...prev,
          jobCode: generated,
          originalJobCode: generated,
        }));
        setProjectSettings((prev) => ({
          ...prev,
          autoJobCode: {
            ...(prev.autoJobCode || auto),
            counter: auto.counter + 1,
          },
        }));
      }
    }

    if (currentPlan) {
      // No changes in input items or layout settings: preserve the existing panel layout without moving panels.
      setActiveTab('layout');
      return;
    }
    setOptimizationRequested(true);
    setOptimizationRevision(revision => revision + 1);
  }, [currentPlan, jobDetails.jobCode, jobDetails.originalJobCode, projectSettings.autoJobCode, setActiveTab]);

  const optimizeWithoutReference = useCallback(() => runOptimization(effectivePanels, materials,
    edgingMaterials, { ...settings, referenceLayouts: undefined }, grainMatchGroups),
  [effectivePanels, materials, edgingMaterials, settings, grainMatchGroups]);

  const loadSampleJob = () => {
    recordUndoCheckpoint();
    const defaultMatId = materials[0]?.id || SAMPLE_SHEET_ID;
    const whiteEdgeId =
      edgingMaterials.find((e) => e.id === 'edge-white-1mm')?.id || edgingMaterials[0]?.id;
    const resolvedSamples: PanelItem[] = SAMPLE_PANELS.map((p) => ({
      ...p,
      materialId: materials.some((m) => m.id === p.materialId) ? p.materialId : defaultMatId,
      edging: {
        length1: p.edging.length1 ? whiteEdgeId : undefined,
        length2: p.edging.length2 ? whiteEdgeId : undefined,
        width1: p.edging.width1 ? whiteEdgeId : undefined,
        width2: p.edging.width2 ? whiteEdgeId : undefined,
      },
    }));
    setPanelsRaw(resolvedSamples);
    setEdgingItemsRaw([]);
    setHardwareRaw(DEFAULT_HARDWARE);
    setLabourRaw(DEFAULT_LABOUR);
    setGroupsRaw([]);
    setJobDetailsRaw({
      ...DEFAULT_JOB_DETAILS,
      jobName: 'Kitchen F300 & FC90 Run',
      jobCode: 'JOB-F300',
      jobReference: 'Kitchen Base Units',
      customerName: 'Acme Joinery & Cabinets',
    });
    setSettings((prev) => ({
      ...prev,
      projectTitle: 'Kitchen F300 & FC90 Run',
      customerName: 'Acme Joinery & Cabinets',
    }));
    setIsDirty(true);
  };

  const clearNewProject = () => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
    suppressNextDirtyRef.current = true;
    setProjectRevision(revision => revision + 1);
    setSettings(prev => ({
      ...prev,
      referenceLayouts: undefined,
      lockedSheetIds: undefined,
      manualPlacementOverrides: undefined,
    }));

    let nextJobCode = 'New Job';
    if (settings.autoJobCode?.enabled) {
      const { prefix, counter, suffix } = settings.autoJobCode;
      nextJobCode = `${prefix}${counter}${suffix}`;
      setSettings((prev) => ({
        ...prev,
        projectTitle: nextJobCode,
        customerName: '',
        autoJobCode: prev.autoJobCode
          ? { ...prev.autoJobCode, counter: prev.autoJobCode.counter + 1 }
          : undefined,
      }));
    } else {
      setSettings((prev) => ({
        ...prev,
        projectTitle: 'New Job',
        customerName: '',
      }));
    }

    setPanelsRaw([]);
    setEdgingItemsRaw([]);
    setHardwareRaw([]);
    setLabourRaw([]);
    setGroupsRaw([]);
    setGrainMatchGroups([]);
    setSelectedItem(null);
    setSelectedIds([]);
    setCurrentFilePath(null);
    setJobDetailsRaw({
      ...DEFAULT_JOB_DETAILS,
      jobName: nextJobCode,
      jobCode: nextJobCode,
      originalJobCode: nextJobCode !== 'New Job' ? nextJobCode : undefined,
    });
    setActiveTab('input');
    setIsDirty(false);
  };

  const exportProjectJson = () => {
    const snapshot: ProjectStateSnapshot = {
      unit,
      materials,
      edgingMaterials,
      panels,
      edgingItems,
      hardware,
      labour,
      groups,
      grainMatchGroups,
      jobDetails,
      settings: projectSettings,
      activeTab,
    };
    return JSON.stringify(snapshot, null, 2);
  };

  const exportProjectMc3Xml = () => {
    return exportProjectToMc3Xml({
      unit,
      materials,
      edgingMaterials,
      panels,
      edgingItems,
      hardware,
      labour,
      groups,
      grainMatchGroups,
      jobDetails,
      settings: projectSettings,
    });
  };

  const [pendingImport, setPendingImport] = useState<{data: ImportedProjectData; missing: ImportedMaterialReference[]; finish: (data: ImportedProjectData | null) => void} | null>(null);
  const matchImportedMaterials = (data: ImportedProjectData): Promise<ImportedProjectData | null> => {
    const resolved = resolveImportMaterials(data, materials, edgingMaterials);
    if (!resolved.missing.length) return Promise.resolve(resolved.data);
    return new Promise(finish => setPendingImport({data, missing:resolved.missing, finish}));
  };
  const importInputItems = async (source: ImportedProjectData) => {
    const data = await matchImportedMaterials(source);
    if (!data) return false;
    setMaterials(prev => mergeMaterialLibrary(prev, data.materials));
    setEdgingMaterials(prev => mergeMaterialLibrary(prev, data.edgingMaterials));
    setPanels(prev => [...prev, ...(data.panels || [])]);
    return true;
  };

  const importProjectJson = async (fileContent: string, fileName?: string, filePath?: string) => {
    const res = parseMc3File(fileContent);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Invalid MaxCut project file (.mc3).' };
    }

    const data = await matchImportedMaterials(res.data);
    if (!data) return {ok:false, canceled:true};
    setProjectRevision(revision => revision + 1);
    setActiveTab('input');
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
    suppressNextDirtyRef.current = true;

    if (data.unit) setUnit(data.unit);
    if (Array.isArray(data.materials) && data.materials.length > 0) {
      setMaterials(prev => mergeMaterialLibrary(prev, data.materials));
    }
    if (Array.isArray(data.edgingMaterials) && data.edgingMaterials.length > 0) {
      setEdgingMaterials(prev => mergeMaterialLibrary(prev, data.edgingMaterials));
    }
    setPanelsRaw(Array.isArray(data.panels) ? data.panels : []);
    setEdgingItemsRaw(Array.isArray(data.edgingItems) ? data.edgingItems : []);
    setHardwareRaw(Array.isArray(data.hardware) ? data.hardware : []);
    setLabourRaw(Array.isArray(data.labour) ? data.labour : []);
    setGroupsRaw(Array.isArray(data.groups) ? data.groups : []);
    setGrainMatchGroups(Array.isArray(data.grainMatchGroups) ? data.grainMatchGroups : []);
    if (data.jobDetails) {
      setJobDetailsRaw({ ...DEFAULT_JOB_DETAILS, ...data.jobDetails });
    }
    setSettings((prev) => mergeSettings({
      ...prev,
      ...data.settings,
      referenceLayouts: undefined,
      lockedSheetIds: [],
      manualPlacementOverrides: {},
    }));
    if (filePath) setCurrentFilePath(filePath);
    if (fileName) addRecentFile(fileName, filePath);

    setSelectedItem(null);
    setSelectedIds([]);
    setTimeout(() => setIsDirty(false), 15);
    return { ok: true };
  };

  const combineProjectData = async (fileContent: string) => {
    const res = parseMc3File(fileContent);
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error || 'Invalid MaxCut project file (.mc3).' };
    }
    const data = await matchImportedMaterials(res.data);
    if (!data) return {ok:false, canceled:true};
    recordUndoCheckpoint();
    const ts = Date.now();

    // Merge missing materials by lowercase name
    const matMap = new Map<string, string>();
    const nextMaterials = [...materials];
    for (const m of data.materials || []) {
      const existing = nextMaterials.find((x) => x.name.toLowerCase().trim() === m.name.toLowerCase().trim());
      if (existing) {
        matMap.set(m.id, existing.id);
      } else {
        const newId = `${m.id}-cmb-${ts}`;
        nextMaterials.push({ ...m, id: newId });
        matMap.set(m.id, newId);
      }
    }
    setMaterials(nextMaterials);

    const edgeMap = new Map<string, string>();
    const nextEdging = [...edgingMaterials];
    for (const e of data.edgingMaterials || []) {
      const existing = nextEdging.find((x) => x.name.toLowerCase().trim() === e.name.toLowerCase().trim());
      if (existing) {
        edgeMap.set(e.id, existing.id);
      } else {
        const newId = `${e.id}-cmb-${ts}`;
        nextEdging.push({ ...e, id: newId });
        edgeMap.set(e.id, newId);
      }
    }
    setEdgingMaterials(nextEdging);

    const grpMap = new Map<string, string>();
    const incomingGroups: GroupItem[] = (data.groups || []).map((g, idx) => {
      const newId = `grp-cmb-${ts}-${idx}`;
      grpMap.set(g.id, newId);
      return { ...g, id: newId };
    });
    incomingGroups.forEach((g) => {
      if (g.parentGroupId && grpMap.has(g.parentGroupId)) {
        g.parentGroupId = grpMap.get(g.parentGroupId);
      }
    });

    const incomingPanels: PanelItem[] = (data.panels || []).map((p, idx) => ({
      ...p,
      id: `panel-cmb-${ts}-${idx}`,
      materialId: matMap.get(p.materialId) || p.materialId,
      groupId: p.groupId ? grpMap.get(p.groupId) : undefined,
      edging: {
        length1: p.edging.length1 ? edgeMap.get(p.edging.length1) || p.edging.length1 : undefined,
        length2: p.edging.length2 ? edgeMap.get(p.edging.length2) || p.edging.length2 : undefined,
        width1: p.edging.width1 ? edgeMap.get(p.edging.width1) || p.edging.width1 : undefined,
        width2: p.edging.width2 ? edgeMap.get(p.edging.width2) || p.edging.width2 : undefined,
      },
    }));

    const incomingEdging: EdgingInputItem[] = (data.edgingItems || []).map((e, idx) => ({
      ...e,
      id: `edgeitem-cmb-${ts}-${idx}`,
      edgingMaterialId: edgeMap.get(e.edgingMaterialId) || e.edgingMaterialId,
      groupId: e.groupId ? grpMap.get(e.groupId) : undefined,
    }));

    const incomingHw: HardwareItem[] = (data.hardware || []).map((h, idx) => ({
      ...h,
      id: `hw-cmb-${ts}-${idx}`,
      groupId: h.groupId ? grpMap.get(h.groupId) : undefined,
    }));

    const incomingLab: LabourItem[] = (data.labour || []).map((l, idx) => ({
      ...l,
      id: `lab-cmb-${ts}-${idx}`,
      groupId: l.groupId ? grpMap.get(l.groupId) : undefined,
    }));

    if (incomingGroups.length > 0) setGroupsRaw((prev) => [...prev, ...incomingGroups]);
    if (incomingPanels.length > 0) setPanelsRaw((prev) => [...prev, ...incomingPanels]);
    if (incomingEdging.length > 0) setEdgingItemsRaw((prev) => [...prev, ...incomingEdging]);
    if (incomingHw.length > 0) setHardwareRaw((prev) => [...prev, ...incomingHw]);
    if (incomingLab.length > 0) setLabourRaw((prev) => [...prev, ...incomingLab]);

    return {
      ok: true,
      addedCount: incomingPanels.length + incomingEdging.length + incomingHw.length + incomingLab.length,
    };
  };

  return (
    <ProjectContext.Provider
      value={{
        activeTab,
        setActiveTab,
        isDirty,
        setIsDirty,
        markJobSaved,
        currentFilePath,
        setCurrentFilePath,
        recentFiles,
        addRecentFile,
        unit,
        setUnit,
        materials,
        setMaterials,
        edgingMaterials,
        setEdgingMaterials,
        hardwareCatalog,
        setHardwareCatalog,
        labourCatalog,
        setLabourCatalog,
        panels,
        setPanels,
        edgingItems,
        setEdgingItems,
        hardware,
        setHardware,
        labour,
        setLabour,
        groups,
        setGroups,
        grainMatchGroups,
        setGrainMatchGroups,
        jobDetails,
        setJobDetails,
        settings,
        setSettings,
        odooProfileLoading,
        odooProfileError,
        saveOdooAddon,
        libraryTemplates: DEFAULT_LIBRARY_TEMPLATES,
        libraryItems,
        setLibraryItems,
        saveToLibrary,
        deleteLibraryItem,
        optimizationResult,
        selectedSheetIndex,
        setSelectedSheetIndex,
        isOptimizationStale,
        isOptimizing,
        reOptimize,
        optimizeWithoutReference,
        effectivePanels,
        customers,
        setCustomers,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        selectedItem,
        setSelectedItem,
        selectedIds,
        setSelectedIds,
        canUndo,
        canRedo,
        undo,
        redo,
        loadSampleJob,
        clearNewProject,
        combineProjectData,
        exportProjectJson,
        exportProjectMc3Xml,
        importProjectJson,
        importInputItems,
      }}
    >
      {children}
      {pendingImport && <MissingMaterialsDialog references={pendingImport.missing} onCancel={() => {pendingImport.finish(null); setPendingImport(null);}} onUpdate={replacements => {
        const resolved = resolveImportMaterials(pendingImport.data, materials, edgingMaterials, replacements);
        if (resolved.missing.length) return;
        pendingImport.finish(resolved.data);
        setPendingImport(null);
      }} />}
    </ProjectContext.Provider>
  );
};

export function useProjectStore(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error('useProjectStore must be used within a ProjectProvider');
  }
  return ctx;
}
