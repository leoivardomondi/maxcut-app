import {
  EdgingInputItem,
  EdgingMaterial,
  GrainMatchGroupDef,
  GroupItem,
  HardwareItem,
  JobDetails,
  LabourItem,
  OptimizationSettings,
  PanelItem,
  SheetMaterial,
  UnitSystem,
} from './types';
import { sheetThicknessFromName, type ImportedMaterialReference } from './importMaterialMatching';
import { withoutOdooAddon } from './odooProfile';

export interface ParsedMc3Result {
  ok: boolean;
  data?: {
    materialReferences?: ImportedMaterialReference[];
    unit?: UnitSystem;
    materials?: SheetMaterial[];
    edgingMaterials?: EdgingMaterial[];
    panels?: PanelItem[];
    edgingItems?: EdgingInputItem[];
    hardware?: HardwareItem[];
    labour?: LabourItem[];
    groups?: GroupItem[];
    grainMatchGroups?: GrainMatchGroupDef[];
    jobDetails?: Partial<JobDetails>;
    settings?: Partial<OptimizationSettings>;
  };
  error?: string;
}

function escapeXml(unsafe: string): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Exports project state into standard MaxCut Version 2.9.6.7 XML format (.mc3)
 */
export function exportProjectToMc3Xml(snapshot: {
  unit: UnitSystem;
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  panels: PanelItem[];
  edgingItems: EdgingInputItem[];
  hardware: HardwareItem[];
  labour: LabourItem[];
  groups?: GroupItem[];
  grainMatchGroups?: GrainMatchGroupDef[];
  jobDetails: JobDetails;
  settings: OptimizationSettings;
}): string {
  const {
    unit,
    materials,
    edgingMaterials,
    panels,
    edgingItems,
    hardware,
    labour,
    groups = [],
    grainMatchGroups = [],
    jobDetails,
    settings,
  } = snapshot;

  const toMm = (valInInches: number) => Number((valInInches * 25.4).toFixed(4));

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push('<MaxCut Version="2.9.6.7">');

  // Job Details
  lines.push('  <JobDetails>');
  lines.push(`    <ClientName>${escapeXml(jobDetails.customerName || '')}</ClientName>`);
  lines.push(`    <ClientFax>${escapeXml(jobDetails.faxNo || '')}</ClientFax>`);
  lines.push(`    <ClientCell>${escapeXml(jobDetails.cell || '')}</ClientCell>`);
  lines.push(`    <ClientEmail>${escapeXml(jobDetails.email || '')}</ClientEmail>`);
  lines.push(`    <ClientAddress>${escapeXml(jobDetails.address || '')}</ClientAddress>`);
  lines.push(`    <JobDateRequired>${jobDetails.dateRequired || new Date().toISOString()}</JobDateRequired>`);
  lines.push(`    <JobNotes>${escapeXml(jobDetails.notes || '')}</JobNotes>`);
  lines.push(`    <JobReference>${escapeXml(jobDetails.jobReference || '')}</JobReference>`);
  lines.push(`    <JobCode>${escapeXml(jobDetails.jobCode || jobDetails.jobName || '244')}</JobCode>`);
  lines.push(`    <JobName>${escapeXml(jobDetails.jobName || '244')}</JobName>`);
  lines.push(`    <QuoteNumber>${escapeXml(jobDetails.quoteNumber || '')}</QuoteNumber>`);
  lines.push(`    <InvoiceNumber>${escapeXml(jobDetails.invoiceNumber || '')}</InvoiceNumber>`);
  lines.push(`    <ClientContact>${escapeXml(jobDetails.contactPerson || '')}</ClientContact>`);
  lines.push(`    <ClientPhone>${escapeXml(jobDetails.phone || '')}</ClientPhone>`);
  lines.push(`    <UnitSystem>${unit}</UnitSystem>`);
  lines.push('  </JobDetails>');

  // Input Items / Panels (Wrapped in <InputItem Type="Input Panel"><OptimizationInputPiece JobItemType="Panel">)
  lines.push('  <InputItems>');
  panels.forEach((p, idx) => {
    const mat = materials.find((m) => m.id === p.materialId);
    const matName = mat ? mat.name : p.materialId || '';

    const e1 = edgingMaterials.find((e) => e.id === p.edging?.length1);
    const e2 = edgingMaterials.find((e) => e.id === p.edging?.length2);
    const w1 = edgingMaterials.find((e) => e.id === p.edging?.width1);
    const w2 = edgingMaterials.find((e) => e.id === p.edging?.width2);

    const lengthMm = toMm(p.length);
    const widthMm = toMm(p.width);

    lines.push('    <InputItem Type="Input Panel">');
    lines.push('      <OptimizationInputPiece JobItemType="Panel">');
    lines.push(`        <UID>${escapeXml(p.id)}</UID>`);
    lines.push(`        <Name>${escapeXml(p.name)}</Name>`);
    lines.push(`        <Width>${widthMm}</Width>`);
    lines.push(`        <Height>${lengthMm}</Height>`);
    lines.push(`        <CanRotate>${p.grain === 'none' ? '2' : '0'}</CanRotate>`);
    lines.push(`        <Dimensions>${lengthMm} mm x ${widthMm} mm</Dimensions>`);
    lines.push(`        <Quantity>${p.quantity}</Quantity>`);
    lines.push(`        <EdgeLength1MaterialUID>${escapeXml(e1?.id || '')}</EdgeLength1MaterialUID>`);
    lines.push(`        <EdgeLength2MaterialUID>${escapeXml(e2?.id || '')}</EdgeLength2MaterialUID>`);
    lines.push(`        <EdgeWidth1MaterialUID>${escapeXml(w1?.id || '')}</EdgeWidth1MaterialUID>`);
    lines.push(`        <EdgeWidth2MaterialUID>${escapeXml(w2?.id || '')}</EdgeWidth2MaterialUID>`);
    lines.push(`        <LastSavedEdgingLength1MaterialName>${escapeXml(e1?.name || '')}</LastSavedEdgingLength1MaterialName>`);
    lines.push(`        <LastSavedEdgingLength2MaterialName>${escapeXml(e2?.name || '')}</LastSavedEdgingLength2MaterialName>`);
    lines.push(`        <LastSavedEdgingWidth1MaterialName>${escapeXml(w1?.name || '')}</LastSavedEdgingWidth1MaterialName>`);
    lines.push(`        <LastSavedEdgingWidth2MaterialName>${escapeXml(w2?.name || '')}</LastSavedEdgingWidth2MaterialName>`);
    lines.push(`        <Notes>${escapeXml(p.notes || '')}</Notes>`);
    lines.push(`        <MaterialUID>${escapeXml(mat?.id || p.materialId || '')}</MaterialUID>`);
    lines.push(`        <LastSavedMaterialName>${escapeXml(matName)}</LastSavedMaterialName>`);
    lines.push(`        <Group>${escapeXml(p.groupTag || '')}</Group>`);
    lines.push(`        <Level>${escapeXml(p.groupTag ? p.groupTag : 'Ungrouped')}</Level>`);
    lines.push(`        <IncludeInOptimization>${p.enabled ? 'true' : 'false'}</IncludeInOptimization>`);
    lines.push(`        <PanelIds>${idx + 1}</PanelIds>`);
    lines.push('      </OptimizationInputPiece>');
    lines.push('    </InputItem>');
  });
  lines.push('  </InputItems>');

  // Sheet Materials
  lines.push('  <SheetMaterials>');
  materials.forEach((m) => {
    lines.push('    <SheetMaterial>');
    lines.push(`      <Name>${escapeXml(m.name)}</Name>`);
    lines.push(`      <ShortName>${escapeXml(m.code || '')}</ShortName>`);
    lines.push(`      <Thickness>${toMm(m.thickness)}</Thickness>`);
    lines.push(`      <Length>${toMm(m.length)}</Length>`);
    lines.push(`      <Width>${toMm(m.width)}</Width>`);
    lines.push(`      <HasGrain>${m.hasGrain ? 'True' : 'False'}</HasGrain>`);
    lines.push(`      <CostPerSheet>${m.costPerSheet || 0}</CostPerSheet>`);
    lines.push(`      <SawKerf>${(m.kerf * 25.4).toFixed(1)}</SawKerf>`);
    lines.push(`      <TrimTop>${toMm(m.trimTop || 0)}</TrimTop>`);
    lines.push(`      <TrimLeft>${toMm(m.trimLeft || 0)}</TrimLeft>`);
    lines.push(`      <TrimBottom>${toMm(m.trimBottom || 0)}</TrimBottom>`);
    lines.push(`      <TrimRight>${toMm(m.trimRight || 0)}</TrimRight>`);
    lines.push('    </SheetMaterial>');
  });
  lines.push('  </SheetMaterials>');

  // Edging Materials
  lines.push('  <EdgingMaterials>');
  edgingMaterials.forEach((e) => {
    lines.push('    <EdgingMaterial>');
    lines.push(`      <Name>${escapeXml(e.name)}</Name>`);
    lines.push(`      <Thickness>${toMm(e.thickness)}</Thickness>`);
    lines.push(`      <CostPerUnit>${e.costPerFoot || 0}</CostPerUnit>`);
    lines.push('    </EdgingMaterial>');
  });
  lines.push('  </EdgingMaterials>');

  // Global Settings
  lines.push('  <Settings>');
  lines.push(`    <Mode>${settings.mode}</Mode>`);
  lines.push(`    <CostingMethod>${settings.costingMethod}</CostingMethod>`);
  lines.push(`    <CostPerCut>${settings.costPerCut}</CostPerCut>`);
  lines.push(`    <EdgingChargePerFoot>${settings.edgingChargePerFoot}</EdgingChargePerFoot>`);
  lines.push('  </Settings>');

  // Embedded lossless Business Edition payload (preserves full Groups, Hardware, Labour, EdgingItems,
  // Holes, Grooves, GrainMatchGroups, SubSizes, Dual-Tax, CompanyProfile, and all JobDetails on round-trip)
  const businessPayload = JSON.stringify({
    unit,
    jobDetails,
    groups,
    grainMatchGroups,
    panels,
    edgingItems,
    hardware,
    labour,
    materials,
    edgingMaterials,
    settings: withoutOdooAddon(settings),
  });
  lines.push(`  <MaxCutBusinessPayload><![CDATA[${businessPayload.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]></MaxCutBusinessPayload>`);

  lines.push('</MaxCut>');
  return lines.join('\r\n');
}

