# MaxCut Normal optimizer handoff

Checkpoint updated December 19, 2026. This is a working summary of the discussion and experiments. The original chat and local MaxCut files are separate.

## Resume in VS Code

Open the project on branch `normal-handoff`. Give Codex this prompt in a new conversation.

> Read NORMAL-HANDOFF.md and inspect the optimizer and tests. Continue working on Normal only. Reproduce the full Smart Class match, then test the same rules on new independent Normal jobs before changing them. Proceed automatically through routine experiments, verification and syncing tested changes to normal-handoff. Test changes against the full job and independent cases. Keep original job files untouched. Generate layouts from the inputs alone. Do not use reference layouts to drive optimization. Leave Multistage alone.

## What the user wants

Match the original MaxCut arrangement for every method, starting with Normal. The target is exact panel placement, orientation, grouping, repeat counts, edging, numbering and page order. Equal sheet counts and waste alone are insufficient. Test hypotheses against actual outputs and keep working through discrepancies. Avoid job-specific exceptions.

## Verified checkpoint

The 375-panel Smart Class job uses Normal, Maximize, legacy engine and seed 2072093337. Both plans place all panels on 64 physical sheets with 42 unique layouts and 14.89% waste. The core suite passed all 135 tests and the production build succeeded. Vite reported bundle size and HiGHS browser compatibility warnings.

| Comparison | Matches |
| --- | --- |
| Physical sheets with the same panel dimensions, positions and rotations | 64 of 64 |
| Same geometry plus symbols and edging | 64 of 64 |
| Also matching reconstructed input row IDs | 64 of 64 |
| Complete grouped drawings including repeat counts | 42 of 42 |
| Matching grouped drawings on the same page | 42 of 42 |
| Same printed saw travel with larger offcuts protected by default | 40 of 42 |
| Same printed saw travel with Prefer strip cuts in Normal enabled | 42 of 42 |

One physical sheet counts once, even if its drawing repeats. Compared with ff7e27a, matching geometry increased from 43 to 64 sheets, input IDs from 35 to 64, complete drawings from 23 to 42 and correct page positions from 16 to 42. All 43 Summer Oak MDF sheets now match. The other three materials kept their 21 matches.

## Two additional layout reports

Both reports were used to refine the rules. Treat them as regression cases going forward. Their headers do not show the optimization mode. Windows denied access to the MaxCut window during this comparison, so the original settings could not be verified live. The app ran in Normal with Maximize and the legacy engine. No saved layouts or expected travel figures enter the optimization.

| Inputs | Before | After |
| --- | --- | --- |
| Saved 22-panel job, two materials, seed 972606432 | 2 sheets, neither drawing matched | Both drawings match, including rotations, symbols, edge positions and the printed lengths of 13,925.5 and 21,367.5 mm |
| 13 panels reconstructed from the second report, grained stock, zero trim, app default seed | 4 sheets in the initial probe | 3 sheets, 2 drawings with repeat counts 1 and 2, matching symbols, edging and total travel of 17,791.5 mm |

The second case checks what the engine can produce given the reconstructed quantities. The original input order and seed are unknown. The synthetic changes to the first case check stability under altered seed, input order, orientation restrictions, dimensions, quantity and edging. Only the base case has a corresponding report. See `src/core/__tests__/normalStrips.test.ts` for the anonymized inputs and the separate drawing assertions.

For small jobs where the stock search could save a sheet, the solver retries up to 128 patterns using the full inventory. A late drawing may have a space for a panel already assigned to the first board. This recovered the missing three-sheet solution. `src/core/normalStrips.ts` also tries turning a narrow run after a wide crosscut, aligning near-equal rips, and balancing a repeated row. The alignment rule can trade up to 1% of the largest usable remnant for fewer cuts and at most one sheet width of added travel.

## Saw travel

The original Smart Class PDF prints 1,030,078 mm for the job. Its 42 printed lengths include repeat counts and sum to that total. The test reads them from `fixtures/smart-class-travel-mm.json` after optimization. Under **Wastage Placement**, select **Maximize**, enable **Prefer strip cuts in Normal**, and save to reproduce the printed lengths. The option is off by default. It changes how a finished drawing is cut. The panels, their positions and their labels stay the same.

