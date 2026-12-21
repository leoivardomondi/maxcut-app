export type UnitSystem = 'mm' | 'cm' | 'm' | 'in_frac' | 'in_dec';
export type GrainDirection = 'none' | 'length' | 'width';
export type PanelRotationMode =
  | 'allow_when_no_grain'
  | 'always_allow'
  | 'never_rotate'
  | 'force_rotated';
export type OptimizationMode = 'normal' | 'length_first' | 'width_first';
export type CostingMethod = 'full_sheets' | 'exact_area';

export type OptimizationEngine = 'legacy' | 'new_beta' | 'packing_solver';
export type PanelLabellingType = 'letters' | 'numbers' | 'name' | 'name_group';
export type PanelIdDisplay = 'none' | 'before' | 'after';
export type WastagePlacement = 'maximize' | 'group_bottom';
export interface LayoutGroupingOptions {
  size: boolean;
  grooving: boolean;
  holes: boolean;
  edging: boolean;
  labeling: boolean;
}

export interface FontSettings {
  screenPanelFontSize: number;
  screenPanelDimFontSize: number;
  screenSheetDimFontSize: number;
  screenFontColor: string;
  printPanelFontSize: number;
  printPanelDimFontSize: number;
  printSheetDimFontSize: number;
  printFontColor: string;
}

export interface TextSettings {
  screenHideDimensionsThatDoNotFit: boolean;
  screenRotateLabelToLongestSide: boolean;
  printHideDimensionsThatDoNotFit: boolean;
  printRotateLabelToLongestSide: boolean;
  displayLengthBeforeWidth: boolean;
}

export interface LineFillSettings {
  screenSheetLineThickness: number;
  screenSheetLineColor: string;
  screenSheetFillColor: string;
  screenEdgingLineThickness: number;
  screenEdgingLineColor: string;
  screenPanelLineThickness: number;
  screenPanelLineColor: string;
  screenPanelFillColor: string;
  screenDisplayCutLines: boolean;
  screenCutLineColor: string;
  screenDisplayGrooveLines: boolean;
  screenGrooveLineColor: string;
  screenDisplayHoles: boolean;
  screenHoleLineColor: string;

  printSheetLineThickness: number;
  printSheetLineColor: string;
  printSheetFillColor: string;
  printEdgingLineThickness: number;
  printEdgingLineColor: string;
  printPanelLineThickness: number;
  printPanelLineColor: string;
  printPanelFillColor: string;
  printDisplayCutLines: boolean;
  printCutLineColor: string;
  printDisplayGrooveLines: boolean;
  printGrooveLineColor: string;
  printDisplayHoles: boolean;
  printHoleLineColor: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  cell: string;
  faxNo?: string;
  address: string;
  contactPerson?: string;
  taxRegistrationNo?: string;
  deliveryAddress1?: string;
  deliveryAddress2?: string;
  areaName?: string;
  areaCode?: string;
  province?: string;
  country?: string;
  gpsCoords?: string;
  odooPartnerId?: number;
}

export interface SheetSubSize {
  id: string;
  length: number; // canonical inches
  width: number;  // canonical inches
  quantity: number | null; // null = unlimited
  costPerSheet?: number;
  pricePerSheet?: number;
  label?: string;
}

