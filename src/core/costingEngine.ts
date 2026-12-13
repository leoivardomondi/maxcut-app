import {
  EdgingInputItem,
  EdgingMaterial,
  GroupItem,
  HardwareItem,
  JobDetails,
  LabourItem,
  OptimizationResult,
  OptimizationSettings,
  PanelItem,
  SheetMaterial,
} from './types';
import { computeGroupMultiplier } from '../store/useProjectStore';

export type CostingCategory =
  | 'sheets'
  | 'cutting'
  | 'edging'
  | 'grooving'
  | 'hardware'
  | 'labour'
  | 'delivery';

export interface CostingLineItem {
  id: string;
  category: CostingCategory;
  name: string;
  unitDescription: string;
  units: number;
  unitsFormatted: string;
  unitCost: number;
  unitPrice: number;
  lineCost: number;
  linePrice: number;
  lineProfit: number;
  taxApply1: boolean;
  taxApply2: boolean;
  color: string;
}

export interface MaterialUtilizationStat {
  materialId: string;
  materialName: string;
  physicalSheets: number;
  usedAreaSqIn: number;
  totalAreaSqIn: number;
  yieldPercent: number;
  wastePercent: number;
  color: string;
}

export interface JobCostingSummary {
  lines: CostingLineItem[];
  categoryTotals: Record<CostingCategory, { cost: number; price: number; profit: number }>;
  materialUtilization: MaterialUtilizationStat[];
  totalCost: number;
  subtotalBeforeDiscount: number;
  discountPercent: number;
  discountAmount: number;
  subtotalAfterDiscount: number;
  tax1Name: string;
  tax1Percent: number;
  tax1Amount: number;
  tax2Name: string;
  tax2Percent: number;
  tax2Amount: number;
  taxInclusive: boolean;
  grandTotal: number;
  totalProfit: number;
  profitMarginPercent: number;
  totalGrooveMeters: number;
  totalGrooveInches: number;
  totalGrooveCount: number;
  totalHoleCount: number;
  totalEnabledPanelCount: number;
}

/**
 * Compute total groove length (in metres & inches), groove count, and hole count across all enabled panels,
 * respecting panel quantity and parent group multipliers.
 * When `includeNameTagGrooves` is true (Odoo Addon preference), panels whose Name contains
 * `GROOVE L` or `GROOVE W` count 1× panel length or 1× panel width even if grooving is not enabled.
 */
export function computeTotalGrooveLengthMeters(
  panels: PanelItem[],
  groups: GroupItem[],
  options?: { includeNameTagGrooves?: boolean }
): {
  totalGrooveMeters: number;
  totalGrooveInches: number;
  totalGrooveCount: number;
  totalHoleCount: number;
  totalEnabledPanelCount: number;
} {
  const includeNameTagGrooves = options?.includeNameTagGrooves ?? true;
  let totalGrooveInches = 0;
  let totalGrooveCount = 0;
  let totalHoleCount = 0;
  let totalEnabledPanelCount = 0;

  for (const p of panels) {
    if (!p.enabled) continue;
    const grp = computeGroupMultiplier(p.groupId, groups);
    if (!grp.enabled) continue;
    const effQty = Math.max(0, p.quantity * grp.multiplier);
    totalEnabledPanelCount += effQty;

    if (p.groovesList && p.groovesList.length > 0) {
      for (const g of p.groovesList) {
        const baseRunInches =
          g.edge === 'width1' || g.edge === 'width2' ? p.width : p.length;
        const runInches = g.autoLength
          ? baseRunInches
          : Math.max(0, baseRunInches - (g.startOffset || 0) - (g.endOffset || 0));
        totalGrooveInches += Math.max(0, runInches) * effQty;
        totalGrooveCount += effQty;
      }
    } else if (p.grooving?.enabled) {
      const runInches = p.grooving.direction === 'width' ? p.width : p.length;
      totalGrooveInches += Math.max(0, runInches) * effQty;
      totalGrooveCount += effQty;
    } else if (includeNameTagGrooves && p.name) {
      if (/\bgroove\s+l\b/i.test(p.name)) {
        totalGrooveInches += Math.max(0, p.length) * effQty;
        totalGrooveCount += effQty;
      }
      if (/\bgroove\s+w\b/i.test(p.name)) {
        totalGrooveInches += Math.max(0, p.width) * effQty;
        totalGrooveCount += effQty;
      }
    }

    if (p.holesList && p.holesList.length > 0) {
      totalHoleCount += p.holesList.length * effQty;
    } else if (p.holes?.enabled) {
      totalHoleCount += 2 * effQty;
    }
  }

  return {
    totalGrooveMeters: totalGrooveInches * 0.0254,
    totalGrooveInches,
    totalGrooveCount,
    totalHoleCount,
    totalEnabledPanelCount,
  };
}

