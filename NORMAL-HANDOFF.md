# MaxCut Normal optimizer handoff

Checkpoint updated December 18, 2026. This is a working summary of the discussion and experiments. The original chat and local MaxCut files are separate.

## Resume in VS Code

Open the project on branch `normal-handoff`. Give Codex this prompt in a new conversation.

> Read NORMAL-HANDOFF.md and inspect the optimizer and tests. Continue working on Normal only. Reproduce the baseline, then investigate the ordering and composition of earlier sheets while retaining both copies of pages 20 and 23 and all three copies of page 32 while placing all displaced parts. Proceed automatically through routine experiments, verification and syncing tested changes to normal-handoff. Test changes against the full job and independent cases. Keep original job files untouched. Generate layouts from the inputs alone. Do not use reference layouts to drive optimization. Leave Multistage alone.

## What the user wants

Match the original MaxCut arrangement for every method, starting with Normal. The target is exact panel placement, orientation, grouping, repeat counts, edging, numbering and page order. Equal sheet counts and waste alone are insufficient. Test hypotheses against actual outputs and keep working through discrepancies. Avoid job-specific exceptions.

## Verified checkpoint

The 375-panel Smart Class job uses Normal, Maximize, legacy engine and seed 2072093337. Both plans place all panels on 64 physical sheets with 42 unique layouts and 14.89% waste. The core suite passed all 120 tests and the production build succeeded. Vite reported bundle size and HiGHS browser compatibility warnings.

| Comparison | Matches |
| --- | --- |
| Physical sheets with the same panel dimensions, positions and rotations | 43 of 64 |
| Same geometry plus symbols and edging | 43 of 64 |
| Also matching reconstructed input row IDs | 35 of 64 |
| Complete grouped drawings including repeat counts | 23 of 42 |
| Matching grouped drawings on the same page | 16 of 42 |

The earlier 20 of 64 figure counted physical sheets. A layout repeated three times contributes up to three matches, each used once. Seven earlier trials improved small jobs. The full job remained at 32 geometry matches while the input ID count rose from 27 to 29.

The grid exchange in `joinGridRows` recovered original page 16 at commit 956ded2. Joining two partial rows required swapping another band because the remaining heights plus kerf totalled 1215 mm in a 1212 mm space.

## Secondary selection

The stock solver still searches for fewer sheets first. In `src/core/normalPatterns.ts`, `NormalVariants` retains different geometries separately from the stock model. The bench trace saw 5,884 geometries across 5,634 inventories before that solve. The later grid search rebuilt 241 placements for 128 inventories, including exact candidates for pages 16, 19, 20 and 23. Earlier correction passes still recover seven Summer Oak drawing geometries before `joinGridRows` adds an eighth. Keep checking these passes when changing the search.

`repeatLongPairs` and `refinePatterns` compare exchanges using repeats, usable remnants, balanced strips and saw cuts. The report tries a kerf-based tie-break after grouping. It produced 5 pairs with a fuller layout later in the Summer Oak report versus 59 in MaxCut and 0 previously. These rules are experimental. The benchmark now groups four large 914 mm panels on all six expected boards.

The three-sheet exchange in `completeGrid` recovered page 19 geometry on app page 21. It moves one 196 × 904 and two 500 × 150 pieces to a grid, finds an opening for the displaced 764 × 50, and rebalances the donors. One reconstructed input row differs on the new match. Scoring all reusable openings gave 16 same-page matches and 32 ID matches. Scoring only the largest opening on each donor gave 13 same-page matches and 34 ID matches.

Compared with 2cccbbc, cuts rose from 851 to 854. Saw travel increased from 1,063,861 to 1,064,070.5 mm. Reusable area rose from 16.452 to 16.649 m². The last offcut remains 1721 × 501.5 mm.