export interface SheetMaterial {
  id: string;
  name: string;
  code?: string; // Short Name
  importCode?: string;
  materialTag?: string;
  supplier?: string;
  supplierUrl?: string;
  manufacturer?: string;
  length: number; // stored in canonical inches
  width: number;  // stored in canonical inches
  thickness: number; // stored in canonical inches
  hasGrain: boolean;
  kerf: number; // blade thickness in canonical inches
  overrideKerf?: boolean;
  trimTop: number;
  trimBottom: number;
  trimLeft: number;
  trimRight: number;
  overrideTrim?: boolean;
  costPerSheet: number;
  pricePerSheet?: number;
  costPerSqm?: number;
  pricePerSqm?: number;
  sellMethod?: 'full_sheet' | 'area';
  wastagePercent?: number;
  applyCuttingCharge?: boolean;
  cuttingChargeMode?: 'per_sheet' | 'per_cut' | 'per_meter';
  cuttingCost?: number;
  cuttingPrice?: number;
  chargePerMeter?: boolean;
  cuttingCostPerMeter?: number;
  cuttingPricePerMeter?: number;
  chargePerSheet?: boolean;
  cuttingCostPerSheet?: number;
  cuttingPricePerSheet?: number;
  chargePerCut?: boolean;
  cuttingCostPerCut?: number;
  cuttingPricePerCut?: number;
  excludeTrimFromCuttingPrice?: boolean;
  subSizes?: SheetSubSize[];
  productUrl?: string;
  subSizeMethod?: 'last_sheet_only' | 'minimize_wastage';
  taxApply1?: boolean;
  taxApply2?: boolean;
  previewImageDataUrl?: string | null;
  reportTags?: string[];
  odooProductId?: number;
  odooServiceProductId?: number;
  /** True when imported from Odoo and user has not yet confirmed whether the board has grain. */
  needsGrainConfirmation?: boolean;
  color: string;
}

export interface EdgingMaterial {
  id: string;
  name: string;
  code?: string; // Short Name
  importCode?: string;
  materialTag?: string;
  supplier?: string;
  thickness: number; // optimize thickness in canonical inches
  displayThickness?: number; // canonical inches
  width?: number; // edging roll width in canonical inches (e.g. 22mm, 36mm)
  rollLength?: number; // canonical inches (e.g. 15000mm / 50m / 150m)
  costPerFoot: number;
  pricePerFoot?: number;
  costPerMeter?: number;
  pricePerMeter?: number;
  costPerRoll?: number;
  pricePerRoll?: number;
  sellMethod?: 'roll' | 'linear';
  wastagePercent: number;
  productUrl?: string;
  wastagePerEdging?: number;
  applyCharge?: boolean;
  odooProductId?: number;
  odooServiceProductId?: number;
  machiningCostPerMeter?: number;
  machiningPricePerMeter?: number;
  supplierUrl?: string;
  reportTags?: string[];
  taxApply1?: boolean;
  taxApply2?: boolean;
  previewImageDataUrl?: string | null;
  color: string;
}

export interface HardwareCatalogItem {
  id: string;
  name: string;
  code?: string;
  importCode?: string;
  materialTag?: string;
  supplier?: string;
  supplierUrl?: string;
  previewImageDataUrl?: string | null;
  unitDescription: string; // e.g., 'each', 'pair', 'box'
  costPerUnit: number;
  pricePerUnit: number;
  machiningCostPerUnit?: number;
  machiningPricePerUnit?: number;
  taxApply1?: boolean;
  taxApply2?: boolean;
  productUrl?: string;
  notes?: string;
}

export interface HardwareItem {
  id: string;
  catalogId?: string;
  name: string;
  code?: string;
  unitDescription?: string;
  unitCost: number;
  sellPrice?: number;
  machiningCost?: number;
  machiningPrice?: number;
  quantity: number;
  groupId?: string;
  enabled?: boolean;
  taxApply1?: boolean;
  taxApply2?: boolean;
  notes?: string;
}

export type LabourCalcMode =
  | 'per_hour'
  | 'per_unit'
  | 'per_sheet'
  | 'per_panel'
  | 'per_cut'
  | 'per_meter_edging'
  | 'fixed';

export interface LabourCatalogItem {
  id: string;
  name: string;
  code?: string;
  importCode?: string;
  supplierUrl?: string;
  previewImageDataUrl?: string | null;
  unitDescription: string; // e.g., 'hours', 'sheets', 'fixed'
  calcMode: LabourCalcMode;
  costPerUnit: number;
  pricePerUnit: number;
  taxApply1?: boolean;
  taxApply2?: boolean;
  productUrl?: string;
  notes?: string;
}