| Setting | Drawings with matching travel | Total travel (mm) | App cuts | Reusable area (m²) |
| --- | --- | --- | --- | --- |
| Previous f26bff7 | 24 of 42 | 1,026,154.5 | 825 | 17.163 |
| Default | 40 of 42 | 1,029,596 | 838 | 17.139 |
| Prefer strip cuts in Normal | 42 of 42 | 1,030,078 | 843 | 17.080 |

The default protects the largest usable offcut on each drawing. Page 24 keeps a 206 × 205 mm rectangle. Strip cuts leave no reusable piece there. On page 38 the largest piece measures 164.5 × 661.5 mm by default and 164.5 × 558 mm with strip cuts. Together these choices account for 482 mm of travel and 0.059 m² of reusable material.

For completed multi-sheet pattern searches in Normal / Maximize, the engine compares guillotine splits on drawings with at most 24 pieces. The first pass values the largest reusable remnant, then travel plus half a sheet width per cut and two kerfs per change of direction. `src/core/normalCutOrder.ts` considers the first complete column, close-fitting end strips, stacks with different depths and the areas released by two possible end cuts. These priorities were calibrated on Smart Class. The engine keeps the original cuts on budget exhaustion. The checkbox permits strip cuts that would shrink the largest reusable remnant. Locked or manually edited sheets, sub-size stock, composite panels and Multistage bypass this pass.

`scripts/audit-normal-travel.ts` runs only during report generation, after both plans have been generated. It counts feasible cut trees using the panel ends, kerf, stock boundary and measured travel. On 33 drawings multiple trees give the same length. The audit excludes arbitrary intermediate cuts and does not count alternative schedules of independent branches. A length match cannot establish the actual cut sequence. The 867 cuts in the numbered project were inferred by `scripts/recover-reference-layout.py` from positions.

`src/core/__tests__/verifyCuts.ts` replays each post-trim cut and checks that every panel ends up as a separate rectangle. The core suite checks both settings on Smart Class, both additional reports and fourteen live trials. A separate local stress run repeated 72 generated jobs with both settings, varying grain, kerf, trim and quantities. It replayed 3,779 cuts on 492 physical sheets and 2,398 panels across both runs with identical placements. These synthetic cases check feasibility only.

## How the final batch works

`src/core/normalRuns.ts` keeps established repeats, grids and balanced long rips. It pools the rest by oriented size, including kerf, and tries to form stacks, repeated bands, capped grids, mixed columns and a final sheet. It rebuilds the cut tree for each changed sheet. If the search exceeds its budget, leaves a panel unused, duplicates an instance, increases the drawing count or reduces the largest reusable remnant, it retains the original plan. On this job the batch rearranged 21 Summer Oak sheets. It runs in the existing Normal / Maximize grained stock search with the board solver loaded and no manual overrides, locked sheets, sub-sizes or composite panels.

`src/core/normalReport.ts` assigns whole instances with their edging to the new positions. It scans bands and columns for symbol order and ranks complete layouts using fill, rip widths and repeated runs before identical row IDs are assigned. The shape choices, thresholds, edging distribution and ordering weights were calibrated on Smart Class. These are empirical heuristics. The optimizer receives only job inputs in the benchmark. The numbered PDF and expected fixture are used for comparison. Exact results on these inputs do not establish equivalence for unseen inputs or knowledge of MaxCut's internal scoring.

The previous fill-order assertion conflicted with 59 pairs of Summer Oak drawings where the fuller one appears later in the original report. Both reports now have those 59 inversions. The test compares every page, physical copy, position, size, orientation, symbol and reconstructed row. It also checks instance uniqueness, grain, edging, saw gaps and cuts. A separate synthetic test preserves the earlier narrow-strip compaction check because that intermediate layout is absent from the original report.

## Earlier experiments

The earlier 20 of 64 figure also counted physical sheets. The following notes describe intermediate checkpoints before the final batch.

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

At ff7e27a all 21 remaining geometry misses were Summer Oak MDF 18 mm (22 of 43 matched).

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

## Seven further live comparisons

On December 18 we saved predictions from `2cd8b11` with Prefer strip cuts enabled before opening seven new input-only jobs in MaxCut Community Edition 2.9.6.8. The original used Normal, Maximize, grained 2440 × 1220 mm stock, 4 mm trims and 3.5 mm kerf. The displayed seed was 1456704 except for L, which used 1456705. We read the dimensions, panel numbers, edge marks, waste and travel from the screen. Positions were inferred from the visible alignment, sizes, trims and kerf.