/**
 * Parses a .mc3 file content, whether saved as XML (Native MaxCut Version 2.9.6.7) or JSON.
 */
export function parseMc3File(fileContent: string): ParsedMc3Result {
  const trimmed = fileContent.trim();
  if (!trimmed) {
    return { ok: false, error: 'The selected .mc3 file is empty.' };
  }

  // Helper to extract text from XML element
  const getXmlText = (parent: Element, tagNames: string[]): string => {
    for (const tag of tagNames) {
      const el = parent.getElementsByTagName(tag)[0] || parent.querySelector(tag);
      if (el && el.textContent !== null && el.textContent !== undefined) {
        return el.textContent.trim();
      }
    }
    return '';
  };

  // 1. Try XML parsing (Native MaxCut Version 2.9.6.8 format)
  if (
    trimmed.startsWith('<?xml') ||
    trimmed.startsWith('<MaxCut') ||
    trimmed.startsWith('<Job') ||
    trimmed.includes('<MaxCut') ||
    trimmed.includes('<JobDetails>')
  ) {
    // Fast lossless restore for Business Edition CDATA payload (works in both Browser and Node/Vitest)
    const cdataMatch = trimmed.match(
      /<MaxCutBusinessPayload>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/MaxCutBusinessPayload>/
    );
    if (cdataMatch && cdataMatch[1]) {
      try {
        const rawJson = cdataMatch[1].replace(/\]\]\]\]><!\[CDATA\[>/g, ']]>');
        const payload = JSON.parse(rawJson);
        if (payload && Array.isArray(payload.panels)) {
          return {
            ok: true,
            data: {
              unit: payload.unit,
              materials: payload.materials,
              edgingMaterials: payload.edgingMaterials,
              panels: payload.panels,
              edgingItems: payload.edgingItems || [],
              hardware: payload.hardware || [],
              labour: payload.labour || [],
              groups: payload.groups || [],
              grainMatchGroups: payload.grainMatchGroups || [],
              jobDetails: payload.jobDetails,
              settings: payload.settings,
            },
          };
        }
      } catch {
        // Fall through to standard DOMParser XML parsing
      }
    }

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(trimmed, 'application/xml');
      const parseError = doc.querySelector('parsererror');
      if (parseError) {
        const fallbackDoc = parser.parseFromString(trimmed, 'text/xml');
        if (fallbackDoc.querySelector('parsererror')) {
          return { ok: false, error: 'Could not parse MaxCut XML file.' };
        }
      }

      const root = doc.documentElement;

      // Fast lossless restore if saved with MaxCut Business Edition payload
      const businessEl = root.getElementsByTagName('MaxCutBusinessPayload')[0];
      if (businessEl && businessEl.textContent) {
        try {
          const payload = JSON.parse(businessEl.textContent);
          if (payload && Array.isArray(payload.panels)) {
            return {
              ok: true,
              data: {
                unit: payload.unit,
                materials: payload.materials,
                edgingMaterials: payload.edgingMaterials,
                panels: payload.panels,
                edgingItems: payload.edgingItems || [],
                hardware: payload.hardware || [],
                labour: payload.labour || [],
                groups: payload.groups || [],
                grainMatchGroups: payload.grainMatchGroups || [],
                jobDetails: payload.jobDetails,
                settings: payload.settings,
              },
            };
          }
        } catch {
          // fall back to standard XML parsing
        }
      }

      // Job details
      const jobDetailsNode = doc.querySelector('JobDetails') || root;
      const jobName =
        getXmlText(jobDetailsNode, ['JobName', 'Name']) ||
        getXmlText(root, ['JobName', 'Name']) ||
        '244';
      const jobCode = getXmlText(jobDetailsNode, ['JobCode', 'Code']) || jobName;
      const jobReference = getXmlText(jobDetailsNode, ['JobReference', 'Reference']);
      const customerName = getXmlText(jobDetailsNode, ['ClientName', 'CustomerName', 'Customer']);
      const contactPerson = getXmlText(jobDetailsNode, ['ClientContact', 'ContactPerson', 'Contact']);
      const faxNo = getXmlText(jobDetailsNode, ['ClientFax', 'FaxNo']);
      const cell = getXmlText(jobDetailsNode, ['ClientCell', 'Cell', 'Mobile']);
      const phone = getXmlText(jobDetailsNode, ['ClientPhone', 'Phone', 'Tel']);
      const email = getXmlText(jobDetailsNode, ['ClientEmail', 'Email']);
      const address = getXmlText(jobDetailsNode, ['ClientAddress', 'Address']);
      const dateRequired = getXmlText(jobDetailsNode, ['JobDateRequired', 'DateRequired']) || new Date().toISOString();
      const notes = getXmlText(jobDetailsNode, ['JobNotes', 'Notes']);
      const quoteNumber = getXmlText(jobDetailsNode, ['QuoteNumber']);
      const invoiceNumber = getXmlText(jobDetailsNode, ['InvoiceNumber']);
      const deliveryCharge = parseFloat(getXmlText(jobDetailsNode, ['DeliveryCharge']) || '0') || 0;
      const clientVatNumber = getXmlText(jobDetailsNode, ['ClientVatNumber']);
      const seedStr = getXmlText(jobDetailsNode, ['Seed']);
      const parsedSeed = seedStr ? parseInt(seedStr, 10) : NaN;

      // Unit System
      const unitStr = getXmlText(jobDetailsNode, ['UnitSystem', 'Unit']).toLowerCase();
      const unit: UnitSystem =
        unitStr === 'cm'
          ? 'cm'
          : unitStr.includes('in')
          ? 'in_dec'
          : 'mm';

      // Parse Sheet Materials if embedded
      const materialNodes = doc.querySelectorAll('SheetMaterial, Material');
      const materials: SheetMaterial[] = [];
      const materialReferences: ImportedMaterialReference[] = [];
      const referenceId = (kind: 'sheet' | 'edging', id: string, name: string): string => {
        const existing = materialReferences.find(r => r.kind === kind &&
          ((id && r.id === id) || (name && r.name.toLowerCase() === name.toLowerCase())));
        if (existing) return existing.id;
        const ref = {
          kind,
          id: id || `import-${kind}-${materialReferences.length}`,
          name: name || id || '(No material)',
          thicknessFromName: kind === 'sheet' ? sheetThicknessFromName(name) : undefined,
        };
        materialReferences.push(ref);
        return ref.id;
      };
      materialNodes.forEach((node, idx) => {
        const name = getXmlText(node, ['Name']);
        if (!name) return;
        const code = getXmlText(node, ['ShortName', 'Code']);
        const thickMm = parseFloat(getXmlText(node, ['Thickness']));
        const lenMm = parseFloat(getXmlText(node, ['Length']) || '2440') || 2440;
        const widMm = parseFloat(getXmlText(node, ['Width']) || '1220') || 1220;
        const grainStr = getXmlText(node, ['HasGrain', 'Grain']).toLowerCase();
        const costVal = parseFloat(getXmlText(node, ['CostPerSheet', 'Cost', 'Price']) || '0') || 0;
        const kerfMm = parseFloat(getXmlText(node, ['SawKerf', 'Kerf']) || '3.5') || 3.5;
        const parseTrimMm = (tag: string): number => {
          const raw = getXmlText(node, [tag]);
          if (raw === '') return 4;
          const v = parseFloat(raw);
          return Number.isFinite(v) && v >= 0 ? v : 4;
        };

        materials.push({
          id: getXmlText(node, ['UID', 'Id']) || `mat-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          name,
          code: code || name.substring(0, 10).toUpperCase(),
          length: lenMm / 25.4,
          width: widMm / 25.4,
          thickness: Number.isFinite(thickMm) && thickMm > 0 ? thickMm / 25.4 : sheetThicknessFromName(name) ?? 18 / 25.4,
          kerf: kerfMm / 25.4,
          trimTop: parseTrimMm('TrimTop') / 25.4,
          trimBottom: parseTrimMm('TrimBottom') / 25.4,
          trimLeft: parseTrimMm('TrimLeft') / 25.4,
          trimRight: parseTrimMm('TrimRight') / 25.4,
          hasGrain: grainStr === 'true' || grainStr === '1',
          costPerSheet: costVal,
          color: name.toLowerCase().includes('black') ? '#1e1e1e' : '#b84a00',
        });
      });

      // Parse Edging Materials if embedded
      const edgingNodes = doc.querySelectorAll('EdgingMaterial');
      const edgingMaterials: EdgingMaterial[] = [];
      edgingNodes.forEach((node, idx) => {
        const name = getXmlText(node, ['Name']);
        if (!name) return;
        const thickMm = parseFloat(getXmlText(node, ['Thickness']) || '1') || 1;
        const cost = parseFloat(getXmlText(node, ['CostPerUnit', 'Cost']) || '0') || 0;

        edgingMaterials.push({
          id: `edge-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          name,
          thickness: thickMm / 25.4,
          costPerFoot: cost,
          wastagePercent: 0,
          color: '#ffffff',
        });
      });

      // Parse Input Items / Panels: check <OptimizationInputPiece> first (native MaxCut), fallback to <InputItem>
      let pieceNodes = Array.from(doc.querySelectorAll('OptimizationInputPiece'));
      if (pieceNodes.length === 0) {
        pieceNodes = Array.from(doc.querySelectorAll('InputItem, Panel, Item'));
      }

      const panels: PanelItem[] = [];

      pieceNodes.forEach((node, idx) => {
        const itemType = getXmlText(node, ['Type', 'ItemType']).toLowerCase();
        // Skip if hardware or labour item
        if (itemType === 'hardware' || itemType === 'labour') return;

        // Name: preserve empty name if tag exists and is empty
        const name = getXmlText(node, ['Name', 'Description']);

        // Dimensions
        let lenMm = 0;
        let widMm = 0;

        const dimStr = getXmlText(node, ['Dimensions']);
        if (dimStr && dimStr.includes('x')) {
          const match = dimStr.match(/([0-9.]+)\s*(?:mm|cm|in)?\s*x\s*([0-9.]+)/i);
          if (match) {
            const p1 = parseFloat(match[1]);
            const p2 = parseFloat(match[2]);
            if (!isNaN(p1) && p1 > 0) lenMm = p1;
            if (!isNaN(p2) && p2 > 0) widMm = p2;
          }
        }

        // In MaxCut, Height is Length along sheet, Width is Width
        if (!lenMm) {
          const h = parseFloat(getXmlText(node, ['Height', 'Length']) || '0');
          if (!isNaN(h) && h > 0) lenMm = h;
        }
        if (!widMm) {
          const w = parseFloat(getXmlText(node, ['Width', 'Breadth']) || '0');
          if (!isNaN(w) && w > 0) widMm = w;
        }

        // Dimension conversion: if raw value is > 50 or unit is mm, it is millimeters
        const lenInches = lenMm > 0 ? (lenMm > 50 || unit === 'mm' ? lenMm / 25.4 : lenMm) : 600 / 25.4;
        const widInches = widMm > 0 ? (widMm > 50 || unit === 'mm' ? widMm / 25.4 : widMm) : 400 / 25.4;

        const qtyVal = parseInt(getXmlText(node, ['Quantity', 'Qty']) || '1', 10);

        // Resolve Material Name and UID
        const matNameRaw = getXmlText(node, [
          'LastSavedMaterialName',
          'Material',
          'MaterialName',
          'MaterialId',
        ]).trim();
        const matUid = getXmlText(node, ['MaterialUID']).trim();

        let resolvedMatId = '';
        if (matNameRaw || matUid) {
          const searchName = matNameRaw.toLowerCase();
          let found = materials.find(
            (m) =>
              (searchName && m.name.trim().toLowerCase() === searchName) ||
              (matUid && m.id === matUid) ||
              (m.code && m.code.toLowerCase() === searchName)
          );

          if (found) {
            resolvedMatId = found.id;
          } else {
            resolvedMatId = referenceId('sheet', matUid, matNameRaw);
          }
        }

        // Grain & Rotation logic (MaxCut CanRotate: 0=Never, 1=Always, 2=WhenNoGrain)
        const canRotateStr = getXmlText(node, ['CanRotate']).toLowerCase();
        const hasGrainStr = getXmlText(node, ['HasGrain', 'Grain']).toLowerCase();
        const targetMat = materials.find((m) => m.id === resolvedMatId);
        let grain: 'length' | 'width' | 'none' = targetMat?.hasGrain ? 'length' : 'none';
        let rotationMode: PanelItem['rotationMode'] = 'allow_when_no_grain';
        if (canRotateStr === '0' || canRotateStr === 'false') {
          grain = 'length';
          rotationMode = 'never_rotate';
        } else if (canRotateStr === '1') {
          grain = 'none';
          rotationMode = 'always_allow';
        } else if (canRotateStr === '2') {
          rotationMode = 'allow_when_no_grain';
        } else if (hasGrainStr === 'true' || hasGrainStr === 'length') {
          grain = 'length';
        } else if (hasGrainStr === 'width') {
          grain = 'width';
        }

        // Resolve Edging
        const resolveEdge = (nameTags: string[], uidTags: string[]): string | undefined => {
          const edgeName = getXmlText(node, nameTags).trim();
          const edgeUid = getXmlText(node, uidTags).trim();
          if (!edgeName && !edgeUid) return undefined;

          let found = edgingMaterials.find(
            (e) =>
              (edgeName && e.name.trim().toLowerCase() === edgeName.toLowerCase()) ||
              (edgeUid && e.id === edgeUid)
          );

          if (found) {
            return found.id;
          }

          return referenceId('edging', edgeUid, edgeName);
        };

        const edgeL1 = resolveEdge(
          ['LastSavedEdgingLength1MaterialName', 'EdgingLength1', 'EdgingTop', 'Length1', 'L1'],
          ['EdgeLength1MaterialUID']
        );
        const edgeL2 = resolveEdge(
          ['LastSavedEdgingLength2MaterialName', 'EdgingLength2', 'EdgingBottom', 'Length2', 'L2'],
          ['EdgeLength2MaterialUID']
        );
        const edgeW1 = resolveEdge(
          ['LastSavedEdgingWidth1MaterialName', 'EdgingWidth1', 'EdgingLeft', 'Width1', 'W1'],
          ['EdgeWidth1MaterialUID']
        );
        const edgeW2 = resolveEdge(
          ['LastSavedEdgingWidth2MaterialName', 'EdgingWidth2', 'EdgingRight', 'Width2', 'W2'],
          ['EdgeWidth2MaterialUID']
        );

        const groupTag = getXmlText(node, ['Group', 'GroupTag']);
        const itemNotes = getXmlText(node, ['Notes']);
        const includeInOpt = getXmlText(node, ['IncludeInOptimization', 'Enabled']).toLowerCase();
        const includeEdgeStr = getXmlText(node, ['IncludeEdgingThickness']).toLowerCase();
        const longExpMm = parseFloat(getXmlText(node, ['LongExpansion']) || '0') || 0;
        const shortExpMm = parseFloat(getXmlText(node, ['ShortExpansion']) || '0') || 0;
        const note1 = getXmlText(node, ['Note1']);
        const note2 = getXmlText(node, ['Note2']);
        const note3 = getXmlText(node, ['Note3']);
        const note4 = getXmlText(node, ['Note4']);
        const reportTags = getXmlText(node, ['ReportTags']);
        const grainMatchGroup = getXmlText(node, ['GrainMatchGroupName']);
        const grainMatchPosition = getXmlText(node, ['GrainMatchPosition']);

        panels.push({
          id: `panel-xml-${Date.now()}-${idx}`,
          name,
          groupTag,
          materialId: resolvedMatId,
          length: Math.max(0.1, lenInches),
          width: Math.max(0.1, widInches),
          quantity: Math.max(1, isNaN(qtyVal) ? 1 : qtyVal),
          grain,
          rotationMode,
          grainMatchGroup: grainMatchGroup || undefined,
          grainMatchPosition: grainMatchPosition || undefined,
          enabled: includeInOpt !== 'false',
          includeEdgingThicknessOverride:
            includeEdgeStr === 'true'
              ? 'include'
              : includeEdgeStr === 'false'
              ? 'exclude'
              : undefined,
          edging: {
            length1: edgeL1 || undefined,
            length2: edgeL2 || undefined,
            width1: edgeW1 || undefined,
            width2: edgeW2 || undefined,
          },
          longExpansion: longExpMm / 25.4,
          shortExpansion: shortExpMm / 25.4,
          notes: itemNotes || note1,
          note2: note2 || undefined,
          note3: note3 || undefined,
          note4: note4 || undefined,
          reportTags: reportTags || undefined,
        });
      });

      return {
        ok: true,
        data: {
          unit,
          panels,
          materials: materials.length > 0 ? materials : undefined,
          materialReferences,
          edgingMaterials: edgingMaterials.length > 0 ? edgingMaterials : undefined,
          jobDetails: {
            jobName,
            jobCode,
            jobReference,
            customerName,
            contactPerson,
            faxNo,
            cell,
            phone,
            email,
            address,
            dateRequired,
            notes,
            quoteNumber,
            invoiceNumber,
            deliveryCharge,
            taxRegistrationNo: clientVatNumber || undefined,
          },
          settings: !isNaN(parsedSeed) && parsedSeed > 0 ? { optimizationSeed: parsedSeed } : undefined,
        },
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Error parsing MaxCut XML file.' };
    }
  }

  // 2. Try JSON parsing (Antigravity MaxCut Backup format)
  try {
    const parsed = JSON.parse(trimmed);
    const panels = (parsed.panels || []).map((p: any, idx: number) => ({
      ...p,
      id: p.id || `panel-${Date.now()}-${idx}`,
      name: p.name !== undefined ? p.name : `Panel ${idx + 1}`,
      length: typeof p.length === 'number' ? p.length : 600 / 25.4,
      width: typeof p.width === 'number' ? p.width : 400 / 25.4,
      quantity: typeof p.quantity === 'number' ? p.quantity : 1,
      grain: p.grain || 'none',
      enabled: p.enabled !== false,
      edging: p.edging || {},
      longExpansion: p.longExpansion || 0,
      shortExpansion: p.shortExpansion || 0,
    }));

    return {
      ok: true,
      data: {
        unit: parsed.unit,
        materials: parsed.materials,
        edgingMaterials: parsed.edgingMaterials,
        panels,
        edgingItems: parsed.edgingItems,
        hardware: parsed.hardware,
        labour: parsed.labour,
        jobDetails: parsed.jobDetails,
        settings: parsed.settings,
      },
    };
  } catch (e: any) {
    return { ok: false, error: 'Unrecognized file format. Expected a MaxCut (.mc3) file.' };
  }
}
