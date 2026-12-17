# Thai building control rules (research agent report)

Raw report from a research subagent on 2026-12-17. Not yet verified line by line; see DECISIONS.md for what was checked.

I've researched rules for eight of your topics. Most core numbers are verified at medium-high confidence, but a few could not be pinned down, listed at the end. The best consolidated texts, the Association of Siamese Architects (ASA) PDFs, came back unreadable through web fetch. So most quotes come from lawplayer.com, a third-party copy of the official texts, cross-checked with ASA and other summaries. All Thai quotes are short excerpts, so check them against the Royal Gazette (ราชกิจจานุเบกษา) or searchlaw.ocs.go.th before release.

**Sources used**
- [MR55] กฎกระทรวง ฉบับที่ 55 (พ.ศ. 2543): https://lawplayer.com/th/act/pythainlp_0eaea6d852477b7f
- [MR33] กฎกระทรวง ฉบับที่ 33 (พ.ศ. 2535) as amended by ฉบับที่ 50 (พ.ศ. 2540): https://lawplayer.com/th/act/pythainlp_8663640b2f6f8998. The original 1992 text is at https://lawplayer.com/th/act/pythainlp_7e669ae6954267e6
- [BKK] ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. 2544 (Bangkok's own building ordinance): https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1
- [MR7] กฎกระทรวง ฉบับที่ 7 (พ.ศ. 2517): https://lawplayer.com/th/act/pythainlp_d173e398b4bf2a21

**Bangkok has two layers.** A Bangkok plot falls under both the ministerial regulations (MR55/MR33) and the Bangkok ordinance (BKK). They mostly match but differ in places. A pass/fail tool should apply the stricter of the two for each check. That is my working assumption, not a rule I found stated.

---

### 1. Front setback from a public road (ร่นแนวอาคาร)
Source: MR55 ข้อ 41 and BKK ข้อ 50. Confidence: high.

- **R1.1** Any building on a road under 6 m wide: the wall must be at least 3 m from the road centreline (กึ่งกลางถนนสาธารณะ).
- **R1.2** These building types are covered by the stricter tiers below:
  - buildings over 2 storeys or over 8 m (สูงเกินสองชั้นหรือเกิน 8 เมตร);
  - shophouses and row houses (ห้องแถว/ตึกแถว), commercial buildings, factories, public buildings, warehouses and signs;
  - large buildings (BKK).
  
  A condo is always covered. The tiers are:
  - road under 10 m: at least 6 m from the centreline;
  - road 10–20 m: at least 1/10 of the road width, measured from the road boundary (เขตถนน);
  - road over 20 m: at least 2 m from the road boundary.
- **R1.3** BKK exempts residential buildings of 3 storeys or less, or 10 m or less, with 1,000 sqm or less. A condo will not qualify.
- **How to measure:** from the outermost wall or column line. Awnings (กันสาด) and eaves do not count (DPT FAQ: http://oldoffice.dpt.go.th/faq/index.php/2019-06-05-03-34-33/26-55-2543-41). Confidence: medium.
- **Not verified:** whether MR55 also covers buildings with any floor over 300 sqm or a total over 1,000 sqm.
- **Also check:** for buildings of 23 m or more, R4.4 (6 m from the road) usually controls.

### 2. Height limited by road width (the "2H" rule)
Source: MR55 ข้อ 44 and BKK ข้อ 49. Confidence: high.

- **R2.1** At every point, building height must not exceed 2× the horizontal distance (ระยะราบ). That distance runs from the point, perpendicular, to the far boundary of the nearest public road ("ต้องไม่เกินสองเท่าของระยะราบ"). So H ≤ 2 × (setback + road width). This produces a sloped plane, so test each point.
- **R2.2 Two roads** (MR55 ข้อ 45–46): if two roads of different widths are 60 m or less apart, the wider road may be used. This needs frontage of 60 m or less on the wider road. On a corner plot, the length along the narrower road must be 60 m or less.
- **R2.3 BKK only:** if the plot is on or within 100 m of a road at least 80 m wide, with access at least 12 m wide, the widest road may be used.
- **How height is measured:** from the ground level at the site to the roof-deck floor (พื้นดาดฟ้า). For gable or hip roofs (ทรงจั่ว/ปั้นหยา), measure to the top of the highest wall (MR33/MR55 ข้อ 1).

### 3. Side and rear boundaries (ระยะห่างจากแนวเขตที่ดิน)
Source: MR55 ข้อ 50 and BKK ข้อ 54. Confidence: high.

- **R3.1** A wall with windows, doors, vents, light openings or a balcony, height 9 m or less: at least 2 m from the boundary. BKK words this as "floors 1–2 or 9 m or less".
- **R3.2** The same wall, over 9 m and under 23 m: at least 3 m. BKK words this as "floor 3 and up or over 9 m".
- **R3.3** A solid wall with no openings may be closer, but at least 0.5 m. It may sit on the boundary only if the building is 15 m or less, the neighbour consents in writing, and the roof on that side has a solid parapet at least 1.80 m high.
- **R3.4** At 23 m or more, use R4.4: 6 m.
- **R3.5 BKK ข้อ 55:** open space on all sides of at least 1 m for buildings 15 m or less, and 2 m for buildings over 15 m.
- **R3.6 Buildings on the same plot** (MR55 ข้อ 48): at least 4 m apart if 9 m or less, and at least 6 m apart if 9 m to under 23 m.

### 4. High-rise and very large buildings
Source: MR33 as amended by ฉบับที่ 50. Confidence: high.

- **R4.1 Definitions:**
  - high-rise (อาคารสูง): height of 23.00 m or more;
  - very large building (อาคารขนาดใหญ่พิเศษ): 10,000 sqm or more in total, or on any one floor, of one building.
- **R4.2 Frontage (ข้อ 2)**, total floor area 30,000 sqm or less:
  - one side of the plot at least 12.00 m long;
  - fronting a public road with a right-of-way (เขตทาง) of at least 10.00 m;
  - that road must connect to another public road at least 10.00 m wide;
  - the 12 m strip must stay clear all the way to the building for fire trucks.
  
  Over 30,000 sqm: both roads must be at least 18.00 m wide.
- **R4.3 Fire access (ข้อ 3):** an uncovered road with a traffic surface at least 6.00 m wide around the building.
  - **Conflict between versions:** the 1992 original says "a road or open space at least 6.00 m". Use the amended wording.
- **R4.4 Boundary distance (ข้อ 4):** the outermost part of the building, above or below ground but excluding foundations, at least 6.00 m from other people's land and from public roads.
- **R4.5 FAR (ข้อ 5):** total floor area of 10:1 or less of the land area.
- **R4.6 Open space (ข้อ 6):** residential at least 30% of land area; other uses at least 10%.

### 5. Open space (ที่ว่าง)
Confidence: high on the numbers.

- **Conflict on the base of the 30%:**
  - MR55 ข้อ 33(1): residential buildings and multi-family residential buildings (อาคารอยู่อาศัยรวม) need open space of at least 30% of the largest single floor ("ของพื้นที่ชั้นใดชั้นหนึ่งที่มากที่สุดของอาคาร"). Non-residential is 10%.
  - BKK ข้อ 52(1) and MR33 ข้อ 6 instead give 30% of the land area ("ของพื้นที่ที่ดิน").
  - Check both.
- **What counts as open space:** no roof or structure overhead. It may hold structures up to 1.20 m high, pools, ponds or open parking.

### 6. EIA threshold
Confidence: medium. All sources are secondary, and I did not reach the environment ministry's notice itself. The DPT page timed out.

- **R6.1** An EIA report is required for a multi-family residential building (อาคารอยู่อาศัยรวม) with 80 or more rooms, OR 4,000 sqm or more of usable area (พื้นที่ใช้สอย). This falls under the Environment Act (พ.ร.บ.ส่งเสริมและรักษาคุณภาพสิ่งแวดล้อมแห่งชาติ) as amended in 2561, มาตรา 48.
- Sources: https://www.thelivingos.com/eia-registration-for-condos-households/ and https://www.too-architects.com/th/ideas/eia-and-buildings-required-to-prepare-an-environmental-impact-assessment-report

### 7. Parking
Source: MR7 and BKK ข้อ 83–84.

- **R7.1** Parking applies to a condo (อาคารชุด) whose units are each 60 sqm or more ("พื้นที่แต่ละครอบครัวตั้งแต่ ๖๐ ตารางเมตรขึ้นไป"). Confidence: high.
- **R7.2** In Bangkok, at least 1 space per unit ("๑ คันต่อ ๑ ครอบครัว"; BKK ข้อ 84(3) "๑ คัน ต่อ ๑ ห้องชุด"). Outside Bangkok it is 1 per 2 units. Confidence: high.
- **R7.3** A "large building" (อาคารขนาดใหญ่) needs the greater of the per-use total or 1 space per 120 sqm in Bangkok. A large building is 15 m or taller with over 1,000 sqm, or any floor over 2,000 sqm. Confidence: medium-high.
  - **Not verified:** whether R7.3 is how condos with units under 60 sqm end up needing parking.
- **Stall size conflict:** MR7 ข้օ 5 says at least 2.50 × 6.00 m. Secondary sources cite ฉบับที่ 41 (2537) as 2.40 × 5.00 m for perpendicular stalls. I could not verify ฉบับที่ 41 itself.

### 8. Special overlays in Bangkok
- **R8.1 Suvarnabhumi** (กฎกระทรวง 2547, covering Lat Krabang, Prawet and Bang Phli): zone 1 at most 12 m and 1,000 sqm; zone 2 at most 18 m; zone 3 at most 23 m. A 2020 BMA amendment carved out zones 4 and 5 for public-service buildings. Source: https://asa.or.th/laws/news20200623/. Confidence: medium. The zone 2 figure comes only from a 2005 ASA summary.
- **R8.2 Don Mueang air-safety zone** (Ministry of Transport notice of 2540): a 45 m limit is widely cited, with site-specific values such as 25 m. Height checks go to the Civil Aviation Authority (CAAT) under the Air Navigation Act (พ.ร.บ.การเดินอากาศ) มาตรา 59/1–59/2. Confidence: low. Treat this as "needs a CAAT check", not a fixed number.
- **R8.3 Rattanakosin and Thonburi riverside:** 16 m, measured from the nearest road or footpath to the highest point (BMA ordinances of 2530 and 2563). Confidence: medium. Phaya Thai / Victory Monument at 16 m and 24 m is unverified (one news source).
- **R8.4 Bangkok city plan (ผังเมืองรวม กทม. 2556):** sets FAR and open-space ratio by zone. These usually bind tighter than MR33's 10:1.
  - In the medium-density residential zones (ย.5–ย.7), residential over 10,000 sqm must be on a right-of-way of at least 30 m, or within 500 m of a mass-transit station. That is confirmed from the Gazette for the 2556 plan; I did not check other zones.
  - The 4th-revision draft was on public display from 10 Aug to 9 Nov 2569. Sources say it will take effect in 2570. Until then the 2556 plan applies. Confidence: medium.

### Not verified
- Exact text of the ฉบับที่ 41 parking amendment.
- Whether MR55 ข้อ 41's covered building types include an area trigger.
- The source text of the official EIA notice.
- Current Don Mueang and Suvarnabhumi aviation height surfaces.
- Bangkok ordinance amendments after 2544. The lawplayer page showed none, but it warns it may be out of date.

I did not create, edit or delete any files, ran no git, and published nothing. The only files written were automatic copies of three fetched PDFs, saved by the fetch tool into the session's tool-results folder.