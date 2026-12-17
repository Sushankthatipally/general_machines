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
| 16 | Deploy on the existing small EC2 behind the shared Caddy, with an nginx rate limiter, through GitHub Actions and AWS SSM (OIDC, no stored keys) | Reuses a server already paid for; no open SSH for CI; per-IP limits protect the chat. | A dedicated instance or a managed host. |
| 17 | Satellite view uses Esri World Imagery with attribution | The only free, key-less imagery sharp enough for a 45 m plot; Esri's terms are unclear for use without an ArcGIS account, so it is fine for a low-traffic demo but would need a licensed source for real use. | Licensed imagery (MapTiler or Esri account). |
| 18 | Default condo unit mix: studio 28, 1-bed 35, 2-bed 60 sqm at 30/50/20 by count, 75% sellable | Gives a realistic unit count for parking and the EIA flag; editable. | Let users set their own mix in the UI. |
| 19 | Envelope drawn in 1 m steps up to where a road height plane can start, 2 m above; each step uses the smallest plate in its band | Keeps recompute under 30 ms on corner plots; the drawing can only be more cautious, and designs still clip to the exact plate at every floor. | |
| 20 | Plot state lives in the URL (?p=...) | Share links, reload safety, the AR model route and the QR code all use the same code. | |
| 15 | Building-law rules marked "secondary" confidence | Checked only against a consolidated third-party copy; the official PDFs would not read. | Check against the Royal Gazette originals. |
| 21 | Hotel, serviced apartment and mixed-use use the 30% residential open space basis; office keeps 10% | MR55's residential building covers temporary stays, so 30% is the safe reading for a hotel. | Confirm with a Bangkok architect. |
| 22 | Hotel capped at 50 rooms on a road under 16 m (Gazette clause 15 (8)); rooms = floor area x 0.65 / 32 sqm | The cap becomes the binding floor area cap. The 500 m station exception is not checked, as for offices. | Check the station exception from the rail data. |
| 23 | Mixed-use = 2 retail floors plus condo above; shops capped by clause 15 (11) (5,000 sqm under 16 m, 10,000 sqm 16 to 30 m) | Condo rules apply to the whole building, the cautious reading. | Let users set the number of shop floors. |
| 24 | Floor to floor: condo 3.2, serviced apartment 3.2, hotel 3.3, mixed-use 3.4, office 3.6 m | Typical Bangkok values. | Editable in Assumptions. |
| 25 | Static build files are not rate limited; pages 80 burst, chat 6 a minute | One page load fetches 20+ hashed files; limiting them broke page loads behind shared IPs. | |
| 26 | Station exception (Gazette clause 15 (8), (11), (12)): within 500 m of a station, measured in a straight line from the plot centre to open stations | Lifts the hotel 50 room cap and the office and shop road tiers; office stays capped at 10,000 sqm. Station list is a checked copy of public/data/stations.geojson so the engine stays synchronous. | Measure from the nearest plot edge and use station entrances. |
