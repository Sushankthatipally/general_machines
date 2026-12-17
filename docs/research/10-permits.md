# Permits and approvals for a Bangkok building (research, 2026-12-17)

Purpose: compute a "Permits and approvals" checklist from the plot's results (building type, height, total floor area, unit count, high-rise yes/no, location).

**Confidence key:** V = read on a page that quotes the rule (not always the Gazette itself). S = secondary (law firm, news, thesis, search snippet). U = unverified, from general knowledge, must be checked before we state it as fact in the UI.

**Honest status.** Most official pages would not load for us (ONEP PDFs unreadable, CAAT returned 403, Department of Lands PDFs failed TLS, BMA building pages are Thai only and were not reachable). So almost nothing here is verified on the Royal Gazette or an agency page. The UI should say "typical path, confirm with your district office and a licensed professional", and show a confidence label per row.

## 1. Building permit (Building Control Act B.E. 2522)

| Item | Detail | Conf. |
|---|---|---|
| Issuer | In Bangkok the application goes to the BMA district office (khet) where the site sits. The BMA Building Control Division (Department of Public Works) sets rules, handles occupancy-related requests and, per the BOI page, the occupancy step. The split by building size is **not documented anywhere we could read**. Assume high-rise and extra-large go through the district office with Public Works review, and mark it as such. | S / U |
| Trigger | Every new building. Always required, so always shown first. | V |
| Statutory time | Officer signs within **45 days** of the request if the plans need no changes. Real average in Bangkok is about **67 days** (TDRI, 2023). Officials can extend review (TDRI cites up to 165 days in total). | V (45), S (67, 165) |
| Documents | Application form, company registration, ID and house registration of signatory, **5 copies of title deed**, architect certificate and licence copy, civil engineer certificate and licence copy, consent letters and licences of control architect and control engineer, **5 sets of drawings**, engineering calculation sheet. | V (BOI page, Nov 2020) |
| Fees | Fee schedule is Thai only on office.bangkok.go.th/bcd. Not read. | U |
| Section 21 vs 39 bis | Section 21: apply for a permit and wait for it. Section 39 bis: notify the local authority, with certified engineers or architects, and build without waiting for the permit. We could not read the Act text. In practice 39 bis is limited to certain building classes and is contested (the Consumer Council asked BMA to review it; Department of Lands forms still accept a "section 39 bis notification" in place of Aor.1). **Do not claim high-rise or large buildings can use 39 bis.** Show "Section 21 permit" as the default route. | S / U |
| Online | Governor announced an online permit process on 2026-09-06, no portal name or go-live date. A 2023 TDRI piece names the "BMA OSS Permit Application Center", with only 1% online uptake. No URL found. Proposal (not rule): 30 days online vs 45 on paper. | S |

Sources: https://osos.boi.go.th/EN/how-to/139 , https://tdri.or.th/?p=63702 , https://www.nationthailand.com/news/general/40070716 , https://www.nationthailand.com/thailand/general/40030032 , https://office.bangkok.go.th/bcd (BMA, Thai, not fetched).

## 2. Triggers that add approvals

| Approval | Issuer | Trigger (computable) | When | Conf. |
|---|---|---|---|---|
| **EIA report** (condominium) | ONEP, with the EIA Expert Committee | Condominium with **80 or more units, or usable area 4,000 sqm or more** | Approved **before** the building permit. Without approval the project may not be built (Ocean Property, 2026). A 2023 court case revoked both an EIA approval and the permit built on it (125 Sathorn). | S (several), law text not read |
| EIA (large commercial) | ONEP | Department stores, malls, home-improvement retail with **building area 10,000 sqm or more, or height 23 m or more** (new, 2025). | Before permit | S (Baker McKenzie, Aug 2025) |
| EIA (hotel) | ONEP | Hotel of 80 or more rooms, commonly cited. Not confirmed from a primary source. | Before permit | U |
| EIA (office) | ONEP | **We found no confirmed EIA item for a plain office tower.** A draft would cover large commercial buildings over 10,000 sqm. Treat as "check the current ONEP list", not "required". | n/a | U |
| Extra checks for **high-rise (23 m+)** and **extra-large (10,000 sqm+)** | BMA Public Works, fire authority review inside the permit | High-rise: height 23.00 m or more. Extra-large: total floor area 10,000 sqm or more in one building (draft ministerial regulation wording; an in-force version was not confirmed). Brings fire compartment design, fire engine access (about **6 m** clear around the building, S) and an adequate access road. The Ashton Asoke ruling turned on road access (**12 m wide** entrance for that size, S). | In the permit review | S |
| Building inspector duty | Licensed building inspector (section 32 bis, Ministerial Regulation on Building Inspection B.E. 2548) | High-rise, extra-large, hotel 80+ rooms, condominium over 2,000 sqm: **annual** inspection of key safety systems, **comprehensive every 5 years**. Fine up to THB 60,000 for skipping. | After occupancy, recurring | V (Tilleke, 2025) |
| **Aviation height clearance** | CAAT (Civil Aviation Authority of Thailand) | Site inside an airport obstacle limitation or safety zone (Don Mueang, Suvarnabhumi). CAAT sets the maximum building height and has a "construction permit within aeronautical safety zones" application. | Before or alongside the local permit. Order not confirmed. | S (page not readable, 403) |
| Earthquake design | Part of the structural design | Bangkok is in seismic Zone 2 of 3 (Ministerial Regulation B.E. 2564). Applies to every project. | In the permit drawings | V (Tilleke) |
| Heritage or riverside | Fine Arts Department, BMA plan rules | Not researched with a source. Show only as "zone-dependent, check". | U |
| Traffic or drainage assessment | BMA | No source found for a formal Bangkok-wide traffic or drainage study requirement. Do not show as required. | U |

