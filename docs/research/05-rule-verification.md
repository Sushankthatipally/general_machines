# Rule verification (ย.8, Bangkok, condo)

Checked 2026-12-17. Primary Gazette text for the city plan is local (`sources/gazette/bkk-plan-2556.txt`). The Royal Gazette, Krisdika and ONEP PDFs would not read here (Krisdika certificate expired, PDF fonts garbled, opsmoac timed out). So all building-law clauses were read on **lawplayer.com, the last-resort source**. Its text is a consolidated copy, not the Gazette. Re-check against Krisdika before submission if time allows. Thai digits converted to Arabic.

## 1. MR55 (ฉบับที่ 55, 2543): VERIFIED
Source: https://lawplayer.com/th/act/pythainlp_0eaea6d852477b7f
- **ข้อ 41 setback.** "ให้ร่นแนวอาคารห่างจากกึ่งกลางถนนสาธารณะอย่างน้อย 6 เมตร" for road under 10 m. Road 10 to 20 m: "อย่างน้อย 1 ใน 10 ของความกว้างของถนนสาธารณะ" from the road boundary. Road over 20 m: 2 m from the road boundary. Road under 6 m: 3 m from the centreline. **Covered types** are "สูงเกินสองชั้นหรือเกิน 8 เมตร", shophouses, commercial, public buildings and others. A condo is covered because of its height, not by name. The report's "a condo is always covered" is loose but harmless.
- **ข้อ 44 height.** "ความสูงของอาคารไม่ว่าจากจุดหนึ่งจุดใด ต้องไม่เกินสองเท่าของระยะราบ วัดจากจุดนั้นไปตั้งฉากกับแนวเขตด้านตรงข้ามของถนนสาธารณะที่อยู่ใกล้อาคารนั้นที่สุด". So H ≤ 2 × (distance from the point to the far road boundary). KTD3's x ≥ H/2 − W, with x measured from the near boundary, is right.
- **ข้อ 50 side and rear.** Walls or balconies with windows, doors or vents: ≤ 9 m high, 2 m. Over 9 m and under 23 m, 3 m. Closer walls must be solid and at least 0.5 m away. They may touch the boundary only at 15 m or less, with a 1.80 m parapet and the neighbour's written consent. The 2 m / 3 m values apply **to walls with openings**. KTD3 should say so.
- **ข้อ 33 open space.** "(1) อาคารอยู่อาศัย และอาคารอยู่อาศัยรวม ต้องมีที่ว่างไม่น้อยกว่า 30 ใน 100 ส่วนของพื้นที่ชั้นใดชั้นหนึ่งที่มากที่สุดของอาคาร". The basis is **30% of the largest floor**, not of the plot.
- ฉบับที่ 61 (2550) only replaces ข้อ 48 (verified in its text: "ให้ยกเลิกความในข้อ 48"). It does not touch 33, 41, 44 or 50. Later amendments to those clauses were not found, but not exhaustively searched.

## 2. MR33 (ฉบับที่ 33, 2535, amended by ฉบับที่ 50, 2540): VERIFIED, one nuance
Source: https://lawplayer.com/th/act/pythainlp_8663640b2f6f8998 (amended text; ข้อ 2 to 6 footnoted as amended by ฉบับที่ 50)
- **ข้อ 1.** "อาคารสูง ... ความสูงตั้งแต่ 23.00 เมตรขึ้นไป", measured from the ground to the roof deck. Very large: 10,000 sqm or more in total or on one floor.
- **ข้อ 2 frontage.** Total area up to 30,000 sqm: "ด้านหนึ่งด้านใดของที่ดินนั้นยาวไม่น้อยกว่า 12.00 เมตร ติดถนนสาธารณะที่มีเขตทางกว้างไม่น้อยกว่า 10.00 เมตร". Over 30,000 sqm: 18.00 m road. **Nuance the plan misses:** the width is the right-of-way (เขตทาง), not the pavement, and the road must run continuously "จนไปเชื่อมต่อกับถนนสาธารณะอื่นที่มีเขตทางกว้างไม่น้อยกว่า 10.00 เมตร". The tool should ask for right-of-way width and flag the continuity check as manual.
- **ข้อ 4.** Outermost edge, above or below ground (foundations excluded), "ห่างจากเขตที่ดินของผู้อื่นหรือถนนสาธารณะไม่น้อยกว่า 6.00 เมตร". Basements count too.
- **ข้อ 5.** FAR "ไม่เกิน 10 ต่อ 1". The ย.8 cap of 6:1 governs.
- **ข้อ 6(1).** Residential: "ที่ว่างไม่น้อยกว่าร้อยละ 30 ของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร", so 30% of land.

