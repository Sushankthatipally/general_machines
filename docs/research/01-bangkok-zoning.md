# Bangkok zoning (research agent report)

Raw report from a research subagent on 2026-12-17. Not yet verified line by line; see DECISIONS.md for what was checked.

I've finished the research, but I couldn't read the binding law text, so check the key rules for ย.8 before relying on them. WebFetch gets no text out of the Royal Gazette PDF (`mr56-bma.pdf`). The FAR/OSR numbers below come from secondary sources, which agree with each other. I did not create, edit or delete any files, ran no git, opened no browser and published nothing.

## 1. Plan in force and status of the 4th revision

- **In force:** the 2013 plan, กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. 2556. It was published in the Royal Gazette (ราชกิจจานุเบกษา), vol. 130, part 41 ก, on 16 May 2013. https://asa.or.th/laws/news20130517/ (High confidence)
- **4th revision (ปรับปรุงครั้งที่ 4):** not in force.
  - The Bangkok planning committee approved the draft on 9 Apr 2026.
  - The 90-day public notice ran 10 Aug to 9 Nov 2026 and drew about 5,000 petitions. The plan is at step 11 of 18. https://plan4bangkok.com/process/ and https://www.nationthailand.com/business/property/40073336 (High)
  - It will be issued as a BMA ordinance (ข้อบัญญัติกรุงเทพมหานคร), not a ministerial regulation.
  - The Thailand Consumers Council (สภาองค์กรของผู้บริโภค) filed suit at the Administrative Court on 20 Feb 2026. https://www.tcc.or.th/200269_bkk-plan-sue_news/ (Medium)
  - **Conflict:** Nation says it takes effect late 2027; Wikipedia and some Thai outlets say mid-2027.
- **Not verified:** ASA lists a file `bb69-bma.pdf` ("ข้อบัญญัติ…2569") and says it amends the 2556 plan. WebFetch could not read it. It may only be the draft ordinance. Someone should open it.

## 2. Zones, colours, FAR and OSR (2556 plan)

Source: https://www.andersonlandspecialist.com/guide/far-osr. The residential and commercial values match https://thaipropertymentor.com/archives/36461. (Medium-High: two secondary sources agree, but I did not check against the Gazette.)

| Zone | Colour | Max FAR | Min OSR |
|---|---|---|---|
| ย.1 / ย.2 / ย.3 / ย.4 | Yellow | 1 / 1.5 / 2.5 / 3 | 40 / 20 / 12.5 / 10% |
| ย.5 / ย.6 / ย.7 | Orange | 4 / 4.5 / 5 | 7.5 / 6.5 / 6% |
| **ย.8** / ย.9 / ย.10 | Brown | **6** / 7 / 8 | **5** / 4.5 / 4% |
| พ.1 / พ.2 / **พ.3** / พ.4 / พ.5 | Red | 5 / 6 / **7** / 8 / 10 | 6 / 5 / **4.5** / 4 / 3% |
| อ.1 / อ.2 | Purple | 2 / 1.5 | 15 / 20% |
| อ.3 | Light purple (เม็ดมะปราง) | 1 | 40% |
| ก.1 / ก.2 / ก.3 | White, green diagonal stripes | 0.5 / 1 / 0.5 | 100 / 40 / 100% |
| ก.4 / ก.5 | Green | 1 / 1 | 40% |
| ศ.1 / ศ.2 | Light brown | 3 / 4 | 10 / 7.5% |
| ส | Blue (government and public use) | not given | not given |

**How OSR works:** อัตราส่วนของที่ว่างต่อพื้นที่อาคารรวม is open space divided by total floor area (not land area). So required open space = floor area × OSR.
- At least 50% of that open space must be permeable ground for planting: "พื้นที่น้ำซึมผ่านได้เพื่อปลูกต้นไม้ไม่น้อยกว่าร้อยละ 50 ของพื้นที่ว่าง". https://www.posttoday.com/politics/225562 and the ASA page above (High)
- Something I noticed in the numbers: FAR × OSR comes to about 30% of the plot in most zones (ย.8: 6 × 5% = 30%). That equals the 30% open-space rule for residential buildings under the Building Control rules (section 3).

## 3. Allowed uses and road-width conditions

**ย.8:** housing in the inner city. Sources say condos are allowed, and up to 10% of each ย.8 area may go to other uses (Spring News, and the 2549 version of the same clause). The ย.8 clause is reportedly ข้อ 15 of the 2556 plan. https://www.springnews.co.th/news/hot-issue/846766 (Medium)

**พ.3:** a city-level commercial centre; housing is allowed. (Slideshare summary of the plan, Medium)

**Road-width conditions in the plan:**
- The 2556 plan moved from building types to floor-area bands (1,000 / 2,000 / 5,000 / 10,000 sqm and over).
- Road-width tiers changed from 10/16/30 m to 12/16/30 m. 10 m was kept for อาคารอยู่อาศัยรวม of 2,000–10,000 sqm in ย.4. (ASA and Post Today, Medium-High)
- In ย.5–ย.7, a condo over 10,000 sqm must be on a road with a right-of-way (เขตทาง) of at least 30 m, or within 500 m of a transit station. The 500 m is measured from the platform edge ("วัดจากแนวเขตชานชาลาสถานี"). (Spring News, Sansiri, ASA; High)
- A plot can also qualify if it is 200 / 300 / 500 m from a road of 10–12 / 16 / 30 m, connected by a road of 8 / 12 / 16 m. These numbers are from a summary deck whose table headers were garbled. https://www.slideshare.net/slideshow/bangkok-masterplan/251229373 (Low-Medium)