Sources: https://www.tilleke.com/insights/essential-building-safety-standards-and-legal-obligations-in-thailand/ , https://www.bakermckenzie.com/en/insight/publications/alerts/2025/08/thailand-certain-types-of-commercial-projects-now-require-environmental , https://www.oceanproperty.co.th/en/Articles/Living-Update/What-is-EIA-Impact-Assessment-that-Real-Estate-Buyers-Should-Know--48 , https://www.dlapiper.com/en-us/news/2023/10/thai-central-administrative-court-axes-on-going-construction , https://www.caat.or.th/en/certificates-licenses/construction-permit-within-air-navigation-safety-zone/ .

## 3. Condominium (only if building type is condo)

| Step | Issuer | Detail | Conf. |
|---|---|---|---|
| Register the condominium | Department of Lands (Land Office for the plot) | Under the Condominium Act B.E. 2522 (amended 2008, Act no. 4). Documents listed in a Department of Lands manual snippet: land title deed (owner copy), Aor.1 / Aor.5 / section 39 bis notification, **Aor.6**, copies, application for unit numbers. Aor.6 (certificate that the building was completed) comes from the local authority, so registration follows completion. | S |
| Juristic person | Department of Lands | Condominium juristic person registers after the condo itself. Not read in detail. | U |
| Selling | Office of the Consumer Protection Board (OCPB) | Contract Committee announced (3 Oct 2024) that selling condo units with a reservation is a **contract-controlled business**, in force 120 days after Gazette publication. Check it is still current. Off-plan sale rules under the Condominium Act itself were **not found**. | S |
| Foreign quota | Department of Lands | Foreigners may hold at most **49% of the total floor area** of all units (section 19 bis). Foreign buyers need foreign funds transfer evidence (section 19(5)). | S (Tilleke 2013, Chambers 2026) |

Sources: https://www.tilleke.com/insights/inheritance-condominium-units-foreigners-thailand/ , https://gpg-pdf.chambers.com/Real-Estate-2026/636/ , https://www.dol.go.th (Thai manuals, not readable).

## 4. During and after construction

| Step | Issuer | Detail | Conf. |
|---|---|---|---|
| Construction completion / occupancy | BMA Building Control Division | The BOI page lists an occupancy permit request with: notification letter, company registration, signatory ID, copy of the building permit (**Aor.1**), copy of footpath modification permit. No fee or time given. **"Ror Kor 4" is not a Bangkok form we could find. Use "Aor.6 certificate of completion" for the building control step.** | V (BOI), U (form naming) |
| Water | MWA (Metropolitan Waterworks Authority) | Juristic person: company registration, director ID, house registration of site, title evidence, location map. Temporary water for construction needs a copy of the permit or application. | V (BOI) |
| Electricity | MEA (Metropolitan Electricity Authority) | Applicant must own or hold rights to the site. Large buildings need transformer design. Process and timeline not found. | S / U |
| Telephone / fibre | TOT and private ISPs | Company certificate dated within 180 days, director ID. Minor for our checklist. | V (BOI, 2017) |
| Wastewater | Local authority under the Building Control Act and Pollution Control Dept rules | Ministry of Interior notice (Gazette 30 Aug 2024) sets treatment system rules for class D and some residential buildings. Large buildings need an approved treatment system, and licensed operators. Detail not read. | S |
| House number | District office | Registration of a house number after completion. Not researched. | U |

## 5. Office buildings

Same permit, high-rise and extra-large rules, inspector duty and utilities as above. **No condominium registration, no Condominium Act quota, no OCPB sale-contract rules.** A shell-and-core office for sale by floor would instead need a different registration route (not researched). We found no confirmed EIA for a plain office; the 2025 EIA item covers retail. Tell the user to check ONEP's current list.

## 6. Portals

| Service | URL | Conf. |
|---|---|---|
| ONEP EIA site and Smart EIA Plus (status check) | https://eia.onep.go.th/site/eia and https://eiathailand.onep.go.th | S |
| ONEP notifications | https://www.onep.go.th/ประกาศกระทรวง/ | S |
| BMA Building Control Division (forms, law, fees, Thai) | https://office.bangkok.go.th/bcd | S (not read) |
| BMA hotline | 1555 | V |
| CAAT construction in aeronautical safety zones | https://www.caat.or.th/en/certificates-licenses/construction-permit-within-air-navigation-safety-zone/ | S |
| Department of Lands | https://www.dol.go.th | S |
| MWA, MEA | https://www.mwa.co.th , https://www.mea.or.th | U |

## Suggested logic for the checklist

1. Always: building permit (section 21 route), architect and engineer sign-offs, seismic design, utilities, completion certificate.
2. If height is 23 m or more: high-rise fire design, wider access, annual inspection.
3. If total floor area is 10,000 sqm or more: extra-large rules.
4. If building type is condo and (units 80 or more, or area 4,000 sqm or more): EIA before permit.
5. If condo: Land Office registration after completion, OCPB sale contract, 49% foreign quota. Office: skip.
6. If near an airport: CAAT height check (needs a distance layer; otherwise show as "check").
7. Label every row with its confidence and a "confirm with the district office" note.

## Could not verify (needs a human or the browser)

Exact EIA list text (2023 notification and 2025 additions), whether offices are listed, hotel threshold, CAAT radius and process, fees, Bangkok split by building size, section 39 bis scope, Condominium Act pre-sale rules, MEA process, the BMA online portal URL.
