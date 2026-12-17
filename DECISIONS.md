# Decisions

One line per judgment call: the decision, why, and what I would change with more time.

| # | Decision | Why | With more time |
|---|---|---|---|
| 1 | Zone ย.8 (high-density residential) under the 2013 Bangkok City Plan | Condos are its intended use; its numbers are confirmed in the Gazette text (clause 15). The 4th-revision plan is not in force yet. | Add more zones and the draft plan as a toggle. |
| 2 | Where national rules (Ministerial Regulations 33 and 55) and the Bangkok building ordinance differ, apply the stricter and show both | No source says which wins for a pass/fail tool; stricter is the safe reading. | Get a Thai architect to confirm each overlap. |
| 3 | Two envelope regimes: low-rise (under 23 m) and high-rise (6 m clear of every boundary from the ground up) | MR33 clause 4 applies to the whole high-rise building, not just the part above 23 m. | |
| 4 | Road rules measured to the road line, not to the plot edge segment | The law measures height against the distance to the far side of the road; segment buffers under-restrict odd plots. | Use real road centrelines everywhere. |
| 5 | Road width means legal right-of-way including footpaths | The rules use เขตทาง; OSM widths are kerb to kerb, so estimates add a footpath allowance and the user can override. | Pull official right-of-way widths. |
| 6 | Open space: 50% permeable applies to the required open space | The Gazette says "of the open space" without saying which; required is the conservative reading. | |
| 7 | Condo unit count from 35 sqm average and 75% net-to-gross (editable) | Parking and EIA checks need a unit count; massings have no layouts. | Let users enter a unit mix. |
| 8 | Envelope rendered as stacked slices first, smooth 3D later | Slices handle concave plots that split into pieces, and avoid depth-sorting bugs. | |
| 9 | Basemap buildings city-wide, better heights only in the demo area | Free tiles have footprints everywhere but few heights in Bangkok. | Add satellite-derived heights city-wide. |
| 10 | Demo area: Phaya Thai / Samsen Nai (about 63% official ย.8 land) | Picked by scanning the official ย.8 polygons for the best mapped, condo-heavy 2 x 2 km box; the first pick (Ratchada) had no ย.8 land. | |
| 11 | Official ย.8 boundaries fetched once from the BMA zoning server through a temporary Thai-IP proxy | The server refuses non-Thai connections; no mirror exists. | |
| 12 | Outside the demo data, road width is estimated from road class (motorway 40, trunk and primary 30, secondary 20, tertiary 16, minor 10, service 6 m), labelled and editable | Basemap roads carry only a class; no open source has right-of-way widths. | Official right-of-way data. |
| 13 | Side setback uses the whole building's height or storeys (3 m once over 9 m or 3+ storeys), the stricter reading of MR55 clause 50 and Bangkok clause 54 | Bangkok says "floor or height"; stricter is safer for a pass/fail tool. | |
| 14 | If the frontage test fails, low-rise designs stay under 10,000 sqm so the very-large-building rules never apply | Those rules need the same frontage the plot lacks. | |
| 15 | Building-law rules marked "secondary" confidence | Checked only against a consolidated third-party copy; the official PDFs would not read. | Check against the Royal Gazette originals. |
