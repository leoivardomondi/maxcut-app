import { describe, expect, it } from 'vitest';
import { importMaterialsFromCsv, importEdgingFromCsv } from '../maxcutCsv';

const SAMPLE_ORIGINAL_MAXCUT_SHEETS_CSV = `Sep=,
"Name","Short Name","SupplierWebsite","Import Code","Thickness","Length","Width","Has Grain","Cost","Price","Tax Apply 1","Tax Apply 2","PriceMethod (1 = Per Full Sheet / 0 = Per SQM)","Report Tags","Cutting Charge Per Unit","Cutting Cost Per Unit","Cutting Price per Unit","Cutting Charge per Sheet","Cutting Cost Per Sheet","Cutting Price per Sheet","Cutting Charge Per Cut","Cutting Cost Per Cut","Cutting Price Per Cut","Material Sub Sizes (LengthxWidthxMax Quantity)","Override Saw Kerf","Saw Kerf","Sheet Trim Top","Sheet Trim Left","Sheet Trim Bottom","Sheet Trim Right","Wastage %","Exclude trim from cutting price","Override Global Sheet Trim","Material Sub Size Usage (0 = Use any number of available sub sizes to minimize wastage / 1 = Use only for the last sheet of the material)"
"White Example Board","White Ex","","","16 mm","2750 mm","1830 mm","False","142.67064083457526080476900000","142.67064083457526080476900000","True","True","0","''","True","0","0","False","0","0","False","0","0","","False","0 mm","0 mm","0 mm","0 mm","0 mm","0","False","False","1"
"2700 * 1200 Particle 18mm","2700 * 1200 Particle","","","18 mm","2700 mm","1200 mm","False","0","0","True","True","0","''","True","0","0","False","0","0","False","0","0","","False","0 mm","0 mm","0 mm","0 mm","0 mm","0","False","False","1"
"B-2 WATERPROOF","","","","18 mm","2440 mm","1220 mm","False","0","0","True","True","0","''","False","0","0","False","0","0","False","0","0","","False","0 mm","0 mm","0 mm","0 mm","0 mm","0","False","False","0"
"Backer Summer Oak 3mm","","","","3 mm","2440 mm","1220 mm","True","0","0","True","True","0","''","False","0","0","False","0","0","False","0","0","","False","0 mm","0 mm","0 mm","0 mm","0 mm","0","False","False","0"
`;

describe('Original MaxCut CSV import', () => {
  it('imports 34-column Original MaxCut Sheet Materials CSV with Sep=, directive accurately', () => {
    const items = importMaterialsFromCsv(SAMPLE_ORIGINAL_MAXCUT_SHEETS_CSV);
    expect(items).toHaveLength(4);

    expect(items[0]).toMatchObject({
      name: 'White Example Board',
      code: 'White Ex',
      hasGrain: false,
      sellMethod: 'area',
      subSizeMethod: 'last_sheet_only',
    });
    expect(Math.round(items[0].thickness * 25.4)).toBe(16);
    expect(Math.round(items[0].length * 25.4)).toBe(2750);
    expect(Math.round(items[0].width * 25.4)).toBe(1830);
    expect(items[0].costPerSheet).toBeCloseTo(142.6706, 3);
    expect(items[0].pricePerSheet).toBeCloseTo(142.6706, 3);

    expect(items[1]).toMatchObject({
      name: '2700 * 1200 Particle 18mm',
      code: '2700 * 1200 Particle',
      hasGrain: false,
    });
    expect(Math.round(items[1].length * 25.4)).toBe(2700);
    expect(Math.round(items[1].width * 25.4)).toBe(1200);

    // Blank short name stays blank (not fabricated)
    expect(items[2]).toMatchObject({
      name: 'B-2 WATERPROOF',
      code: '',
      hasGrain: false,
      subSizeMethod: 'minimize_wastage',
    });

    expect(items[3]).toMatchObject({
      name: 'Backer Summer Oak 3mm',
      code: '',
      hasGrain: true,
    });
    expect(Math.round(items[3].thickness * 25.4)).toBe(3);
  });

  it('imports Edging CSV with Sep=, directive and mm units', () => {
    const edgingCsv = `Sep=,\n"Name","Short Name","Thickness","Width","Roll Length","Cost","Price","Wastage %"\n"White 1mm","White 1mm","1 mm","22 mm","15000 mm","25","60","10"\n`;
    const edges = importEdgingFromCsv(edgingCsv);
    expect(edges).toHaveLength(1);
    expect(edges[0].name).toBe('White 1mm');
    expect(Math.round(edges[0].thickness * 25.4)).toBe(1);
    expect(Math.round((edges[0].rollLength || 0) * 25.4)).toBe(15000);
  });
});