`completeMixedGrid` recovered one copy of page 20 by completing three equal-length panels with a fourth of different depth. The five-sheet exchange moves a narrow blocking panel and rebuilds the affected cuts. Compacting the changed strips before reusing offcuts is important for the 414 × 100 piece. Compared with 89caa61, same-page matches fell from 16 to 15, saw travel rose by 2942.5 mm and reusable area fell from 16.649 to 16.566 m². The cut count stayed at 854.

`optimizeBatch` and `selectBalancedPatterns` recovered the fourth copy of page 40 (2200 × 630 with 2264 × 558) and removed an excess copy of page 31. The second solve fixes sheet count and exact quantities by size and rotation. It protects existing grid and long-pair counts, considers alternative grids and combines up to five whole horizontal bands at 90% fill or better. Band search stops at 60,000 attempts or 3,000 inventories. A five-second solver limit and cut reconstruction checks allow fallback to the previous plan. This is a bounded search with experimental preferences.

Compared with 59e3ae9, physical matches rose from 37 to 38, ID matches from 32 to 33, grouped matches from 18 to 20 and same-page matches from 15 to 16. Cuts rose from 854 to 855, travel from 1,067,013 to 1,068,078 mm and reusable area fell from 16.566 to 16.388 m². The last offcut stayed at 1721 × 501.5 mm.

The repeat pass in `completeMixedGrid` recovered the second copy of original page 20. It starts from two large panels, frees a full row of a repeated donor for a 2300 × 580 rip, and rehomes the spare 914 × 580 on a different board. Rebuilding cuts and reusing a remaining 500 × 135 opening for a 414 × 100 piece were both necessary. The exchange uses only generated drawings. Both copies match by geometry and edging, though their reconstructed input IDs differ.

Compared with 7a043cb, physical matches rose from 38 to 39, ID matches from 33 to 35, grouped matches from 20 to 21 and same-page matches fell from 16 to 15. Cuts rose from 855 to 859, saw travel fell from 1,068,078 to 1,066,181 mm and reusable area fell from 16.3885 to 16.3857 m².

The second page 23 copy came from `repeatUniformGrid`. The successful exchange on the a89c72a plan used drawings 21, 26, 37 and 41. The 2300 × 300 strip moved alongside the stack of 1900 × 100 strips. The solver rebuilt the other two donors together. Reusing the opening for a 764 × 50 piece left 40 matches and 41 grouped layouts. After that, `improveRepeatedRow` recovered one copy of page 32 by replacing a third large panel and narrow filler with a pair and a crosspiece. Both passes use generated patterns. The two-board search in `normalRepack.ts` retains only undominated rectangle dimensions per inventory and includes trailing kerf. Limits are 64 pieces, 131,072 inventory states and 1.5 million split attempts per pass. Cut reconstruction must succeed before accepting a plan.

Compared with a89c72a, physical matches rose from 39 to 41, grouped matches from 21 to 22 and same-page matches from 15 to 16. ID matches stayed at 35. Cuts rose from 859 to 860, travel from 1,066,181 to 1,073,544 mm and reusable area fell from 16.3857 to 16.2469 m². Verify tradeoffs on other jobs.

The two extra copies of page 32 came from `repeatFilledRow`. The second copy used app drawings 31, 14 and 30 on the 1606317 plan. The third used drawings 28, 24 and 41 from that plan. The donors supply a pair and crosspiece separately. Only one repeated drawing can be broken per exchange. Above 65,536 states the two-sheet solver tries keeping the most common size with a long rip and the second most common on the other sheet. This reduced split attempts for the third copy from 11,375,640 to 1,014,817 in a local experiment.

Compared with 1606317, physical matches rose from 41 to 43 and complete grouped matches from 22 to 23. ID matches stayed at 35 and same-page matches at 16. Cuts rose from 860 to 862 and travel from 1,073,544 to 1,077,319 mm. Reusable area fell from 16.2469 to 16.1030 m². The expanded search adds work. Compare timings on an idle machine.

