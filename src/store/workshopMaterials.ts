const raw = `
White Example Board,White Ex,16,2750,1830,False,142.67
Colour Example Board,Colour Ex,16,2750,1830,False,158.97
Grain Example Board,Grain Ex,16,2750,1830,True,158.97
Glass Example Material,Glass,4,2750,1830,False,0
MARINE BOARD,,18,2440,1220,False,0
WHITE MDF,,18,2440,1220,False,0
SAPELI,,18,2440,1220,True,0
SILVER BRUSH,,18,2440,1220,False,0
BLACK,,18,2440,1220,False,0
CAPPUCCINO PARTICLE,,18,2440,1220,False,0
SUMMER OAK,,18,2440,1220,True,0
HAVARD CHERRY,,18,2440,1220,True,0
COIMBRA ,,18,2440,1220,True,0
DARKWALNUT,,18,2440,1220,True,0
BLOCK BOARD,,18,2440,1220,False,0
WHITE PARTICLE 18MM,,18,2440,1220,False,0
LIGHT GREY PARTICLE,,18,2440,1220,False,0
VARDO PARTICLE,,18,2440,1220,False,0
WHITE WATERPROOF,,18,2440,1220,False,0
BACKER WHITE,,3,2440,1220,False,0
COIMBRA WATERPROOF,,18,2440,1220,True,0
STONE GREY,,18,2440,1220,False,0
ROYAL TEAK PARTICLE 18MM,,18,2440,1220,True,0
AMERICAN WALNUT,,18,2440,1220,True,0
GLOSS WHITE,,18,2440,1220,False,0
ORDINARY PLY,,18,2440,1220,False,0
RICK WILL OAK,,18,2440,1220,True,0
HONEY OAK,,18,2440,1220,True,0
ZALZACH PARTICLE 18MM,,18,2440,1220,True,0
AFRICAN WENGE,,18,2440,1220,True,0
POPULAR WHITE,,18,2440,1220,False,0
PALM ASH,,18,2440,1220,True,0
BEECH,,18,2440,1220,True,0
ETIMO,,18,2440,1220,True,0
AMAYA,,18,2440,1220,True,0
CHERRY,,18,2440,1220,True,0
VERSASCA,,18,2440,1220,True,0
PETROL BLUE,,18,2440,1220,False,0
ESPERANZA,,18,2440,1220,True,0
NEURO,,18,2440,1220,False,0
PIANA OAK,,18,2440,1220,True,0
WHITE MARBLE WATERPROOF,,18,2440,1220,False,0
WHITE CHERRY,,18,2440,1220,True,0
SAVINA OAK,,18,2440,1220,True,0
PLAIN BOARD 12MM,,12,2440,1220,False,0
PLAIN BOARD 17MM,,17,2440,1220,False,0
GLOSS LIGHT GREY,,18,2440,1220,False,0
LIGHT GREY WATERPROOF,,18,2440,1220,False,0
BLACK WATERPROOF,,18,2440,1220,False,0
GLOSS DARK GREY,,18,2440,1220,False,0
GLOSS BLACK,,18,2440,1220,False,0
PLAIN MDF 18MM,,18,2440,1220,False,0
GLOSS CONGO PARTICLE 18MM,,18,2440,1220,True,0
ASH GREY,,18,2440,1220,True,0
SUPER WHITE PARTICLE,,18,2440,1220,False,0
WHITE MARBLE  ,,18,2440,1220,False,0
BLACK CHERRY,,18,2440,1220,True,0
BACKER ROYAL TEAK,,3,2440,1220,True,0
MOONLIGHT,,18,2440,1220,True,0
BACKER ZALZACH,,3,2440,1220,True,0
LIGHT GREY MDF,,18,2440,1220,False,0
BACKER DARK GREY,,3,2440,1220,False,0
ROYAL TEAK MDF,,18,2440,1220,True,0
BACKER HAVARD CHERRY ,,3,2440,1220,True,0
9-2 WATERPROOF,,18,2440,1220,False,0
PLAIN MDF 9MM,,9,2440,1220,False,0
DARK GREY MDF,,18,2440,1220,False,0
DARK GREY PARTICLE,,18,2440,1220,False,0
WHITE OAK,,18,2440,1220,True,0
BACKER BLACK CHERRY ,,3,2440,1220,True,0
9-8 WATERPROOF 18MM,,18,2440,1220,False,0
MAHOGANY ,,18,2440,1220,True,0
CAPPUCCINO WATERPROOF,,18,2440,1220,False,0
DARK GREY WATERPROOF,,18,2440,1220,False,0
8-12 WATERPROOF ,,18,2440,1220,True,0
CHERRY WATERPROOF,,18,2440,1220,True,0
GLOSS CAPPUCCINO,,18,2440,1220,False,0
BLUE,,18,2440,1220,False,0
MONUMENT OAK ,,18,2440,1220,True,0
HARBOUR GREY WATERPROOF,,18,2440,1220,False,0
VERDO MDF,,18,2440,1220,False,0
CADBURY OAK,,18,2440,1220,True,0
HONEY BEE,,18,2440,1220,False,0
MARBLE SHEET,,18,2440,1220,False,0
CAPPUCCINO MDF 18MM,,18,2440,1220,False,0
LAMINATED 4 PLY,,18,2440,1220,False,0
SAPELI WATERPROOF,,18,2440,1220,True,0
HAVAN OAK PARTICLE 18MM,,18,2440,1220,True,0
ZALZACH MDF 18MM,,18,2440,1220,True,0
BACKER ESPERANZA 3MM,,3,2440,1220,True,0
9-6 WATERPROOF,,18,2440,1220,True,0
10-3 WATERPROOF,,18,2440,1220,False,0
`;

import { SheetMaterial } from '../core/types';

export const WORKSHOP_SHEET_MATERIALS: SheetMaterial[] = raw
  .trim()
  .split('\n')
  .map((line, idx) => {
    const parts = line.split(',');
    const name = parts[0]?.trim() || `Material ${idx + 1}`;
    const code = parts[1]?.trim() || name.substring(0, 10).toUpperCase();
    const thick = parseFloat(parts[2]) || 18;
    const len = parseFloat(parts[3]) || 2440;
    const wid = parseFloat(parts[4]) || 1220;
    const hasGrain = parts[5]?.trim().toLowerCase() === 'true';
    const cost = parseFloat(parts[6]) || 0;

    return {
      id: `mat-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
      name,
      code,
      importCode: code,
      materialTag: '',
      supplier: '',
      length: len / 25.4,
      width: wid / 25.4,
      thickness: thick / 25.4,
      kerf: 3.5 / 25.4,
      overrideKerf: false,
      trimTop: 0,
      trimBottom: 0,
      trimLeft: 0,
      trimRight: 0,
      overrideTrim: false,
      hasGrain,
      costPerSheet: cost,
      pricePerSheet: cost > 0 ? Number((cost * 1.25).toFixed(2)) : 0,
      costPerSqm: cost > 0 ? Number((cost / ((len * wid) / 1_000_000)).toFixed(2)) : 0,
      pricePerSqm: cost > 0 ? Number(((cost * 1.25) / ((len * wid) / 1_000_000)).toFixed(2)) : 0,
      sellMethod: 'full_sheet',
      wastagePercent: 0,
      applyCuttingCharge: true,
      cuttingChargeMode: 'per_sheet',
      cuttingCost: 0,
      cuttingPrice: 200,
      excludeTrimFromCuttingPrice: false,
      subSizes: [],
      subSizeMethod: 'minimize_wastage',
      taxApply1: true,
      taxApply2: false,
      color: '#b84a00',
    };
  });