| Trial | Panels per sheet | Original prediction (mm) | MaxCut (mm) | Initial difference |
| --- | --- | --- | --- | --- |
| H, base | 11 | 18713 | 18115 | First two symbols swapped, extra travel |
| I, mixed sizes | 8 + 10 | 16301.5 + 18038.5 | 16166.5 + 17186.5 | First sheet symbols, second sheet placement, both lengths |
| J, repeated runs | 3 + 7 + 1 | 15416 + 16566.5 + 9861 | 15416 + 16261.5 + 9861 | Middle length only |
| K, reversed rows | 11 | 18713 | 18115 | Same as H |
| L, seed +1 | 11 | 18713 | 18115 | Same as H |
| M, one long edge | 11 | 18713 | 18115 | Same as H, 6760 mm edging |
| N, third large panel | 11 + 1 | 18626.5 + 9236 | 18626.5 + 9236 | First sheet symbols only |

The blind comparison matched 10 of 11 physical arrangements, 4 of 11 arrangements with symbols and 4 of 11 cut lengths. Three sheets matched all three checks together. Four of the seven jobs deliberately shared the same geometry. After calibration, all 11 drawings match under both preferences in `src/core/__tests__/normalStrips.test.ts`. These seven jobs now belong to the regression suite. Only a new job can test how well the revised rules predict an unseen layout.

The short row enclosed within the first column receives the first symbol ahead of a stack of identical large panels. On I, a 2 × 2 grid followed by six equal strips saves 852 mm of travel on the second sheet while retaining the largest reusable offcut. The solver tries complete grids on a sheet with two sizes, keeps orientations fixed and requires shorter travel without adding cuts or reducing that offcut. Small mixed grained layouts can also use the final cut planner when it shortens travel. Uniform end stacks following a regular run can share a crosscut. Matching total length does not establish the exact order of saw passes.

## Timing and repeatability

A slow run had the correct 64-sheet count but the first wrong drawing on page 13. Forcing the balanced pattern solve to time out reproduced the page 13 discrepancy and the repeat sequence. This left only 16 of 42 drawings with matching geometry and repeats on their original pages. Finishing the same solve restored all 42. The slow run itself did not log the solver status.

`selectBalancedPatterns` now limits the integer search to 4,096 nodes with a 20-second ceiling in place of the previous 5-second cutoff. A limit can still trigger the fallback to the existing plan. Only an optimal result that passes the inventory and preferred-pattern checks can replace it. The complete suite and a separate report run during the production build both reproduced the full match. A different computer can still encounter a limit, so compare the drawings as well as the sheet count after syncing.

## Next investigation

1. Test unseen Normal jobs with three or more repeated rows, a short row that crosses the first column boundary and a grid that just misses fitting after kerf. Save predictions first. Preserve Smart Class, both small reports and the fourteen live trials.
2. Check the sequence of individual cuts against direct observations if available. Pages 24 and 38 are useful because the two settings predict different offcuts. Record predicted arrangements and travel for unseen jobs before looking at the original reports. Keep calibration and unseen results separate.
3. Watch the time spent on the two-sheet searches and the batch fallback rate. Revalidate the full job after any changes to candidate ordering, floating-point comparisons or solver dependencies.

## Reproduce the work

From the repository root with Node and npm installed, use the following PowerShell commands.

```powershell
npm.cmd ci
node node_modules/vitest/vitest.mjs run --dir src/core/__tests__
node node_modules/vite-node/vite-node.mjs scripts/analyze-normal.ts
npm.cmd run build
```

Open the regenerated `output/Normal-patterns.html` to compare every page and physical copy side by side. Hover over a panel for its dimensions, location and input row. The optimizer is in `src/core/guillotineOptimizer.ts`. See `packGridStrips`, `pairLongRips`, `groupEdgedCopies` and `assignIdenticalRows`. The tests in `src/core/__tests__/optimizerBenchmark.test.ts` use `fixtures/smart-class-375.json` for inputs and `fixtures/smart-class-normal.json` for verification.

The optional detailed benchmark needs the original numbered job locally. With a copy in the indicated path, run

```powershell
node node_modules/vite-node/vite-node.mjs scripts/benchmark-optimizer.ts "--project=output/Smart Class - Original Numbered Layouts.mc3" --legacy-only
```

Raw jobs, local trial files, reports and installed applications do not travel with Git. The tracked fixtures suffice for the core regression tests and pattern report. Update this file and push the branch after future sessions to keep both devices aligned.
