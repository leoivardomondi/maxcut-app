import collections
import json
import pathlib
import re
import sys

import pymupdf

job = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding="utf-8"))
materials = {m["name"]: m for m in job["materials"]}
inventory = collections.defaultdict(list)
edge_keys = ("length1", "length2", "width1", "width2")
for panel in job["panels"]:
    key = (panel["materialId"], round(panel["length"] * 25.4), round(panel["width"] * 25.4),
           tuple(bool(panel["edging"].get(side)) for side in edge_keys))
    inventory[key].extend([panel["id"]] * panel["quantity"])

layouts = []
def recover_cuts(parts, x, y, right, bottom, kerf):
    if not parts:
        return []
    if any(a < x-.001 or b < y-.001 or a+w > right+.001 or b+h > bottom+.001
           for a,b,w,h in parts):
        return None
    if len(parts) == 1:
        a,b,w,h = parts[0]
        if all(abs(i-j)<.001 for i,j in zip((x,y,right,bottom),(a,b,a+w,b+h))):
            return []
    for axis, start, end in [(0,x,right),(1,y,bottom)]:
        for at in sorted({p[axis]+p[axis+2] for p in parts} | {p[axis]-kerf for p in parts}):
            if not start+.001 < at < end-.001:
                continue
            first = [p for p in parts if p[axis]+p[axis+2] <= at+.001]
            second = [p for p in parts if p[axis] >= at+kerf-.001]
            if len(first)+len(second) != len(parts):
                continue
            a = recover_cuts(first,x,y,at,bottom,kerf) if axis==0 else recover_cuts(first,x,y,right,at,kerf)
            if a is None:
                continue
            b = recover_cuts(second,at+kerf,y,right,bottom,kerf) if axis==0 else recover_cuts(second,x,at+kerf,right,bottom,kerf)
            if b is not None:
                return [dict(axis="xy"[axis], at=at/25.4), *a, *b]
    return None

with pymupdf.open(sys.argv[1]) as document:
    for page in document:
        page_text = page.get_text()
        legend = page_text.split("Qty", 1)[1].split("Job Layout", 1)[0]
        symbols = {int(symbol): (int(length), int(width), int(quantity))
                   for symbol, length, width, quantity in
                   re.findall(r"(\d+)\s+(\d+) mm\s+(\d+) mm\s+(\d+)", legend)}
        material = materials[page_text.splitlines()[0]]
        repeat = int(re.search(r"Occurrences :\s+(\d+)", page_text)[1])
        count = int(re.search(r"Sheet Panels :\s+(\d+)", page_text)[1])
        drawings = page.get_drawings()
        outlines = [item[1] for path in drawings for item in path["items"]
                    if item[0] == "re" and path["type"] == "s"
                    and abs(path["width"] - .57) < .01 and item[1].x0 > 180 and item[1].y0 > 145]
        if len(outlines) != count:
            raise ValueError(f"Page {page.number + 1}: {len(outlines)} outlines for {count} panels")
        dashed = [path["rect"] for path in drawings if path.get("dashes", "[] 0") != "[] 0"]
        origin_x = min(r.y0 for r in outlines)
        origin_y = min(r.x0 for r in outlines)
        # The reference report prints the 2440 x 1220 stock at this vector scale.
        scale = 0.24672
        parts = []
        boxes = []
        numbers = []
        numeric_words = [word for word in page.get_text("words") if word[4].isdigit()]
        for r in outlines:
            width, length = round(r.width / scale), round(r.height / scale)
            printed_numbers = [int(word[4]) for word in numeric_words
                               if r.contains(pymupdf.Point((word[0] + word[2]) / 2, (word[1] + word[3]) / 2))]
            symbol = printed_numbers[-1] if printed_numbers else None
            if symbol not in symbols or sorted(symbols[symbol][:2]) != sorted((length, width)):
                raise ValueError(f"Page {page.number+1}: could not verify the printed symbol for {length} x {width} mm")
            numbers.append(symbol)
            left, right = (any(abs(s.x0 - x) < .04 and abs(s.x1 - x) < .04
                               and abs(s.y0-r.y0) < .04 and abs(s.y1-r.y1) < .04 for s in dashed)
                           for x in (r.x0+2.74, r.x1-2.74))
            top, bottom = (any(abs(s.y0 - y) < .04 and abs(s.y1 - y) < .04
                               and abs(s.x0-r.x0) < .04 and abs(s.x1-r.x1) < .04 for s in dashed)
                           for y in (r.y0+2.74, r.y1-2.74))
            candidates = [(False, (material["id"], length, width, (left,right,top,bottom)))]
            if not material["hasGrain"]:
                candidates.extend((True,(material["id"], width, length, mask))
                                  for mask in [(top,bottom,right,left),(bottom,top,left,right)])
            match = next(((rot,key) for rot,key in candidates if len(inventory.get(key,[])) >= repeat),None)
            if match is None:
                # The printed repeat group can show one edging variant for a
                # position shared by equal-size panels. Keep the job's edging.
                match = next(((rot, k) for rot, key in candidates for k in inventory
                              if k[:3] == key[:3] and len(inventory[k]) >= repeat), None)
                if match is None:
                    raise ValueError(f"Page {page.number + 1}: unmatched {candidates}")
                print(f"Page {page.number + 1}: retained job edging for {length} x {width} mm")
            rotated,key = match
            ids = inventory[key][:repeat]
            del inventory[key][:repeat]
            x = round((r.y0-origin_x)/scale*2)/2 + material["trimLeft"]*25.4
            y = round((r.x0-origin_y)/scale*2)/2 + material["trimTop"]*25.4
            parts.append(dict(x=x/25.4, y=y/25.4, rotated=rotated, panelIds=ids, symbol=symbol))
            boxes.append((x,y,length,width))
        if collections.Counter(numbers) != {symbol: row[2] for symbol, row in symbols.items()}:
            raise ValueError(f"Page {page.number+1}: printed symbols and cutting list quantities differ")
        cuts = recover_cuts(boxes, material["trimLeft"]*25.4, material["trimTop"]*25.4,
                            (material["length"]-material["trimRight"])*25.4,
                            (material["width"]-material["trimBottom"])*25.4, material["kerf"]*25.4)
        if cuts is None:
            raise ValueError(f"Page {page.number+1}: could not recover a guillotine sequence")
        layouts.append(dict(materialId=material["id"], repeatCount=repeat, parts=parts, cuts=cuts))

if any(inventory.values()):
    raise ValueError("Unmatched job panels remain")
job["settings"]["referenceLayouts"] = layouts
pathlib.Path(sys.argv[3]).write_text(json.dumps(job, indent=2),encoding="utf-8")
print(len(layouts), sum(s["repeatCount"] for s in layouts), sum(len(s["parts"])*s["repeatCount"] for s in layouts))
