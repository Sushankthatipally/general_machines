/**
 * Permits and approvals: the typical path for the selected design, from the research in
 * docs/research/10-permits.md. Most agency pages could not be read, so each step carries its
 * confidence and the UI shows PERMITS_NOTE.
 *
 * Contract: permitsFor(result, input, designId?) -> PermitStep[], sorted by stage, order from 1.
 * Uses the chosen design (default: the first counted design). Empty for an invalid plot.
 */
import type { Design, DesignId, EngineResult, PlotInput } from "./types";
import { Y8 } from "./rules/y8";

export type PermitStage = "before-design" | "before-permit" | "permit" | "construction" | "completion" | "sales";

export interface PermitStep {
  id: string;
  title: string;
  agency: string;
  agencyTh?: string;
  stage: PermitStage;
  /** Position in the whole list, from 1. */
  order: number;
  applies: "yes" | "check" | "no";
  /** Why it applies or not, with the numbers. */
  reason: string;
  duration?: string;
  documents: string[];
  links: { label: string; url: string }[];
  confidence: "verified" | "secondary" | "unverified";
  note?: string;
}

export const PERMITS_NOTE =
  "Typical path only. Confirm with your district office and a licensed architect or engineer before relying on it.";

const STAGES: PermitStage[] = ["before-design", "before-permit", "permit", "construction", "completion", "sales"];

const L = {
  bcd: { label: "BMA Building Control Division (Thai)", url: "https://office.bangkok.go.th/bcd" },
  boi: { label: "BOI: how to get a building permit", url: "https://osos.boi.go.th/EN/how-to/139" },
  tdri: { label: "TDRI on permit times", url: "https://tdri.or.th/?p=63702" },
  onep: { label: "ONEP EIA site", url: "https://eia.onep.go.th/site/eia" },
  onepStatus: { label: "ONEP Smart EIA Plus (status)", url: "https://eiathailand.onep.go.th" },
  safety: {
    label: "Tilleke: building safety duties",
    url: "https://www.tilleke.com/insights/essential-building-safety-standards-and-legal-obligations-in-thailand/",
  },
  caat: {
    label: "CAAT: building in aeronautical safety zones",
    url: "https://www.caat.or.th/en/certificates-licenses/construction-permit-within-air-navigation-safety-zone/",
  },
  dol: { label: "Department of Lands", url: "https://www.dol.go.th" },
  quota: { label: "Tilleke: foreigners and condo units", url: "https://www.tilleke.com/insights/inheritance-condominium-units-foreigners-thailand/" },
  chambers: { label: "Chambers: Thailand real estate 2026", url: "https://gpg-pdf.chambers.com/Real-Estate-2026/636/" },
  ocpb: { label: "Office of the Consumer Protection Board", url: "https://www.ocpb.go.th" },
  mea: { label: "Metropolitan Electricity Authority", url: "https://www.mea.or.th" },
  mwa: { label: "Metropolitan Waterworks Authority", url: "https://www.mwa.co.th" },
  bma: { label: "Bangkok Metropolitan Administration", url: "https://www.bangkok.go.th" },
} as const;

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
const n1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

type Draft = Omit<PermitStep, "order">;

function pickDesign(result: Extract<EngineResult, { ok: true }>, designId?: DesignId): Design | undefined {
  if (designId) {
    const d = [...result.designs, result.reference].find((x) => x.id === designId);
    if (d) return d;
  }
  return result.designs[0];
}

