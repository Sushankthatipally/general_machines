# Competitors and customer voice (2026-12-17)

Method: web search only. Pricing figures come from search snippets and often conflict; treat as unverified. Direct Reddit threads were not found (searched twice); customer voice below is from review sites, vendor-neutral roundups and a research paper. Do not present it as Reddit sentiment.

## 1. Competitors

| Product | For | Core | UI | Price | Notably good |
|---|---|---|---|---|---|
| TestFit | US developers, architects | Generates unit and parking layouts against zoning inputs (setbacks, FAR, height, unit mix) | Draw site, tweak sliders, live 3D and numbers update | Urban Planner about $100/mo, Data Maps $250/mo, Site Solver $8k to $15k/yr (conflicting) ([pricing](https://testfit.io/pricing), [Capterra](https://www.capterra.com/p/232707/TestFit/)) | Real-time feel, unit counts, cost model |
| Archistar | AU, UK, US planners, developers | Zoning, overlays, flood, heritage, generative envelopes, quick estimate, static feasibility | Pick a parcel, get 3D envelope options and a report | From about AUD 95/mo, tiers up to AUD 595 ([pricing](https://archistar.ai/pricing/), [Techreviewer](https://techreviewer.co/products/archistar)) | Data sourced from government documents; per-building-type rules |
| Giraffe | Developers, architects, planners | Web feasibility on live map layers, any data source | Map first, layers, draw sites, simple 3D | Free, $20/mo, Business $40/user/mo ([comparison](https://www.aecplustech.com/tools/compare/testfit,autodesk-forma,giraffe-technology)) | Cheap, fast, map-native |
| Autodesk Forma | Architects, planners | Site design, solar, wind, noise, microclimate, embodied carbon | Rich 3D context, analysis overlays | Reported about $250/user/mo (unverified) | Environmental analysis; Autodesk ecosystem |
| Deepblocks | US developers, investors | Parcel screening, underwriting | Map plus pro forma | Not found | Finance angle |
| Zoneomics | US brokers, lenders | Zoning search, briefs, API; ALTA zoning reports | Search by address, report | Essentials $92/mo, Advanced $279/mo ([pricing](https://www.zoneomics.com/pricing)) | Packaged reports and API |
| Gridics | Cities, developers | Zoning rules engine to parcel-level data, API | Map plus reports | Contact sales ([plans](https://developer.gridics.com/plans)) | Rules as structured data |
| Envelope (NYC) | NYC developers | 3D zoning envelope for lots | Map of lots with max area, height, shape | Not found | Zoning resolution turned into code, instant envelope ([Bisnow](https://www.bisnow.com/news/national/technology/new-startup-helps-builders-scope-out-development-sites-in-real-time-84468)) |
| Esri CityEngine, Snaptrude | Planners, architects | Rule-based envelopes, BIM | Desktop or heavy web | Paid | Rule scripting ([Esri](https://doc.esri.com/en/urban/latest/help/help-zoning-envelopes.html)) |

Thailand: the search found no tool that computes FAR, OSR, setbacks or the ย.8 rules into a 3D envelope. Closest are land-use lookups: [Landuse Plan](https://apps.apple.com/th/app/landuse-plan/id1573524031) (permitted uses and building control; Thai reviews mention outages and hard plot finding), DOODIN (plots, measuring, listings, no zoning), [CondoMaps](https://apps.apple.com/th/app/condomaps/id6446677182) (condo search only) and the BMA 3D city plan map ([Nation, 2021](https://www.nationthailand.com/business/property/40067261)). Consultants such as [Cushman & Wakefield](https://www.cushmanwakefield.com/th-th/thailand/insights/how-zoning-changes-can-reprice-your-property) explain that zone colour sets uses, FAR and height. The 4th Bangkok plan revision is in public notice and may take effect around mid-2027 ([Nation](https://www.nationthailand.com/news/general/40062056)). I found no Bangkok GitHub project. This is an open niche.

## 2. Customer voice

- TestFit on G2 is 4.3/5 from about 22 reviews. Complaints: bugs and crashes, a learning curve, "modeling can still be tricky and cumbersome", output "cannot be personalized", export issues, missing features ([G2](https://www.g2.com/products/testfit/reviews), [Capterra](https://www.capterra.com/p/232707/TestFit/)). Praise: speed, ease of use, live updates.
- Zoning data is often an add-on or assumed: one roundup notes some tools assume setbacks, height and coverage from local practice, or sell zoning data separately ($150/mo) ([MeltFlex](https://www.meltflexai.com/blog/real-estate-development-software)).
- Early compliance checking "remains largely manual" and designers "estimate setbacks or floor-area ratios through approximations"; Solibri-style checkers only run after a detailed BIM exists, when form is already locked ([CAADRIA 2026 paper](https://papers.cumincad.org/data/works/att/caadria2026_392.pdf)).
- Zoning research is "one of the slowest, most error-prone steps" in pre-development ([Snaptrude roundup](https://www.snaptrude.com/blog/the-6-best-zoning-and-code-compliance-software-tools-for-architects-in-2026)).
- Sloped or irregular sites take hours by hand ([Zonely](https://blog.zonely.co.za/posts/2026-06-02-automating-3d-zoning-envelopes-cape-town-architects)).
- Developers still live in Excel and stitch a stack together ([MeltFlex](https://www.meltflexai.com/blog/real-estate-development-software)).
- Vendor claim, not independent: 15+ hours saved per feasibility study ([TestFit ROI report](https://support.testfit.io/hubfs/MKT%20-%20Marketing/MKT%20-%20eBook/2026%20TestFit%20ROI%20Report.pdf)).

Themes: trust in the rules (which clause, which source), speed, local rules, customisable and exportable output, cost.

## 3. Gap analysis

Ranked by value to a Bangkok developer and demo visibility.

| # | Feature | Who has it | Call | Why |
|---|---|---|---|---|
| 1 | Every rule shown with source (clause, law, year) and pass/fail per design | Archistar partly; most hide it | BUILD NOW | Top complaint is trust. Our core differentiator. Local rules nobody serves |
| 2 | Live 3D legal envelope among real buildings, updates as inputs change | TestFit, Forma | BUILD NOW | Main demo moment |
| 3 | Compare designs table (GFA, FAR, OSR, height, floors, checks passed) | TestFit | BUILD NOW | Cheap, high visibility |
| 4 | Address / place search, fly-to | All | BUILD NOW | Small, expected |
| 5 | Save/share link (plot and inputs in URL) | Giraffe | BUILD NOW | URL state only, no backend |
| 6 | "Why" panel: Gemini chat explains a failed rule and suggests a fix, grounded in our rules JSON | Nobody | BUILD NOW | Novel, cheap on our stack. Must cite the rule id, never invent |
| 7 | PDF or print one-pager (envelope image, checklist, assumptions) | Archistar, Zoneomics | BUILD NOW | Developers forward reports. Print CSS is enough |
| 8 | Assumptions and confidence panel (data date, 2013 plan vs 2027 draft warning, "verify with BMA") | Nobody | BUILD NOW | Answers the trust theme. Text only |
| 9 | Sellable area and unit mix (efficiency factor, unit sizes) | TestFit | IF TIME | Simple math, needs assumptions to defend |
| 10 | Sun and shadow for a chosen date | Forma | IF TIME | three.js light plus date slider, looks great, not a legal rule |
| 11 | Parcel snapping to cadastre | Archistar, Giraffe | SKIP | No open Thai parcel data. Hand-drawn plot is fine |
| 12 | Rough cost and land residual pro forma | TestFit, Deepblocks | SKIP | Needs unsourced Bangkok cost data |
| 13 | Export IFC, DXF, glTF | TestFit, Forma | IF TIME | glTF export from three.js is quick |
| 14 | Accounts, teams, projects | All | SKIP | Not needed to judge the build |
| 15 | Flood, heritage, utilities overlays | Archistar | SKIP | No clean data in time |

Positioning for the write-up: the only browser tool that turns Bangkok zoning and building rules into a sourced, checkable 3D envelope in seconds, with designs that are tested rather than guessed.