export interface CostingInput {
  panels: PanelItem[];
  edgingItems: EdgingInputItem[];
  hardware: HardwareItem[];
  labour: LabourItem[];
  groups: GroupItem[];
  materials: SheetMaterial[];
  edgingMaterials: EdgingMaterial[];
  jobDetails: JobDetails;
  settings: OptimizationSettings;
  optimizationResult: OptimizationResult;
}

const SQ_IN_PER_SQM = 1_000_000 / (25.4 * 25.4);
const FEET_PER_METER = 1 / 0.3048;

export function computeJobCosting(input: CostingInput): JobCostingSummary {
  const {
    panels,
    hardware,
    labour,
    groups,
    materials,
    edgingMaterials,
    jobDetails,
    settings,
    optimizationResult,
  } = input;

  const lines: CostingLineItem[] = [];
  const markupFactor = 1 + Math.max(0, settings.markupPercent || 0) / 100;
  const globalCostingMethod = settings.costingMethod || 'full_sheets';
  const partialThreshold = settings.summaryDisplay?.partialSheetThresholdPercent ?? 100;

  // Group optimized sheets by materialId
  const sheetsByMat = new Map<string, typeof optimizationResult.sheets>();
  for (const s of optimizationResult.sheets) {
    const arr = sheetsByMat.get(s.materialId) || [];
    arr.push(s);
    sheetsByMat.set(s.materialId, arr);
  }

  const materialUtilization: MaterialUtilizationStat[] = [];

  // 1. Sheet Materials & Cutting Charges
  for (const [matId, matSheets] of sheetsByMat.entries()) {
    const mat = materials.find((m) => m.id === matId);
    if (!mat) continue;

    const physicalSheets = matSheets.reduce((sum, s) => sum + s.repeatCount, 0);
    const totalUsedSqIn = matSheets.reduce((sum, s) => sum + s.usedAreaSqIn * s.repeatCount, 0);
    const totalSheetSqIn = matSheets.reduce((sum, s) => sum + s.totalSheetAreaSqIn * s.repeatCount, 0);
    const yieldPct = totalSheetSqIn > 0 ? (totalUsedSqIn / totalSheetSqIn) * 100 : 0;
    const wastePct = Math.max(0, 100 - yieldPct);

    materialUtilization.push({
      materialId: mat.id,
      materialName: mat.name,
      physicalSheets,
      usedAreaSqIn: totalUsedSqIn,
      totalAreaSqIn: totalSheetSqIn,
      yieldPercent: yieldPct,
      wastePercent: wastePct,
      color: mat.color || '#0284c7',
    });

    // Determine effective sheet cost & price
    const sellByArea = mat.sellMethod === 'area' || globalCostingMethod === 'exact_area';
    const sheetAreaSqm = (mat.length * mat.width) / SQ_IN_PER_SQM;
    const usedAreaSqm = totalUsedSqIn / SQ_IN_PER_SQM;
    const wasteAllowanceFactor = 1 + (mat.wastagePercent || 0) / 100;

    if (sellByArea) {
      const billedSqm = Math.min(
        (totalSheetSqIn / SQ_IN_PER_SQM),
        usedAreaSqm * wasteAllowanceFactor
      );
      const unitCostSqm =
        mat.costPerSqm && mat.costPerSqm > 0
          ? mat.costPerSqm
          : sheetAreaSqm > 0
            ? (mat.costPerSheet || 0) / sheetAreaSqm
            : 0;
      const unitPriceSqm =
        mat.pricePerSqm && mat.pricePerSqm > 0
          ? mat.pricePerSqm
          : mat.pricePerSheet && mat.pricePerSheet > 0 && sheetAreaSqm > 0
            ? mat.pricePerSheet / sheetAreaSqm
            : unitCostSqm * markupFactor;
      const lineCost = billedSqm * unitCostSqm;
      const linePrice = billedSqm * unitPriceSqm;

      lines.push({
        id: `sheet-${mat.id}`,
        category: 'sheets',
        name: `${mat.name} (Area)`,
        unitDescription: 'm²',
        units: billedSqm,
        unitsFormatted: `${billedSqm.toFixed(2)} m²`,
        unitCost: unitCostSqm,
        unitPrice: unitPriceSqm,
        lineCost,
        linePrice,
        lineProfit: linePrice - lineCost,
        taxApply1: mat.taxApply1 !== false,
        taxApply2: Boolean(mat.taxApply2),
        color: mat.color || '#b84a00',
      });
    } else {
      // Full sheet billing (respecting optional partial-sheet threshold on last sheet)
      let billedSheets = physicalSheets;
      if (partialThreshold < 100 && physicalSheets > 0) {
        const lastSheet = matSheets[matSheets.length - 1];
        if (lastSheet && lastSheet.yieldPercent < partialThreshold) {
          billedSheets = Math.max(0.25, physicalSheets - 1 + lastSheet.yieldPercent / 100);
        }
      }
      const unitCostSheet = mat.costPerSheet || 0;
      const unitPriceSheet =
        mat.pricePerSheet !== undefined && mat.pricePerSheet > 0
          ? mat.pricePerSheet
          : unitCostSheet * markupFactor;
      const lineCost = billedSheets * unitCostSheet;
      const linePrice = billedSheets * unitPriceSheet;

      lines.push({
        id: `sheet-${mat.id}`,
        category: 'sheets',
        name: `${mat.name}`,
        unitDescription: 'Per Sheet',
        units: billedSheets,
        unitsFormatted: Number.isInteger(billedSheets)
          ? String(billedSheets)
          : billedSheets.toFixed(2),
        unitCost: unitCostSheet,
        unitPrice: unitPriceSheet,
        lineCost,
        linePrice,
        lineProfit: linePrice - lineCost,
        taxApply1: mat.taxApply1 !== false,
        taxApply2: Boolean(mat.taxApply2),
        color: mat.color || '#b84a00',
      });
    }

    // Cutting Charge for this material
    if (mat.applyCuttingCharge !== false) {
      const mode = mat.cuttingChargeMode || 'per_sheet';
      let units = physicalSheets;
      let unitDesc = 'Per Sheet';
      if (mode === 'per_cut') {
        units = matSheets.reduce((sum, s) => {
          const cuts = mat.excludeTrimFromCuttingPrice
            ? s.cuts.filter((c) => !c.label.toLowerCase().includes('trim'))
            : s.cuts;
          return sum + cuts.length * s.repeatCount;
        }, 0);
        unitDesc = 'Per Cut';
      } else if (mode === 'per_meter') {
        const totalCutIn = matSheets.reduce((sum, s) => {
          const cuts = mat.excludeTrimFromCuttingPrice
            ? s.cuts.filter((c) => !c.label.toLowerCase().includes('trim'))
            : s.cuts;
          const len = cuts.reduce((acc, c) => acc + Math.hypot(c.x2 - c.x1, c.y2 - c.y1), 0);
          return sum + len * s.repeatCount;
        }, 0);
        units = (totalCutIn * 25.4) / 1000;
        unitDesc = 'Per Meter Cut';
      }

      const cutCostUnit = mat.cuttingCost ?? (mode === 'per_cut' ? settings.costPerCut || 0 : 0);
      const cutPriceUnit =
        mat.cuttingPrice !== undefined
          ? mat.cuttingPrice
          : mode === 'per_cut'
            ? (settings.costPerCut || 0) * markupFactor
            : 200;

      if (cutCostUnit > 0 || cutPriceUnit > 0) {
        const lineCost = units * cutCostUnit;
        const linePrice = units * cutPriceUnit;
        lines.push({
          id: `cut-${mat.id}`,
          category: 'cutting',
          name: `Cutting Charge — ${mat.name}`,
          unitDescription: unitDesc,
          units,
          unitsFormatted: mode === 'per_meter' ? `${units.toFixed(2)} m` : String(units),
          unitCost: cutCostUnit,
          unitPrice: cutPriceUnit,
          lineCost,
          linePrice,
          lineProfit: linePrice - lineCost,
          taxApply1: mat.taxApply1 !== false,
          taxApply2: Boolean(mat.taxApply2),
          color: '#0284c7',
        });
      }
    }
  }

  // 2. Edging Materials + Edging Machining
  let totalEdgingMeters = 0;
  for (const ed of Object.values(optimizationResult.edgingTotalsByMaterial)) {
    const mat = edgingMaterials.find((m) => m.id === ed.edgingId);
    const totalFeet = ed.withWastageFeet || ed.rawFeet || 0;
    const totalMeters = totalFeet / FEET_PER_METER;
    totalEdgingMeters += totalMeters;
    if (totalMeters <= 0) continue;

    if (mat?.sellMethod === 'roll' && (mat.rollLength || 0) > 0) {
      const rollMeters = ((mat.rollLength || 15000 / 25.4) * 25.4) / 1000;
      const rollsNeeded = Math.max(1, Math.ceil(totalMeters / rollMeters));
      const costRoll = mat.costPerRoll ?? (mat.costPerMeter || 0) * rollMeters;
      const priceRoll = mat.pricePerRoll ?? (mat.pricePerMeter || 0) * rollMeters;
      const lineCost = rollsNeeded * costRoll;
      const linePrice = rollsNeeded * priceRoll;
      lines.push({
        id: `edge-${ed.edgingId}`,
        category: 'edging',
        name: `${ed.name} (Rolls)`,
        unitDescription: 'Per Roll',
        units: rollsNeeded,
        unitsFormatted: `${rollsNeeded} roll${rollsNeeded === 1 ? '' : 's'}`,
        unitCost: costRoll,
        unitPrice: priceRoll,
        lineCost,
        linePrice,
        lineProfit: linePrice - lineCost,
        taxApply1: mat.taxApply1 !== false,
        taxApply2: Boolean(mat.taxApply2),
        color: mat.color || '#eab308',
      });
    } else {
      const costM =
        mat?.costPerMeter !== undefined
          ? mat.costPerMeter
          : mat
            ? mat.costPerFoot * FEET_PER_METER
            : 0;
      const priceM =
        mat?.pricePerMeter !== undefined && mat.pricePerMeter > 0
          ? mat.pricePerMeter
          : mat?.pricePerFoot && mat.pricePerFoot > 0
            ? mat.pricePerFoot * FEET_PER_METER
            : costM > 0
              ? costM * markupFactor
              : 0;
      const lineCost = totalMeters * costM;
      const linePrice = totalMeters * priceM;
      lines.push({
        id: `edge-${ed.edgingId}`,
        category: 'edging',
        name: ed.name,
        unitDescription: 'Per Meter',
        units: totalMeters,
        unitsFormatted: `${totalMeters.toFixed(2)} m`,
        unitCost: costM,
        unitPrice: priceM,
        lineCost,
        linePrice,
        lineProfit: linePrice - lineCost,
        taxApply1: mat?.taxApply1 !== false,
        taxApply2: Boolean(mat?.taxApply2),
        color: mat?.color || '#eab308',
      });
    }

    // Edging Application / Machining Charge
    const machCostM = mat?.machiningCostPerMeter ?? 0;
    const machPriceM =
      mat?.machiningPricePerMeter ?? (settings.edgingChargePerFoot ? settings.edgingChargePerFoot * FEET_PER_METER : 0);
    if (machCostM > 0 || machPriceM > 0) {
      const lineCost = totalMeters * machCostM;
      const linePrice = totalMeters * machPriceM;
      lines.push({
        id: `edge-mach-${ed.edgingId}`,
        category: 'edging',
        name: `Edging Application — ${ed.name}`,
        unitDescription: 'Per Meter',
        units: totalMeters,
        unitsFormatted: `${totalMeters.toFixed(2)} m`,
        unitCost: machCostM,
        unitPrice: machPriceM,
        lineCost,
        linePrice,
        lineProfit: linePrice - lineCost,
        taxApply1: mat?.taxApply1 !== false,
        taxApply2: Boolean(mat?.taxApply2),
        color: '#ca8a04',
      });
    }
  }

  // 3. Hardware Items (with hierarchical Group multipliers)
  for (const h of hardware) {
    if (h.enabled === false) continue;
    const grp = computeGroupMultiplier(h.groupId, groups);
    if (!grp.enabled) continue;
    const qty = Math.max(0, h.quantity * grp.multiplier);
    if (qty <= 0) continue;
    const unitCost = (h.unitCost || 0) + (h.machiningCost || 0);
    const baseSell = h.sellPrice !== undefined && h.sellPrice > 0 ? h.sellPrice : (h.unitCost || 0) * markupFactor;
    const unitPrice = baseSell + (h.machiningPrice || 0);
    const lineCost = qty * unitCost;
    const linePrice = qty * unitPrice;

    lines.push({
      id: `hw-${h.id}`,
      category: 'hardware',
      name: h.code ? `${h.name} (${h.code})` : h.name,
      unitDescription: h.unitDescription || 'each',
      units: qty,
      unitsFormatted: String(qty),
      unitCost,
      unitPrice,
      lineCost,
      linePrice,
      lineProfit: linePrice - lineCost,
      taxApply1: h.taxApply1 !== false,
      taxApply2: Boolean(h.taxApply2),
      color: '#64748b',
    });
  }

  // 4. Labour Items (all 7 calculation modes + Group multipliers)
  const totalEnabledPanels = panels
    .filter((p) => p.enabled)
    .reduce((sum, p) => {
      const grp = computeGroupMultiplier(p.groupId, groups);
      return grp.enabled ? sum + p.quantity * grp.multiplier : sum;
    }, 0);

  for (const l of labour) {
    if (l.enabled === false) continue;
    const grp = computeGroupMultiplier(l.groupId, groups);
    if (!grp.enabled) continue;

    const mode = l.calcMode || 'per_hour';
    let units = l.quantity * grp.multiplier;
    let unitDesc = l.unitDescription || 'hours';

    if (mode === 'per_sheet') {
      units = optimizationResult.totalPhysicalSheets * l.quantity;
      unitDesc = 'Per Sheet';
    } else if (mode === 'per_panel') {
      units = totalEnabledPanels * l.quantity;
      unitDesc = 'Per Panel';
    } else if (mode === 'per_cut') {
      units = optimizationResult.totalCuts * l.quantity;
      unitDesc = 'Per Cut';
    } else if (mode === 'per_meter_edging') {
      units = totalEdgingMeters * l.quantity;
      unitDesc = 'Per Meter Edging';
    } else if (mode === 'fixed') {
      units = 1;
      unitDesc = 'Fixed';
    }

    const unitCost = l.ratePerUnit || 0;
    const unitPrice =
      l.sellRate !== undefined && l.sellRate > 0 ? l.sellRate : unitCost * markupFactor;
    const lineCost = units * unitCost;
    const linePrice = units * unitPrice;

    lines.push({
      id: `lab-${l.id}`,
      category: 'labour',
      name: l.name,
      unitDescription: unitDesc,
      units,
      unitsFormatted: Number.isInteger(units) ? String(units) : units.toFixed(2),
      unitCost,
      unitPrice,
      lineCost,
      linePrice,
      lineProfit: linePrice - lineCost,
      taxApply1: l.taxApply1 !== false,
      taxApply2: Boolean(l.taxApply2),
      color: '#2563eb',
    });
  }

  // 5. Delivery Charge
  const deliveryCharge = Math.max(0, Number(jobDetails.deliveryCharge) || 0);
  if (deliveryCharge > 0) {
    lines.push({
      id: 'delivery-charge',
      category: 'delivery',
      name: 'Delivery Charge',
      unitDescription: 'Fixed',
      units: 1,
      unitsFormatted: '1',
      unitCost: 0,
      unitPrice: deliveryCharge,
      lineCost: 0,
      linePrice: deliveryCharge,
      lineProfit: deliveryCharge,
      taxApply1: true,
      taxApply2: false,
      color: '#16a34a',
    });
  }

  // 5b. Total Groove Length & Holes Across All Panels (Standard App + Odoo Addon GROOVE L/W)
  const {
    totalGrooveMeters,
    totalGrooveInches,
    totalGrooveCount,
    totalHoleCount,
    totalEnabledPanelCount,
  } = computeTotalGrooveLengthMeters(panels, groups, {
    includeNameTagGrooves: Boolean(settings.odooAddon?.enabled),
  });

  if (totalGrooveMeters > 0) {
    const grooveCostM = settings.odooAddon?.groovingCostPerMeter ?? 0;
    const groovePriceM = settings.odooAddon?.groovingPricePerMeter ?? 0;
    const lineCost = totalGrooveMeters * grooveCostM;
    const linePrice = totalGrooveMeters * groovePriceM;
    lines.push({
      id: 'grooving-total',
      category: 'grooving',
      name: `${settings.odooAddon?.groovingServiceName || 'Grooving 6mm'} (Total Groove Length)`,
      unitDescription: 'Per Meter',
      units: totalGrooveMeters,
      unitsFormatted: `${totalGrooveMeters.toFixed(2)} m`,
      unitCost: grooveCostM,
      unitPrice: groovePriceM,
      lineCost,
      linePrice,
      lineProfit: linePrice - lineCost,
      taxApply1: true,
      taxApply2: false,
      color: '#15803d',
    });
  }

  // Category rollups
  const categoryTotals: Record<CostingCategory, { cost: number; price: number; profit: number }> = {
    sheets: { cost: 0, price: 0, profit: 0 },
    cutting: { cost: 0, price: 0, profit: 0 },
    edging: { cost: 0, price: 0, profit: 0 },
    grooving: { cost: 0, price: 0, profit: 0 },
    hardware: { cost: 0, price: 0, profit: 0 },
    labour: { cost: 0, price: 0, profit: 0 },
    delivery: { cost: 0, price: 0, profit: 0 },
  };

  for (const line of lines) {
    categoryTotals[line.category].cost += line.lineCost;
    categoryTotals[line.category].price += line.linePrice;
    categoryTotals[line.category].profit += line.lineProfit;
  }

  const totalCost = lines.reduce((sum, l) => sum + l.lineCost, 0);
  const subtotalBeforeDiscount = lines.reduce((sum, l) => sum + l.linePrice, 0);
  const discountPercent = Math.max(0, Math.min(100, settings.summaryDisplay?.customerDiscountPercent || 0));
  const discountAmount = subtotalBeforeDiscount * (discountPercent / 100);
  const discountMultiplier = 1 - discountPercent / 100;
  const subtotalAfterDiscount = subtotalBeforeDiscount - discountAmount;

  // Dual-Tax System (supports Tax 1, Tax 2, Compound Tax 2 on Tax 1, and Tax-Inclusive mode)
  const ts = settings.taxSettings;
  const applyTax1 = ts ? ts.applyTax1 : (settings.taxPercent || 0) > 0;
  const tax1Name = ts?.tax1Name || 'VAT';
  const tax1Percent = applyTax1 ? (ts ? ts.tax1Percent : settings.taxPercent || 0) : 0;
  const applyTax2 = Boolean(ts?.applyTax2 && (ts.tax2Percent || 0) > 0);
  const tax2Name = ts?.tax2Name || 'Tax 2';
  const tax2Percent = applyTax2 ? ts!.tax2Percent : 0;
  const applyTax2ToTax1 = Boolean(ts?.applyTax2ToTax1);
  const taxInclusive = Boolean(ts?.taxInclusive);

  let taxable1Base = 0;
  let taxable2Base = 0;
  for (const line of lines) {
    const netPrice = line.linePrice * discountMultiplier;
    if (line.taxApply1) taxable1Base += netPrice;
    if (line.taxApply2) taxable2Base += netPrice;
  }

  let tax1Amount = 0;
  let tax2Amount = 0;
  let grandTotal = subtotalAfterDiscount;

  if (taxInclusive) {
    const effRate1 = tax1Percent / 100;
    const effRate2 = tax2Percent / 100;
    const combinedDiv1 = 1 + effRate1;
    if (effRate1 > 0) {
      tax1Amount = taxable1Base - taxable1Base / combinedDiv1;
    }
    if (effRate2 > 0) {
      tax2Amount = taxable2Base - taxable2Base / (1 + effRate2);
    }
    grandTotal = subtotalAfterDiscount;
  } else {
    tax1Amount = taxable1Base * (tax1Percent / 100);
    if (applyTax2) {
      const base2 = applyTax2ToTax1 ? taxable2Base + tax1Amount : taxable2Base;
      tax2Amount = base2 * (tax2Percent / 100);
    }
    grandTotal = subtotalAfterDiscount + tax1Amount + tax2Amount;
  }

  const netRevenue = taxInclusive
    ? subtotalAfterDiscount - tax1Amount - tax2Amount
    : subtotalAfterDiscount;
  const totalProfit = netRevenue - totalCost;
  const profitMarginPercent = netRevenue > 0 ? (totalProfit / netRevenue) * 100 : 0;

  return {
    lines,
    categoryTotals,
    materialUtilization,
    totalCost,
    subtotalBeforeDiscount,
    discountPercent,
    discountAmount,
    subtotalAfterDiscount,
    tax1Name,
    tax1Percent,
    tax1Amount,
    tax2Name,
    tax2Percent,
    tax2Amount,
    taxInclusive,
    grandTotal,
    totalProfit,
    profitMarginPercent,
    totalGrooveMeters,
    totalGrooveInches,
    totalGrooveCount,
    totalHoleCount,
    totalEnabledPanelCount,
  };
}