## 3. Bangkok ordinance 2544: VERIFIED
Source: https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1
- **ข้อ 49** is the same 2H rule. Extra: if the plot is on or within 100 m of a road at least 80 m wide, with a 12 m access, the widest road sets the height.
- **ข้อ 50** has the same tiers as MR55 ข้อ 41, but exempts "อาคารอยู่อาศัยสูงไม่เกิน 3 ชั้นหรือไม่เกิน 10 เมตร และพื้นที่ไม่เกิน 1,000 ตารางเมตร". A condo does not qualify.
- **ข้อ 52(1)** residential open space is "30 ใน 100 ส่วนของพื้นที่ที่ดิน", **30% of land**, which is stricter than MR55's largest-floor basis. KTD2 is right.
- **ข้อ 54:** "ชั้น 2 ลงมาหรือสูงไม่เกิน 9 เมตร" is 2 m. "ชั้น 3 ขึ้นไปหรือสูงเกิน 9 เมตร" is 3 m. This is "or", so it is stricter than MR55 for a low-rise on tall floors.
- **ข้อ 55 (a difference the plan lacks):** clear space around the building of at least 1 m if up to 15 m, and 2 m if over 15 m. This puts a **1 m floor under the 0.5 m solid-wall option** in Bangkok. Houses up to 300 sqm are excepted.

## 4. Parking: VERIFIED, with a trigger
- **BKK ข้อ 83(3):** parking is required for "อาคารอยู่อาศัยรวมหรืออาคารชุด ที่มีพื้นที่ห้องชุดแต่ละห้องชุด ตั้งแต่ 60 ตารางเมตรขึ้นไป". **ข้อ 84(3):** "ให้มีที่จอดรถ 1 คัน ต่อ 1 ห้องชุด".
- **MR7 (2517), for contrast:** the same 60 sqm trigger (ข้อ 2(3)). The count is "1 คันต่อ 1 ครอบครัว" in one tier and "1 คันต่อ 2 ครอบครัว" in another. The Bangkok text is the stricter, and it is the one that applies.
- UNVERIFIED: how a mixed building with some units under 60 sqm is counted. The tool should default to 1 per unit and say so.

## 5. EIA: UNVERIFIED
- ONEP's page https://www.onep.go.th/eia/ says "อาคารที่มีห้องพักตั้งแต่ 80 ห้องขึ้นไป หรือโครงการที่มีพื้นที่ใช้สอยตั้งแต่ 4,000 ตารางเมตรขึ้นไป". It is a press article from 2021 and says "ห้องพัก". It ties the rule to the 2561 Act, มาตรา 48.
- The section only empowers the minister. The numbers sit in the notice dated 19 Nov 2561 (amended up to ฉบับที่ 7, 2566). Its annex PDFs would not decode, so the threshold is not confirmed against the notice. Show it as "likely, check" in the tool.

## 6. ย.8 ข้อ 15: NO condition on residential or road width
The ข้อ 15 prohibition list (1 to 31) has **no entry on อาคารอยู่อาศัยรวม or condos and no minimum road width for residential**. Road conditions appear only for other uses, for example hotel over 50 rooms needs a 16 m road or a station within 500 m (item 8). "อาคารอยู่อาศัยรวม" appears only in other zones' clauses (lines 262, 356, 482 and so on). The ย.8 section ends with: "(1) ... ไม่เกิน 6 : 1", "(2) ... ที่ว่างต่อพื้นที่อาคารรวมไม่น้อยกว่าร้อยละห้า ... พื้นที่น้ำซึมผ่านได้ ... ไม่น้อยกว่าร้อยละห้าสิบของพื้นที่ว่าง". A condo is allowed on any road in ย.8. Only MR33 (high-rise) limits it.

## AE1 and AE2 recomputed
- **AE1:** 40 × 40 = 1,600 sqm. FAR 6:1 gives 9,600. OSR 5% × 9,600 = 480. MR33 ข้อ 6 and BKK ข้อ 52: 30% × 1,600 = 480. MR55 ข้อ 33: 30% of the largest floor is at most 480 and is usually less. Permeable 50% × 480 = 240. **Arithmetic correct.** Caveats: the zoning figure of 480 only holds at the full 9,600 sqm, and it falls with less floor area. The 30%-of-land figure stays at 480 and then governs. A 30 m road frontage easily meets MR33 ข้อ 2 (12 m of frontage on a 10 m+ road).
- **AE2:** correct. An 8 m road is under 10 m, so a high-rise is not allowed. Add: if 8 m is the pavement, the right-of-way may still be 10 m or more, so the input is right-of-way. Also the 2H rule gives H ≤ 2 × (2 + 8) = 20 m at the front line when the building is 2 m behind the road edge (setback 6 m from centreline = 2 m behind a 4 m half-width). It would reach 23 m only 1.5 m deeper. So the cap must be set explicitly at under 23 m, because the 2H slope alone does not stop it.

## What changes in the plan
1. MR55 ข้อ 33's 30%-of-largest-floor basis is in the text. KTD2 stays right: apply 30% of land.
2. Add BKK ข้อ 55: 1 m minimum clear space (2 m over 15 m). The solid-wall 0.5 m is not available in Bangkok.
3. MR33 ข้อ 2: use right-of-way width and a continuity-to-another-10 m-road flag.
4. Parking: 1 per unit applies only where each unit is 60 sqm or more.
5. EIA stays unverified. ข้อ 15 puts no residential restriction on ย.8.