export interface LabourItem {
  id: string;
  catalogId?: string;
  name: string;
  unitDescription?: string;
  calcMode?: LabourCalcMode;
  ratePerUnit: number; // cost per unit
  sellRate?: number;   // sell price per unit
  quantity: number;
  groupId?: string;
  enabled?: boolean;
  taxApply1?: boolean;
  taxApply2?: boolean;
  notes?: string;
}

export interface EdgingInputItem {
  id: string;
  name: string;
  length: number; // canonical inches
  quantity: number;
  edgingMaterialId: string;
  machiningCharge?: string;
  wastageOverridePercent?: number;
  costOverride?: number;
  groupId?: string;
  enabled?: boolean;
  materialTag?: string;
  notes?: string;
}

export interface GroupItem {
  id: string;
  name: string;
  parentGroupId?: string;
  quantity: number;
  notes?: string;
  useForDescendantGroupName?: boolean;
  enabled: boolean;
  collapsed?: boolean;
}

export interface PanelEdging {
  length1?: string; // EdgingMaterial ID (Top / Length 1)
  length2?: string; // EdgingMaterial ID (Bottom / Length 2)
  width1?: string;  // EdgingMaterial ID (Left / Width 1)
  width2?: string;  // EdgingMaterial ID (Right / Width 2)
}

export interface PanelHoleSpec {
  enabled: boolean;
  edge: 'length1' | 'length2' | 'width1' | 'width2';
  offsetFromEdge: number; // canonical inches (e.g. 22mm = 0.866")
  distanceFromEnds: number; // canonical inches (e.g. 100mm = 3.937")
  diameter: number; // canonical inches (e.g. 35mm = 1.378")
  depth: number; // canonical inches (e.g. 12mm = 0.472")
}

export interface PanelHoleItem {
  id: string;
  edge: 'length1' | 'length2' | 'width1' | 'width2';
  xPos: number; // distance from reference end in canonical inches
  yPos: number; // offset from reference edge in canonical inches
  diameter: number; // canonical inches
  depth: number; // canonical inches
  label?: string;
}

export interface PanelGrooveSpec {
  enabled: boolean;
  direction: 'length' | 'width';
  offsetFromEdge: number; // canonical inches
  width: number; // canonical inches
  depth: number; // canonical inches
}

export interface PanelGrooveItem {
  id: string;
  edge: 'length1' | 'length2' | 'width1' | 'width2';
  edgeOffset: number; // canonical inches
  width: number; // canonical inches
  depth: number; // canonical inches
  startOffset: number; // canonical inches
  endOffset: number; // canonical inches
  autoLength: boolean;
  label?: string;
}

export interface PanelItem {
  id: string;
  name: string;
  groupTag: string;
  groupId?: string;
  materialId: string;
  length: number; // canonical inches
  width: number;  // canonical inches
  quantity: number;
  grain: GrainDirection;
  rotationMode?: PanelRotationMode;
  grainMatchGroup?: string; // Grain match group identifier (e.g. 'Group 1')
  grainMatchPosition?: string; // e.g. '1A', '1B', '2A'
  edging: PanelEdging;
  includeEdgingThicknessOverride?: 'default' | 'include' | 'exclude';
  longExpansion?: number; // canonical inches (MaxCut Long Expansion)
  shortExpansion?: number; // canonical inches (MaxCut Short Expansion)
  holes?: PanelHoleSpec;
  holesList?: PanelHoleItem[];
  grooving?: PanelGrooveSpec;
  groovesList?: PanelGrooveItem[];
  enabled: boolean;
  notes?: string;
  note2?: string;
  note3?: string;
  note4?: string;
  reportTags?: string;
  materialTag?: string;
  edgingLength1Tag?: string;
  edgingLength2Tag?: string;
  edgingWidth1Tag?: string;
  edgingWidth2Tag?: string;
  importCode?: string;
}

export interface GrainMatchGroupDef {
  name: string;
  stripOrientation: 'along_length' | 'along_width';
}

export type SelectedInputItem = {
  kind: 'panel' | 'edging' | 'hardware' | 'labour' | 'group';
  id: string;
};

export type CabinetCategory = 'all' | 'base' | 'wall' | 'tall' | 'wardrobe' | 'custom';

