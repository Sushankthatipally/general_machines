# Land value and developer numbers

Checked 2026-12-17. Every figure below is labelled by how good the source is. Nothing here is advice.

## 1. Official Treasury appraisal (ราคาประเมินที่ดิน)

- Round 2566-2569 (1 Jan 2023 to 31 Dec 2026). The Nation (5 Dec 2026), citing Thansettakij, reports the round is extended to 31 Dec 2027 and the next one moves to 1 Jan 2028. Not yet confirmed on a Treasury page we could open. https://www.nationthailand.com/business/property/40074299
- Published as tables of rate per square wah (1 sq wah = 4 sqm) by road segment and soi, per district, on the Treasury lookup https://assessprice.treasury.go.th/ and in Treasury PDFs.
- Can it be fetched without a Thai IP? The lookup answered from a non-Thai IP (HTTP 200) but showed only a notice that the system is closed for maintenance, so no road rates were readable. `www.treasury.go.th` and `landsmaps.dol.go.th` timed out. No proxy or cloud resource was used.
- No official per-segment PDF for Phaya Thai or Dusit was found. The PDFs that came up were other provinces.
- Best available: Matichon's report of the announcement (23 Dec 2022), which lists the highest rate per road by district group. https://today.line.me/th/v3/article/wJlj78E

| Road | Rate (THB per sq wah) | What it covers | Source | Confidence |
|---|---|---|---|---|
| Samsen (ถนนสามเสน) | 260,000 | Highest segment | Matichon 2022 | secondary |
| Ratchawithi (ถนนราชวิถี) | 300,000 | Highest segment | Matichon 2022 | secondary |
| Phahonyothin (ถนนพหลโยธิน) | 500,000 | Victory Monument to Saphan Khwai to Khlong Bang Sue | Matichon 2022 | secondary |
| Phaya Thai (ถนนพญาไท) | 500,000 | Highest segment | Matichon 2022 | secondary |
| Charan Sanitwong (ถนนจรัญสนิทวงศ์) | 200,000 | Highest segment | Matichon 2022 | secondary |
| Nakhon Chai Si, Pradiphat, Rama VI, Thahan, Sukhothai, Nakhon Ratchasima, all sois | not found | Not in the headline list | none | none |

The engine uses the frontage road's rate. If the road has none it uses the nearest road that does and says so. The rate is the road's highest segment, so for side streets it is an upper bound. Treat the appraised value as a ceiling, not the plot's own official figure. To get the exact figure, search the plot on the Treasury lookup by deed number once it reopens.

## 2. Market land price near the demo area

| Evidence | THB per sq wah | Date | Kind | Source |
|---|---|---|---|---|
| Pradiphat Road, Samsen Nai listings | 277,704 to 350,000 | 2026-12 | asking | https://www.meezub.com/lands-for-sale/bangkok/phaya-thai/samsen-nai/size-0-200-sqw/ |
| Phahonyothin 9 near BTS Ari (596.5 sq wah, about 550,000) and Soi Rajakru (about 400,000) | 400,000 to 550,000 | 2026-12 | asking | https://www.teedin108.com/land/view/2726397/ |
| Phaya Thai prime area, Colliers top-10 asking | 1,800,000 | 2025-10 | asking | https://www.nationthailand.com/business/property/40057148 |

Range used for the demo area: low 275,000, mid 400,000, high 550,000 (asking, listings). The Colliers figure is for the prime Phaya Thai area and is not used for side streets. No closed-deal prices or REIC per-wah figures for Phaya Thai were found (REIC publishes index points, not per-wah prices). Closed prices are usually below asking.

## 3. Construction cost and selling price

| Item | THB per sqm | Date | Confidence | Source |
|---|---|---|---|---|
| Office, high quality, construction | 30,000 to 35,000 | 2025-09 | secondary | Tractus Asia table on BOI, read from a search result (page blocks scripts) https://www.boi.go.th/un/typical_costs_of_starting_and_operating_a_business_nonboi |
| Condo, mixed-use, hotel, serviced apartment, construction | placeholders, see public/data/land-value.json | 2026-12 | assumption | No public figure found |
| Midtown and suburban off-plan condo, asking price | 106,437 average | 2025-12 | secondary | CBRE Q4 2025, read from a search result (page blocks scripts) https://www.cbre.com/insights/figures/bangkok-overall-figures-q4-2025 |
| Condo selling price for a rail-adjacent site | 140,000 mid, 106,000 to 190,000 range | 2025-12 | assumption | Low end is the CBRE average. Mid and high are placeholders. |

Searches for Thai Appraisal Foundation, QS or developer price lists for Ari, Saphan Khwai and Sanam Pao did not return usable figures. The pro forma lets the user override every number.

## 4. Fees that use the appraised value

- Transfer fee at the Land Office: 2 percent of the appraised value.
- Specific business tax: 3.3 percent (3 percent plus 10 percent local tax on it) of the higher of appraised value and price, when the land is held under 5 years. Otherwise stamp duty of 0.5 percent applies.
- Time-limited relief (for example 0.01 percent transfer fee for qualifying homes) exists and is not modelled.
- Source (secondary explainer): https://www.krungsri.com/th/krungsri-the-coach/loan/mortgages/land-and-building-tax
- The pro forma includes only the 2 percent transfer fee on the appraised value.

## 5. How the data is built

`scripts/data/land-value/extracted.json` holds the hand-extracted tables. `scripts/data/land-value/build_land_value.py` checks source ids and range order and writes `public/data/land-value.json`. Raw page downloads stay in `scripts/data/land-value/raw/` (gitignored).