export function permitsFor(result: EngineResult, input: PlotInput, designId?: DesignId): PermitStep[] {
  if (!result.ok) return [];
  const d = pickDesign(result, designId);
  const height = d?.heightM ?? 0;
  const gfa = d?.totalFloorAreaSqm ?? 0;
  const units = d?.units ?? 0;
  const type = input.buildingType;
  // Homes sold as condominium units: a condo, or the homes above a mixed-use podium.
  const condo = type === "condo" || type === "mixed-use";
  const homes = condo || type === "serviced-apartment";
  const hotel = type === "hotel";
  const rooms = d?.rooms ?? 0;
  const highRise = height >= Y8.highRiseM;
  const veryLarge = gfa >= Y8.veryLargeSqm;
  const built = gfa > 0;

  const steps: Draft[] = [];

  steps.push({
    id: "aviation",
    title: "Aviation height check",
    agency: "Civil Aviation Authority of Thailand (CAAT)",
    agencyTh: "สำนักงานการบินพลเรือนแห่งประเทศไทย",
    stage: "before-design",
    applies: "check",
    reason: `We have no airport height surfaces, so we cannot tell if a ${n1(height)} m building sits inside an airport safety zone.`,
    documents: [],
    links: [L.caat],
    confidence: "secondary",
    note: "Ask CAAT for the height limit if the site is near Don Mueang or Suvarnabhumi.",
  });

  if (homes) {
    const byUnits = units >= Y8.eia.units;
    const byArea = gfa >= Y8.eia.floorAreaSqm;
    steps.push({
      id: "eia",
      title: "Environmental impact assessment (EIA)",
      agency: "Office of Natural Resources and Environmental Policy and Planning (ONEP)",
      agencyTh: "สำนักงานนโยบายและแผนทรัพยากรธรรมชาติและสิ่งแวดล้อม",
      stage: "before-permit",
      applies: byUnits || byArea ? "yes" : "no",
      reason:
        byUnits || byArea
          ? `${[byUnits && `${n0(units)} units is 80 or more`, byArea && `${n0(gfa)} sqm is 4,000 sqm or more`].filter(Boolean).join(", and ")}.`
          : `${n0(units)} units is under 80 and ${n0(gfa)} sqm is under 4,000 sqm.`,
      documents: ["EIA report by a registered consultant"],
      links: [L.onep, L.onepStatus],
      confidence: "secondary",
      note: "The EIA must be approved before the building permit. A court has revoked a permit built on a flawed EIA.",
    });
  } else if (hotel) {
    steps.push({
      id: "eia",
      title: "Environmental impact assessment (EIA)",
      agency: "Office of Natural Resources and Environmental Policy and Planning (ONEP)",
      agencyTh: "สำนักงานนโยบายและแผนทรัพยากรธรรมชาติและสิ่งแวดล้อม",
      stage: "before-permit",
      applies: rooms >= Y8.hotel.eiaRooms ? "yes" : "no",
      reason:
        rooms >= Y8.hotel.eiaRooms
          ? `${n0(rooms)} rooms is ${Y8.hotel.eiaRooms} or more.`
          : `${n0(rooms)} rooms is under ${Y8.hotel.eiaRooms}.`,
      documents: rooms >= Y8.hotel.eiaRooms ? ["EIA report by a registered consultant"] : [],
      links: [L.onep, L.onepStatus],
      confidence: "unverified",
      note: "The 80-room hotel threshold is commonly cited but not confirmed against the notice.",
    });
  } else {
    steps.push({
      id: "eia",
      title: "Environmental impact assessment (EIA)",
      agency: "Office of Natural Resources and Environmental Policy and Planning (ONEP)",
      agencyTh: "สำนักงานนโยบายและแผนทรัพยากรธรรมชาติและสิ่งแวดล้อม",
      stage: "before-permit",
      applies: "check",
      reason: "We found no confirmed EIA item for a plain office building. Check ONEP's current list.",
      documents: [],
      links: [L.onep],
      confidence: "unverified",
    });
  }

  steps.push({
    id: "seismic",
    title: "Earthquake-resistant structural design",
    agency: "Your structural engineer, reviewed in the permit",
    stage: "before-permit",
    applies: "yes",
    reason: "Bangkok is in seismic zone 2 of 3, which applies to every new building.",
    documents: ["Structural calculations to the seismic regulation"],
    links: [L.safety],
    confidence: "verified",
  });

  steps.push({
    id: "building-permit",
    title: "Building permit (section 21)",
    agency: "BMA district office (khet) where the plot is",
    agencyTh: "สำนักงานเขต",
    stage: "permit",
    applies: "yes",
    reason: "Every new building needs one. Apply and wait for the permit before building.",
    duration: "45 days by law when the plans need no changes; about 67 days on average in Bangkok, up to 165 with extensions",
    documents: [
      "Application form",
      "Company registration",
      "ID and house registration of the signatory",
      "5 copies of the title deed",
      "Architect certificate and licence copy",
      "Civil engineer certificate and licence copy",
      "Consent letters and licences of the control architect and control engineer",
      "5 sets of drawings",
      "Engineering calculation sheet",
    ],
    links: [L.boi, L.tdri, L.bcd],
    confidence: "verified",
    note: "Section 39 bis (notify and build) is not assumed for large or high-rise buildings.",
  });

  steps.push({
    id: "high-rise",
    title: "High-rise fire design and fire-truck access",
    agency: "BMA Department of Public Works, with fire review inside the permit",
    agencyTh: "สำนักการโยธา กรุงเทพมหานคร",
    stage: "permit",
    applies: highRise ? "yes" : "no",
    reason: highRise ? `${n1(height)} m is 23 m or more.` : `${n1(height)} m is under 23 m.`,
    documents: highRise ? ["Fire compartment and escape design", "Fire-truck access plan (about 6 m clear around the building)"] : [],
    links: [L.safety, L.bcd],
    confidence: "secondary",
  });

  steps.push({
    id: "very-large",
    title: "Very large building rules",
    agency: "BMA Department of Public Works, inside the permit",
    agencyTh: "สำนักการโยธา กรุงเทพมหานคร",
    stage: "permit",
    applies: veryLarge ? "yes" : "no",
    reason: veryLarge ? `${n0(gfa)} sqm is 10,000 sqm or more.` : `${n0(gfa)} sqm is under 10,000 sqm.`,
    documents: veryLarge ? ["Fire design and access road plan for a very large building"] : [],
    links: [L.safety, L.bcd],
    confidence: "secondary",
  });

  steps.push({
    id: "wastewater",
    title: "Wastewater treatment system",
    agency: "BMA, under the building control and pollution control rules",
    stage: "construction",
    applies: built ? "yes" : "no",
    reason: built ? "Large and residential buildings need an approved treatment system." : "No floor area to serve.",
    documents: ["Treatment system design in the permit drawings"],
    links: [L.bcd],
    confidence: "secondary",
  });

  steps.push({
    id: "completion",
    title: "Completion certificate (Aor.6) and occupancy",
    agency: "BMA Building Control Division",
    agencyTh: "กองควบคุมอาคาร สำนักการโยธา",
    stage: "completion",
    applies: "yes",
    reason: condo ? "Needed before anyone moves in, and before a condo can be registered." : "Needed before anyone moves in or the building opens.",
    documents: [
      "Notification letter",
      "Company registration",
      "ID of the signatory",
      "Copy of the building permit (Aor.1)",
      "Copy of the footpath modification permit",
    ],
    links: [L.boi, L.bcd],
    confidence: "verified",
  });

  steps.push({
    id: "electricity",
    title: "Electricity connection",
    agency: "Metropolitan Electricity Authority (MEA)",
    agencyTh: "การไฟฟ้านครหลวง",
    stage: "completion",
    applies: "yes",
    reason: "Every building needs power. Large buildings also need a transformer design.",
    documents: ["Proof of rights to the site", "Transformer design for a large building"],
    links: [L.mea],
    confidence: "unverified",
  });

  steps.push({
    id: "water",
    title: "Water connection",
    agency: "Metropolitan Waterworks Authority (MWA)",
    agencyTh: "การประปานครหลวง",
    stage: "completion",
    applies: "yes",
    reason: "Every building needs mains water. Construction water needs a copy of the permit or application.",
    documents: ["Company registration", "Director ID", "House registration of the site", "Title evidence", "Location map"],
    links: [L.mwa, L.boi],
    confidence: "verified",
  });

  steps.push({
    id: "house-number",
    title: "House number",
    agency: "BMA district office",
    agencyTh: "สำนักงานเขต",
    stage: "completion",
    applies: "yes",
    reason: "A new building is given a house number after completion.",
    documents: [],
    links: [L.bma],
    confidence: "unverified",
  });

  const inspect = highRise || veryLarge || (condo && gfa > 2000) || (hotel && rooms >= Y8.hotel.eiaRooms);
  steps.push({
    id: "inspections",
    title: "Building inspections: every year, full every 5 years",
    agency: "A licensed building inspector",
    agencyTh: "ผู้ตรวจสอบอาคาร",
    stage: "completion",
    applies: inspect ? "yes" : "no",
    reason: highRise
      ? `${n1(height)} m is 23 m or more.`
      : veryLarge
        ? `${n0(gfa)} sqm is 10,000 sqm or more.`
        : condo && gfa > 2000
          ? `A condo of ${n0(gfa)} sqm is over 2,000 sqm.`
          : hotel && rooms >= Y8.hotel.eiaRooms
            ? `A hotel of ${n0(rooms)} rooms has 80 rooms or more.`
            : "Not a high-rise, very large building, condo over 2,000 sqm or hotel of 80 rooms or more.",
    duration: inspect ? "Every year after occupancy; a full inspection every 5 years" : undefined,
    documents: inspect ? ["Inspection reports on key safety systems"] : [],
    links: [L.safety],
    confidence: "verified",
    note: inspect ? "Skipping it can bring a fine of up to THB 60,000." : undefined,
  });

  if (hotel || type === "serviced-apartment") {
    steps.push({
      id: "hotel-licence",
      title: "Hotel business licence",
      agency: "Department of Provincial Administration (hotel registrar for Bangkok)",
      agencyTh: "กรมการปกครอง",
      stage: "completion",
      applies: hotel ? "yes" : "check",
      reason: hotel
        ? "A hotel needs a licence under the Hotel Act before it takes guests."
        : "Needed only if rooms are let by the day or week; monthly letting stays an apartment.",
      documents: hotel ? ["Completion certificate (Aor.6)", "Building plans", "Fire safety documents"] : [],
      links: [],
      confidence: "unverified",
    });
  }

  if (condo) {
    steps.push({
      id: "condo-registration",
      title: "Register the condominium",
      agency: "Department of Lands (land office for the plot)",
      agencyTh: "กรมที่ดิน",
      stage: "sales",
      applies: "yes",
      reason: "Units can only be transferred once the condominium is registered, after the completion certificate.",
      documents: ["Title deed (owner copy)", "Building permit (Aor.1) or section 39 bis notification", "Completion certificate (Aor.6)", "Application for unit numbers"],
      links: [L.dol],
      confidence: "secondary",
      note: "The condominium juristic person registers after the condominium itself.",
    });
    steps.push({
      id: "sale-contract",
      title: "Reservation and sale contracts",
      agency: "Office of the Consumer Protection Board (OCPB)",
      agencyTh: "สำนักงานคณะกรรมการคุ้มครองผู้บริโภค",
      stage: "sales",
      applies: "yes",
      reason: "Selling condo units with a reservation is a contract-controlled business, so contracts must follow the set terms.",
      documents: ["Reservation and sale contracts in the required form"],
      links: [L.ocpb],
      confidence: "secondary",
      note: "Announced in October 2024; check it is still current.",
    });
    steps.push({
      id: "foreign-quota",
      title: "Foreign ownership quota",
      agency: "Department of Lands",
      agencyTh: "กรมที่ดิน",
      stage: "sales",
      applies: "yes",
      reason: "Foreigners may own at most 49% of the total floor area of all units.",
      documents: ["Proof that foreign buyers brought the money in from abroad"],
      links: [L.quota, L.chambers],
      confidence: "secondary",
    });
  }

  return steps
    .map((s, i) => ({ s, i }))
    .sort((a, b) => STAGES.indexOf(a.s.stage) - STAGES.indexOf(b.s.stage) || a.i - b.i)
    .map(({ s }, k) => ({ ...s, order: k + 1 }));
}