export interface CabinetPartFormula {
  name: string;
  role?: 'gable' | 'deck' | 'top_rail' | 'shelf' | 'back' | 'door' | 'drawer_front' | 'drawer_side' | 'drawer_back' | 'drawer_bottom' | 'plinth';
  lengthFormula: 'height' | 'width' | 'depth' | 'inner_width' | 'inner_height' | 'door_height' | 'door_width' | 'drawer_width' | 'custom';
  widthFormula: 'height' | 'width' | 'depth' | 'inner_width' | 'shelf_depth' | 'door_width' | 'drawer_depth' | 'rail_width' | 'custom';
  quantity: number;
  customLength?: number;
  customWidth?: number;
  isFront?: boolean;
  isBack?: boolean;
  edgeAllRound?: boolean;
  edgeFrontOnly?: boolean;
  edgeLongSides?: boolean;
}

export interface LibraryCabinetTemplate {
  id: string;
  code: string;
  name: string;
  category?: CabinetCategory;
  description?: string;
  defaultHeight: number; // canonical inches
  defaultWidth: number;
  defaultDepth: number;
  defaultShelves?: number;
  defaultDoors?: number; // 0, 1, 2
  defaultDrawers?: number; // 0, 2, 3, 4
  carcassThickness?: number; // canonical inches, default 16mm (16/25.4)
  hasBack?: boolean;
  parts: CabinetPartFormula[];
}

export interface LibraryItemRecord {
  id: string;
  kind: 'panel' | 'edging' | 'hardware' | 'labour' | 'group';
  name: string;
  category?: string;
  panelData?: Omit<PanelItem, 'id'>;
  edgingData?: Omit<EdgingInputItem, 'id'>;
  hardwareData?: Omit<HardwareItem, 'id'>;
  labourData?: Omit<LabourItem, 'id'>;
  groupData?: {
    name: string;
    notes?: string;
    panels: Omit<PanelItem, 'id'>[];
    edgingItems: Omit<EdgingInputItem, 'id'>[];
    hardware: Omit<HardwareItem, 'id'>[];
    labour: Omit<LabourItem, 'id'>[];
  };
}

export interface JobDetails {
  jobName: string; // Job Code / Project name
  jobCode: string;
  originalJobCode?: string;
  jobReference: string;
  quoteNumber: string;
  invoiceNumber: string;
  dateRequired: string;
  customerName: string;
  contactPerson: string;
  taxRegistrationNo: string;
  cell: string;
  phone: string;
  faxNo: string;
  email: string;
  address: string;
  deliveryAddress1: string;
  deliveryAddress2: string;
  province: string;
  country: string;
  areaName: string;
  gpsCoords: string;
  areaCode: string;
  deliveryCharge: number;
  notes: string;
  status: 'Draft' | 'Quoted' | 'In Production' | 'Completed';
  createdAt?: string;
  odooLink?: OdooJobLink;
}

export interface OdooJobLink {
  orderId: number;
  orderName: string; // e.g. 'S00142'
  orderState?: string; // e.g. 'draft' | 'sent' | 'sale'
  partnerId?: number;
  partnerName?: string;
  lastSyncedAt?: string;
  syncedLineIds?: number[];
  templateName?: string;
  /** Last MaxCut Job Summary chatter mail.message ID on this order (edited in place on resend). */
  lastSummaryMessageId?: number;
  /** Attachment IDs from the last MaxCut Job Summary upload (replaced on resend). */
  lastSummaryAttachmentIds?: number[];
}

export interface OdooAddonSettings {
  enabled: boolean;
  serverUrl: string; // e.g. 'https://mycompany.odoo.com'
  database: string;
  username: string;
  apiKey: string;
  apiMode: 'json2' | 'jsonrpc';
  autoSaveJobWithOdooName: boolean;
  autoSaveFolder?: string;
  groovingCostPerMeter: number;
  groovingPricePerMeter: number;
  groovingServiceName: string; // default 'Grooving 6mm'
  includeOptimisedPanelsLine: boolean;
  lastProductsSyncAt?: string;
  defaultQuotationTemplateId?: number;
  /** SHA-256 hash of admin password protecting Odoo API settings & enable/disable toggle. */
  adminPasswordHash?: string;
}