**Not verified (most important gap):** whether ย.8 has its own size cap or road condition for condos. No source I could read states one. Secondary sources imply condos of any size are allowed. Before we build, someone should check ข้อ 15 in the Gazette text.

**Building Control rules that apply in every zone:**
- **Ministerial Regulation No. 33 (กฎกระทรวงฉบับที่ 33, 2535)** covers high-rise buildings (อาคารสูง, 23 m or taller) and very large buildings (อาคารขนาดใหญ่พิเศษ, 10,000 sqm or more):
  - Up to 30,000 sqm: one side of the plot at least 12 m long, fronting a public road at least 10 m wide.
  - Over 30,000 sqm: the road must be at least 18 m wide.
  - 6 m clear from all plot boundaries and a 6 m fire lane.
  - Absolute FAR cap of 10.
  - Open space of at least 30% of the plot for residential buildings.
  - https://lawplayer.com/th/act/pythainlp_8663640b2f6f8998 and https://www.checkraka.com/condo/article/127342/ (High)
- **Ministerial Regulation No. 55, clause 41 (road setback):** under 10 m road, 6 m from the road centreline; 10–20 m road, 1/10 of the road width; over 20 m road, 2 m. (checkraka, High)

## 4. FAR bonuses (2556 plan)

There are five bonuses, with a combined cap of 20% (ไม่เกินร้อยละ 20). (Slideshare deck, thaipropertymentor 23016, Medium-High)

| Bonus | Size |
|---|---|
| Public open space or park | Extra floor area up to 5 × the space given. Only in ย.8–ย.10 and พ.2–พ.5 (ASA). |
| Public parking near listed rail stations | Up to 30 sqm of floor area per extra car space |
| Housing for low-income or existing residents | Up to 4 × the housing area |
| Rainwater storage | 5% bonus base rate (see conflict below) |
| Energy-certified building | 5 / 10 / 15 / 20% by certification level |

**Conflicts between sources:**
- Rainwater storage: 1 m³ per 50 sqm of land (slideshare) versus 1 m³ per 20 sqm (thaipropertymentor).
- Parking bonus: within 500 m of stations versus within 200 m of 22 stations.
- thaipropertymentor lists the open-space bonus zones as "ย.11–ย.15, พ.4–พ.8". Those look like the draft plan's zone numbers, not the 2556 ones.

## 5. Recommended zone: ย.8 (brown, high-density residential)

Why ย.8:
- Condos are its intended use.
- Its numbers are the best attested of any zone.
- The open-space bonus is available there.
- It is common in condo areas (Khlong San, Ratchada, Phahonyothin).

พ.3 adds commercial rules that a condo doesn't need.

Numbers:
- FAR 6:1, or up to 7.2 with the full 20% bonus.
- OSR 5% of floor area, at least half of it permeable.
- Building Control (Reg. 33): 12 m frontage on a road at least 10 m wide (18 m if over 30,000 sqm), 6 m setbacks, FAR cap of 10, 30% open space.

Worked example for a 1 rai (1,600 sqm) plot:
- Maximum floor area: 1,600 × 6 = 9,600 sqm.
- Required open space: 9,600 × 5% = 480 sqm, so the footprint can be at most 1,120 sqm (70%). This matches the 30% Building Control rule exactly.
- At least 240 sqm of the open space must be permeable.

## 6. Open data for zone boundaries

- **BMA ArcGIS server:** https://cpudgiapp.bangkok.go.th/arcgis/rest/services, layer `GI_Platform/BMAGI_Planing/MapServer/1`, with fields `LUP_SUBZON`, `LUP_FAR` and `LUP_OSR`. This comes from a GitHub README (jayeshrajani/PlotPilot). Another project reports about 607 zone polygons from it.
  - My direct requests failed (connection reset), possibly because the server blocks non-Thai traffic. The licence is not stated. (Medium)
- **No official GeoJSON or shapefile download found.**
  - The BMA district map pages on webportal.bangkok.go.th returned 403 Forbidden.
  - ASA hosts only a JPG map key.
  - The draft plan's maps are on plan4bangkok.com and bmaplanning.bangkok.go.th.

## Not verified

- The Gazette text for ย.8 (ข้อ 15) and the FAR bonus clauses (one GitHub project cites clauses 53–55).
- The ArcGIS layer schema.
- The contents of `bb69-bma.pdf`.

Several GitHub tools built for this same task disagree on OSR clauses (one says 6%, another 7.5%). Don't use them as sources.

**Suggested next step (needs your approval):** turning the Gazette PDF WebFetch already saved into readable text would mean installing a PDF tool (poppler) or running a local script. That goes beyond the read-only rules I was given, so I didn't do it. File: `/Users/sushank/.claude/projects/-Users-sushank-general-machines/d3a48363-a0b5-44d8-bd89-afa19cd4fa9e/tool-results/webfetch-1797500695279-y9z1g9.pdf`