All 21 geometry misses are Summer Oak MDF 18 mm (22 of 43 matched). Backer Summer Oak, Dark Grey and Moonlight matched all 14, 4 and 3 sheets respectively. The same 43 sheets match by panel inventory alone. Focus on selecting which panels share a board.

## Evidence from original MaxCut 2.9.6.8

Seven separate test jobs used 2440 × 1220 mm grained stock, 4 mm trims and 3.5 mm kerf. The base has three 196 × 904, four 914 × 580 and two 580 × 150 pieces. Coordinates in the tests were inferred from displayed arrangements, trim and kerf. Cut lengths and waste were read from MaxCut.

| Variation | Panels by board | First block | Cut length by board (mm) | Waste |
| --- | --- | --- | --- | --- |
| Base, reversed input rows, or seed +1 (three trials) | 9 | Narrow strip | 18372 | 5.06% |
| 196 → 197 mm | 8 + 1 | Large grid | 17208.5 + 8713 | 52.49% |
| 196 → 198 mm | 8 + 1 | Large grid | 17208.5 + 8714 | 52.44% |
| Fourth 196 × 904 | 9 + 1 | Large grid | 18112.5 + 8712 | 49.56% |
| Add four 914 × 580, two 558 × 448 and two 500 × 150 | 9 + 8 | Narrow strip | 18372 + 16966.5 | 6.00% |

The grid leaves 597 mm. Three 196 mm pieces and two kerfs require 595 mm. At 197 mm they require 598 mm. The fourth piece changes which end starts the layout even though the first nine still fit. Full-job page 16 also puts the grid first. A decision based only on a single board cannot fully explain this.

For all seven duplicate input families in the reference, filling one position across repeated copies before advancing follows input order. Reading whole sheets in sequence explains five families. This is empirical evidence from reconstructed rows. MaxCut's internal scoring is still unknown.

## Next investigation

1. Keep pages 16, 19, both copies of 20 and one of 23. The missing page 23 needs four 914 × 580, two 558 × 448 and two 500 × 150. The current app has spare 914 × 580 panels on drawings 19, 21, 26 and 41. A local slicing-tree search found no two-sheet repack of the leftovers from drawings 19, 21 and 37. Several constrained four-drawing swaps also failed. Try generating alternative strips across more donors before committing the mixed grid. Check grouping, page order and reusable material.
2. Protect all four page 40 pairs. Vary competing long strips and quantity in independent jobs to test when MaxCut prefers repeating a pair over retaining more usable offcut area.
3. Check for regressions in sheet count, grouping, cut feasibility, grain, kerf, single use of every instance and runtime. Validate on unseen jobs. Treat 50 and 60 geometry matches as milestones toward 64. Verify full page order and IDs separately.

## Reproduce the work

From the repository root with Node and npm installed, use the following PowerShell commands.

```powershell
npm.cmd ci
node node_modules/vitest/vitest.mjs run --dir src/core/__tests__
node node_modules/vite-node/vite-node.mjs scripts/analyze-normal.ts
npm.cmd run build
```

Read the regenerated `output/Normal-patterns.html`. The optimizer is in `src/core/guillotineOptimizer.ts`. See `packGridStrips`, `pairLongRips`, `groupEdgedCopies` and `assignIdenticalRows`. The tests in `src/core/__tests__/optimizerBenchmark.test.ts` use `fixtures/smart-class-375.json` for inputs and `fixtures/smart-class-normal.json` for verification.

The optional detailed benchmark needs the original numbered job locally. With a copy in the indicated path, run

```powershell
node node_modules/vite-node/vite-node.mjs scripts/benchmark-optimizer.ts "--project=output/Smart Class - Original Numbered Layouts.mc3" --legacy-only
```

Raw jobs, local trial files, reports and installed applications do not travel with Git. The tracked fixtures suffice for the core regression tests and pattern report. Update this file and push the branch after future sessions to keep both devices aligned.