export interface PanelDefaultsSettings {
  optimizerPanelRotation:
    | 'Allow Rotation When Sheet Has No Grain'
    | 'Never Rotate'
    | 'Always Rotate'
    | 'Always Allow Rotation'
    | 'Force (Always Rotated)';
  panelEdgingThickness: 'Exclude Edging Thickness' | 'Include Edging Thickness';
  smallestAllowedLength: number; // canonical inches (default 0)
  smallestAllowedWidth: number; // canonical inches (default 0)
  longExpansion: number; // canonical inches (default 0)
  shortExpansion: number; // canonical inches (default 0)
  expansionBehavior: 'Default for Start of Job' | 'Always Prompt' | 'Apply to All Panels';
}

export interface CurrencySettings {
  useRegionalSettings: boolean;
  currencySymbol: string;
  symbolPosition: 'Before' | 'After';
}

export interface TaxSettings {
  applyTax1: boolean;
  tax1Name: string;
  tax1Percent: number;
  applyTax2: boolean;
  tax2Name: string;
  tax2Percent: number;
  applyTax2ToTax1: boolean;
  taxInclusive: boolean;
}

export interface CompanyProfile {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  fax?: string;
  website?: string;
  address: string;
  address2?: string;
  area?: string;
  province?: string;
  country?: string;
  regNumber: string;
  vatNumber: string;
  logoDataUrl: string | null;
  logoPlacement: 'left' | 'center' | 'center_scale';
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  branchName: string;
  branchCode: string;
  swiftCode: string;
  quoteTerms: string;
  invoiceTerms: string;
  quoteTermsEnabled?: boolean;
  invoiceTermsEnabled?: boolean;
  userTitle?: string;
  userEmail?: string;
  businessSize?: string;
  businessTypes?: string[];
  experimentalFeatures?: boolean;
}

export interface SummaryDisplaySettings {
  showProfit: boolean;
  showPricingGraph: boolean;
  showSheetUtilizationGraph: boolean;
  customerDiscountPercent: number;
  partialSheetThresholdPercent: number;
}

export interface AutoJobCodeSettings {
  enabled: boolean;
  prefix: string;
  counter: number;
  suffix: string;
}

export interface DefaultGrooveSettings {
  widthMm: number;
  depthMm: number;
  offsetMm: number;
}

export interface DefaultHoleSettings {
  diameterMm: number;
  depthMm: number;
  edgeOffsetMm: number;
  endDistanceMm: number;
}

export interface DxfExportSettings {
  layerNamePrefix: string;
  useLegacyDxfLayers: boolean;
  sheetLayer: string;
  panelLayer: string;
  cutLineLayer: string;
  holeLayer: string;
  grooveLayer: string;
  labelLayer: string;
  offcutLayer: string;
  preset: 'generic' | 'biesse';
}

export interface ManualPartPlacementOverride {
  sheetId: string;
  instanceId: string;
  x: number;
  y: number;
  rotated: boolean;
}

