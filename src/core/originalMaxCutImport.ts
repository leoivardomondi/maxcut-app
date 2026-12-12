import { resolveImportMaterials } from './importMaterialMatching';
import { parseMc3File } from './maxcutProjectFile';
import type {
  CustomerRecord, EdgingMaterial, HardwareCatalogItem, HardwareItem, LabourCatalogItem,
  LibraryItemRecord, OptimizationSettings, SheetMaterial, UnitSystem,
} from './types';

const mmToIn = (value: number) => value / 25.4;
const value = (node: Element | undefined, key: string) =>
  [...(node?.children ?? [])].find(child => child.localName === key)?.textContent?.trim() ?? '';
const number = (node: Element | undefined, key: string) => {
  const raw = value(node, key);
  const parsed = Number(raw);
  return raw && Number.isFinite(parsed) ? parsed : undefined;
};
const bool = (node: Element | undefined, key: string) => {
  const raw = value(node, key).toLowerCase();
  return raw === 'true' || raw === '1' ? true : raw === 'false' || raw === '0' ? false : undefined;
};
const documentRoot = (xml: string, name: string) => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.doctype || doc.querySelector('parsererror')) throw new Error(`Could not read ${name} as MaxCut XML.`);
  return doc.documentElement;
};

export function readOriginalMaxCut(files: Record<string, string>) {
  const warnings: string[] = [];
  const read = (file: string) => files[file] ? documentRoot(files[file], file) : undefined;
  const settingsNode = read('Settings.xml')?.querySelector('Settings') ?? undefined;
  const num = (key: string) => number(settingsNode, key);
  const flag = (key: string) => bool(settingsNode, key);
  const txt = (key: string) => value(settingsNode, key);
  const globalDimension = (key: string) => mmToIn(Math.max(0, num(key) ?? 0));
  if (files['SheetMaterials.xml'] && !settingsNode) {
    throw new Error('Select the MaxCut folder containing both SheetMaterials.xml and Settings.xml so shared saw kerf and sheet trim can be read.');
  }
  const records = (file: string, tag: string) => [...(read(file)?.children ?? [])].filter(node => node.localName === tag);
  const common = (node: Element) => ({
    id: value(node, 'UID'), name: value(node, 'Name'), code: value(node, 'ShortName'),
    importCode: value(node, 'ImportCode'), supplierUrl: value(node, 'SupplierWebsite'),
    taxApply1: bool(node, 'Tax1Apply'), taxApply2: bool(node, 'Tax2Apply'),
  });
  const reports = (node: Element) => value(node, 'ReportTags').split(/[,;]+/).map(tag => tag.trim()).filter(Boolean);
  const materials: SheetMaterial[] = records('SheetMaterials.xml', 'SheetMaterial').flatMap(node => {
    const basics = common(node);
    const length = number(node, 'Length') ?? 0;
    const width = number(node, 'Width') ?? 0;
    const thickness = number(node, 'Thickness') ?? 0;
    if (!basics.id || !basics.name || Math.min(length, width, thickness) <= 0) {
      warnings.push('A sheet material with an invalid ID, name, or size was skipped.');
      return [];
    }
    const overrideKerf = bool(node, 'OverrideBladeThickness') ?? false;
    const overrideTrim = bool(node, 'OverrideGlobalSheetTrim') ?? false;
    const trim = (side: string) => overrideTrim
      ? mmToIn(Math.max(0, number(node, 'SheetTrim' + side) ?? 0)) : globalDimension('SheetTrim' + side);
    const cost = number(node, 'CostPerSquareMillimeter') ?? 0;
    const price = number(node, 'PricePerSquareMillimeter') ?? 0;
    return [{
      ...basics, productUrl: basics.supplierUrl, length: mmToIn(length), width: mmToIn(width),
      thickness: mmToIn(thickness), hasGrain: bool(node, 'HasGrain') ?? false, overrideKerf, overrideTrim,
      kerf: overrideKerf ? mmToIn(Math.max(0, number(node, 'BladeThickness') ?? 0)) : globalDimension('BladeWidth'),
      trimTop: trim('Top'), trimBottom: trim('Bottom'), trimLeft: trim('Left'), trimRight: trim('Right'),
      costPerSheet: cost * length * width, pricePerSheet: price * length * width,
      costPerSqm: cost * 1e6, pricePerSqm: price * 1e6,
      wastagePercent: number(node, 'WasteagePercent'),
      chargePerMeter: bool(node, 'CuttingChargePerUnitLength'),
      cuttingCostPerMeter: (number(node, 'CuttingCostPerMillimeter') ?? 0) * 1000,
      cuttingPricePerMeter: (number(node, 'CuttingChargePerUnitLengthAmount') ?? 0) * 1000,
      chargePerSheet: bool(node, 'CuttingChargePerSheet'), cuttingCostPerSheet: number(node, 'CuttingCostPerSheet'),
      cuttingPricePerSheet: number(node, 'CuttingPricePerSheet'), chargePerCut: bool(node, 'CuttingChangePerCutApply'),
      cuttingCostPerCut: number(node, 'CuttingCostPerCut'), cuttingPricePerCut: number(node, 'CuttingPricePerCut'),
      excludeTrimFromCuttingPrice: bool(node, 'ExcludeTrimFromCuttingPrice'),
      reportTags: reports(node), color: '#d97706',
    }];
  });
  const edgingMaterials: EdgingMaterial[] = records('EdgingMaterials.xml', 'EdgingMaterial').flatMap(node => {
    const basics = common(node);
    if (!basics.id || !basics.name) {
      warnings.push('An edging material with an invalid ID or name was skipped.');
      return [];
    }
    const thickness = Math.max(0, number(node, 'Thickness') ?? 0);
    const roll = number(node, 'RollLength') ?? 0;
    const cost = number(node, 'Cost') ?? 0;
    const price = number(node, 'Price') ?? 0;
    return [{
      ...basics, productUrl: basics.supplierUrl, thickness: mmToIn(thickness),
      displayThickness: mmToIn(number(node, 'ThicknessDisplay') ?? thickness),
      width: mmToIn(number(node, 'Width') ?? 0), rollLength: mmToIn(roll),
      costPerFoot: cost * 304.8, pricePerFoot: price * 304.8, costPerMeter: cost * 1000, pricePerMeter: price * 1000,
      costPerRoll: cost * roll, pricePerRoll: price * roll, wastagePercent: number(node, 'WasteagePercent') ?? 0,
      wastagePerEdging: mmToIn(number(node, 'WastagePerEdging') ?? 0),
      applyCharge: bool(node, 'MachiningChargeApply'),
      machiningCostPerMeter: (number(node, 'MachiningCostPerMillimeter') ?? 0) * 1000,
      machiningPricePerMeter: (number(node, 'MachiningPricePerMillimeter') ?? 0) * 1000,
      reportTags: reports(node), color: '#f6d98c',
    }];
  });
  const catalog = (file: string, tag: string) => records(file, tag).map(node => ({
    ...common(node), costPerUnit: number(node, 'Cost') ?? 0, pricePerUnit: number(node, 'Price') ?? 0,
  })).filter(item => item.id && item.name);
  const hardware: HardwareCatalogItem[] = catalog('HardwareMaterials.xml', 'HardwareType')
    .map(item => ({ ...item, unitDescription: 'each' }));
  const labour: LabourCatalogItem[] = catalog('LabourResources.xml', 'LabourResource')
    .map(item => ({ ...item, unitDescription: 'hours', calcMode: 'per_hour' }));
  const customers: CustomerRecord[] = records('Customers.xml', 'Customer').map(node => ({
    id: value(node, 'UID'), name: value(node, 'Name'), email: value(node, 'Email'), phone: value(node, 'Phone'),
    cell: value(node, 'Cell'), faxNo: value(node, 'Fax'), address: value(node, 'Address'),
    taxRegistrationNo: value(node, 'VatNumber'), deliveryAddress1: value(node, 'DeliveryAddress1'),
    deliveryAddress2: value(node, 'DeliveryAddress2'), areaName: value(node, 'Area'), areaCode: value(node, 'AreaCode'),
    province: value(node, 'Province'), country: value(node, 'Country'), gpsCoords: value(node, 'Gps'),
  })).filter(item => item.id && item.name);

  const library: LibraryItemRecord[] = [];
  for (const [path, xml] of Object.entries(files)) {
    if (!/^Library\/.*\.mclib$/i.test(path)) continue;
    const root = documentRoot(xml, path);
    const items = [...root.querySelectorAll('InputItem')];
    const group = items.find(item => item.getAttribute('Type') === 'Input Group');
    const supported = new Set(['Input Group', 'Input Panel', 'Input Hardware']);
    if (items.some(item => !supported.has(item.getAttribute('Type') || '')) || items.filter(item =>
      item.getAttribute('Type') === 'Input Group').length > 1) {
      warnings.push(`A library entry contains unsupported item types or nested groups: ${path}`);
      continue;
    }
    const panelRoot = root.cloneNode(true) as Element;
    panelRoot.querySelectorAll('InputItem[Type="Input Hardware"]').forEach(item => item.remove());
    const parsed = parseMc3File(new XMLSerializer().serializeToString(panelRoot));
    if (!parsed.ok || !parsed.data) {
      warnings.push(`Could not read library entry: ${path}`);
      continue;
    }
    const resolved = resolveImportMaterials(parsed.data, materials, edgingMaterials);
    if (resolved.missing.length) {
      warnings.push(`A library entry references materials absent from the selected folder: ${path}`);
      continue;
    }
    const libraryHardware: HardwareItem[] = items.filter(item => item.getAttribute('Type') === 'Input Hardware')
      .map((item, index) => {
        const child = item.firstElementChild ?? undefined;
        const id = value(child, 'MaterialUID');
        const ref = hardware.find(record => record.id === id);
        return {
          id: value(child, 'UID') || `hardware-${index}`, catalogId: ref?.id,
          name: value(child, 'Name') || ref?.name || value(child, 'LastSavedMaterialName'),
          unitCost: ref?.costPerUnit ?? 0, sellPrice: ref?.pricePerUnit ?? 0,
          quantity: Math.max(1, number(child, 'Quantity') ?? 1), enabled: true, notes: value(child, 'Notes'),
        };
      });
    const name = value(group?.firstElementChild ?? undefined, 'Name') || path.split('/').at(-1)!.replace(/\.mclib$/i, '');
    const id = 'original-maxcut:' + path.toLowerCase();
    const panelData = resolved.data.panels ?? [];
    if (panelData.length || libraryHardware.length) library.push({ id, name, kind: 'group',
      groupData: { name, panels: panelData, hardware: libraryHardware, edgingItems: [], labour: [] } });
  }

  // Import known values. Leave fields with no compatible destination out of the patch.
  const layoutGrouping = { size: flag('GroupBySize'), grooving: flag('GroupByGrooving'),
    holes: flag('GroupByHoles'), edging: flag('GroupByEdging'), labeling: flag('GroupByLabeling') };
  const view = settingsNode ? {
    screenHideDimensionsThatDoNotFit: flag('DrawingScreenHideDimensionsThatCanNotFit'),
    screenRotateLabelToLongestSide: flag('DrawingScreenPanelLabelShouldFollowLongestSide'),
    printHideDimensionsThatDoNotFit: flag('DrawingPrintHideDimensionsThatCanNotFit'),
    printRotateLabelToLongestSide: flag('DrawingPrintPanelLabelShouldFollowLongestSide'),
    displayLengthBeforeWidth: flag('DimensionsDisplayLengthFirst'),
  } : {};
  const defined = <T extends object>(obj: T): Partial<T> =>
    Object.fromEntries(Object.entries(obj).filter(([, entry]) => entry !== undefined)) as Partial<T>;
  const string = (key: string) => [...(settingsNode?.children ?? [])].some(node => node.localName === key)
    ? txt(key) : undefined;
  const company = defined({
    companyName: string('CompanyName'), contactName: string('UserName'), userTitle: string('UserTitle'),
    userEmail: string('UserEmailAddress'), email: string('CompanyEmail'), phone: string('CompanyPhone'),
    fax: string('CompanyFax'), website: string('CompanyWebsite'), regNumber: string('CompanyRegNumber'),
    vatNumber: string('CompanyTaxNumber'), address: string('CompanyAddressStreet1'),
    address2: string('CompanyAddressStreet2'), area: string('CompanyAddressArea'),
    province: string('CompanyAddressProvince'), country: string('CompanyAddressCountry'),
    quoteTerms: string('QuoteTermsAndConditions'), invoiceTerms: string('InvoiceTermsAndConditions'),
    quoteTermsEnabled: flag('EnableQuoteTermsAndConditions'), invoiceTermsEnabled: flag('EnableInvoiceTermsAndConditions'),
  });
  const drawing = Object.fromEntries(['Screen', 'Print'].flatMap(scope => {
    const start = 'Drawing' + scope;
    const key = scope.toLowerCase();
    const rgb = (config: string) => {
      const raw = txt(start + config);
      return /^#[0-9a-f]{6}$/i.test(raw) ? raw : /^#[0-9a-f]{8}$/i.test(raw) ? '#' + raw.slice(3) : undefined;
    };
    return Object.entries(defined({
      [key + 'SheetLineThickness']: num(start + 'LineThicknessSheet'),
      [key + 'PanelLineThickness']: num(start + 'LineThicknessPiece'),
      [key + 'EdgingLineThickness']: num(start + 'LineThicknessEdging'),
      [key + 'SheetLineColor']: rgb('LineColourSheet'), [key + 'SheetFillColor']: rgb('FillColourSheet'),
      [key + 'PanelLineColor']: rgb('LineColourPiece'), [key + 'PanelFillColor']: rgb('FillColourPiece'),
      [key + 'EdgingLineColor']: rgb('LineColourEdging'), [key + 'CutLineColor']: rgb('LineColourCut'),
      [key + 'DisplayCutLines']: flag(start + 'DisplayCutLines'), [key + 'DisplayGrooveLines']: flag(start + 'DisplayGrooveLines'),
      [key + 'DisplayHoles']: flag(start + 'DisplayHoles'),
    }));
  }));
  const applySettings = (base: OptimizationSettings): OptimizationSettings => {
    if (!settingsNode) return base;
    const currencySymbol = txt('CurrencySymbol') || base.currencySymbol;
    return {
      ...base, currencySymbol, layoutGrouping: base.layoutGrouping && { ...base.layoutGrouping, ...defined(layoutGrouping) },
      mode: num('OptimizationType') === 0 ? 'normal' : base.mode,
      wastagePlacement: num('WastageType') === 0 ? 'maximize' : base.wastagePlacement,
      multiStageLevels: num('OptimizationNoStages') ?? base.multiStageLevels,
      theme: txt('Theme') === 'MaxCutClassic' ? 'classic' : base.theme,
      currencySettings: base.currencySettings && { ...base.currencySettings, currencySymbol,
        useRegionalSettings: flag('UseWindowsCurrencySettings') ?? base.currencySettings.useRegionalSettings },
      taxSettings: base.taxSettings && { ...base.taxSettings,
        ...defined({ applyTax1: flag('TaxChargeApply'), tax1Percent: num('TaxPercentage'),
          applyTax2: flag('TaxSecondChargeApply'), tax2Percent: num('TaxSecondPercentage'),
          applyTax2ToTax1: flag('TaxSecondCompoundTax1') }),
        tax1Name: txt('TaxName') || base.taxSettings.tax1Name,
        tax2Name: txt('TaxSecondName') || base.taxSettings.tax2Name },
      autoJobCode: base.autoJobCode && { ...base.autoJobCode,
        ...defined({ enabled: flag('StartupJobCodeAutoIncrement'), counter: num('StartupJobCodeCounter') }),
        prefix: txt('StartupJobCodePrefix'), suffix: txt('StartupJobCodeSuffix') },
      summaryDisplay: base.summaryDisplay && { ...base.summaryDisplay,
        ...defined({ showProfit: flag('ShowProfit'), showPricingGraph: flag('ShowPricingGraph'),
          showSheetUtilizationGraph: flag('ShowSheetUtilizationGraph') }) },
      textSettings: base.textSettings && { ...base.textSettings, ...defined(view) },
      lineFillSettings: base.lineFillSettings && { ...base.lineFillSettings, ...drawing },
      companyProfile: base.companyProfile && { ...base.companyProfile, ...company },
      defaultGroove: base.defaultGroove && { ...base.defaultGroove, ...defined({
        widthMm: num('DefaultGroovingWidth'), depthMm: num('DefaultGroovingDepth'), offsetMm: num('DefaultGroovingOffset'),
      }) },
      defaultHole: base.defaultHole && { ...base.defaultHole, ...defined({
        diameterMm: num('DefaultHoleDiameter'), depthMm: num('DefaultHoleDepth'),
      }) },
    };
  };
  const unit: UnitSystem | undefined = num('UnitType') === 1 ? 'mm' : undefined;
  return { materials, edgingMaterials, hardware, labour, customers, library, hasSettings: Boolean(settingsNode),
    unit, applySettings, warnings: [...new Set(warnings)] };
}