export interface OptimizationSettings {
  mode: OptimizationMode;
  multiStageLevels?: number;
  optimizationSeed?: number;
  previousSeeds?: number[];
  subtractEdgingFromCutSize: boolean;
  costingMethod: CostingMethod;
  costPerCut: number;
  edgingChargePerFoot: number;
  markupPercent: number;
  taxPercent: number;
  taxSettings?: TaxSettings;
  currencySymbol: string;
  currencySettings?: CurrencySettings;
  companyProfile?: CompanyProfile;
  summaryDisplay?: SummaryDisplaySettings;
  autoJobCode?: AutoJobCodeSettings;
  defaultGroove?: DefaultGrooveSettings;
  defaultHole?: DefaultHoleSettings;
  dxfSettings?: DxfExportSettings;
  theme?: 'classic' | 'dark';
  language?: string;
  unrecognizedItemAction?: 'prompt' | 'auto_create' | 'skip';
  imperialFractionPrecision?: 8 | 16 | 32 | 64;
  minReusableOffcutDimension: number; // canonical inches
  minReusableOffcutWidth?: number; // canonical inches
  projectTitle: string;
  customerName: string;
  defaultMaterialId?: string;
  defaultEdgingId?: string;
  engine?: OptimizationEngine;
  diagramLabelling?: PanelLabellingType;
  reportLabelling?: PanelLabellingType;
  panelIdDisplay?: PanelIdDisplay;
  wastagePlacement?: WastagePlacement;
  /** Prefer strip order even when it shortens the largest reusable offcut in Normal / Maximize. */
  preferNormalStripCuts?: boolean;
  layoutGrouping?: LayoutGroupingOptions;
  fontSettings?: FontSettings;
  textSettings?: TextSettings;
  lineFillSettings?: LineFillSettings;
  panelDefaults?: PanelDefaultsSettings;
  lockedSheetIds?: string[];
  manualPlacementOverrides?: Record<string, { x: number; y: number; rotated: boolean; sheetIndex?: number }>;
  referenceLayouts?: ReferenceLayout[];
  odooAddon?: OdooAddonSettings;
}

export interface ReferenceLayout {
  materialId: string;
  repeatCount: number;
  parts: { x: number; y: number; rotated: boolean; panelIds: string[]; symbol?: number }[];
  cuts: { axis: 'x' | 'y'; at: number }[];
}

export interface ComputedPanelDimensions {
  finishedLength: number;
  finishedWidth: number;
  cutLength: number;
  cutWidth: number;
  deductLength: number;
  deductWidth: number;
}

export interface PlacedPart {
  instanceId: string;
  panelId: string;
  partIndex: number;
  panelUniqueNumber?: number;
  name: string;
  groupTag: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotated: boolean;
  finishedLength: number;
  finishedWidth: number;
  cutLength: number;
  cutWidth: number;
  grain: GrainDirection;
  grainMatchGroup?: string; // Grain match group identifier (e.g. 'Group 1')
  grainMatchPosition?: string;
  edging: PanelEdging;
  longExpansion?: number;
  shortExpansion?: number;
  holes?: PanelHoleSpec;
  holesList?: PanelHoleItem[];
  grooving?: PanelGrooveSpec;
  groovesList?: PanelGrooveItem[];
  notes?: string;
}

export interface CutLine {
  step: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  orientation: 'vertical' | 'horizontal';
  kerf: number;
  stage: number;
  label: string;
}

export interface OffcutRect {
  x: number;
  y: number;
  width: number;
  height: number;
  isReusable: boolean;
}

export interface OptimizedSheet {
  id: string;
  materialId: string;
  materialName: string;
  subSizeLabel?: string;
  sheetLength: number;
  sheetWidth: number;
  kerf: number;
  trimTop: number;
  trimBottom: number;
  trimLeft: number;
  trimRight: number;
  parts: PlacedPart[];
  /** Parts for occurrences after the first, in physical sheet order. */
  repeatedParts?: PlacedPart[][];
  cuts: CutLine[];
  offcuts: OffcutRect[];
  usedAreaSqIn: number;
  totalSheetAreaSqIn: number;
  yieldPercent: number;
  wastePercent: number;
  repeatCount: number;
  signature: string;
  locked?: boolean;
}

export interface OptimizationResult {
  usesReferenceLayouts?: boolean;
  sheets: OptimizedSheet[];
  unplacedParts: { panelId: string; name: string; reason: string; count: number }[];
  totalPhysicalSheets: number;
  totalPartsPlaced: number;
  totalCuts: number;
  overallYieldPercent: number;
  seedUsed?: number;
  engineUsed?: OptimizationEngine;
  edgingTotalsByMaterial: Record<
    string,
    {
      edgingId: string;
      name: string;
      rawFeet: number;
      withWastageFeet: number;
      totalCost: number;
    }
  >;
}

export interface RecentFileEntry {
  name: string;
  path?: string;
  openedAt: number;
}
