/**
 * The image prompt for a concept render. Every number in it comes from the engine run on the server,
 * never from the client, so the render is asked to keep the massing the rules allow.
 */
import type { Design, PlotInput } from "@/lib/types";
import type { RenderSource } from "./request";

export interface MassingPart {
  floors: number;
  areaSqm: number;
}

/** Floors grouped bottom-up into runs of about the same plate size, e.g. a podium then a tower. */
export function massingParts(design: Design): MassingPart[] {
  const parts: MassingPart[] = [];
  for (const f of design.floors) {
    const last = parts[parts.length - 1];
    if (last && Math.abs(f.areaSqm - last.areaSqm) <= 0.03 * last.areaSqm) last.floors += 1;
    else parts.push({ floors: 1, areaSqm: f.areaSqm });
  }
  return parts;
}

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");

function massingText(design: Design): string {
  const parts = massingParts(design);
  if (parts.length === 1) {
    return `a single block of ${parts[0].floors} floors with the same plate on every floor (about ${n0(parts[0].areaSqm)} sqm each)`;
  }
  if (parts.length === 2 && parts[0].areaSqm > parts[1].areaSqm) {
    return (
      `a ${parts[0].floors}-floor podium (about ${n0(parts[0].areaSqm)} sqm per floor) ` +
      `with a slimmer ${parts[1].floors}-floor tower on top (about ${n0(parts[1].areaSqm)} sqm per floor)`
    );
  }
  const runs = parts.map((p) => `${p.floors} floor${p.floors === 1 ? "" : "s"} of about ${n0(p.areaSqm)} sqm`).join(", then ");
  return `stepped massing, from the ground up: ${runs}`;
}

function roadsText(input: PlotInput): string {
  const named = input.roads.filter((r) => r.widthM > 0);
  if (named.length === 0) return "It faces a local street.";
  const list = named.map((r) => `${r.roadName ? r.roadName : "a road"} (about ${Math.round(r.widthM)} m wide, right of way including footpaths)`);
  return `It faces ${list.join(" and ")}.`;
}

const MATERIALS: Record<PlotInput["buildingType"], string> = {
  condo:
    "a contemporary Bangkok condominium: smooth white and warm grey painted concrete, floor-to-ceiling glazing, " +
    "a balcony on every residential floor with glass or slim metal balustrades, some balcony planting, " +
    "split air-conditioner units tucked behind screens, a covered drop-off and lobby at street level, " +
    "and car-park floors (if any) screened with perforated metal or vertical fins",
  office:
    "a contemporary Bangkok office building: a full-height glass curtain wall with slim mullions, " +
    "vertical aluminium sun fins, a double-height glazed lobby with a canopy at street level, " +
    "and car-park floors (if any) screened with metal fins",
  hotel:
    "a contemporary Bangkok hotel: a warm-toned facade with deep window reveals and vertical fins, " +
    "regular guest-room windows with small Juliet balconies, a generous glazed lobby and porte-cochere at street level, " +
    "and car-park floors (if any) screened with fins",
  "mixed-use":
    "a contemporary Bangkok mixed-use building: shops with signage-free canopies at street level, " +
    "and condominium floors above in white and warm grey concrete with a balcony on every floor and glass balustrades",
  "serviced-apartment":
    "a contemporary Bangkok serviced apartment building: light stone-coloured concrete, generous windows, " +
    "a balcony on every floor with slim metal balustrades and planting, a small glazed lobby with a canopy at street level",
};

/** What the floors hold, where the engine says so: hotel rooms, or shop floors at the base of a mixed-use design. */
function occupancyText(design: Design, source: RenderSource): string {
  const shops = design.floors.filter((f) => f.use === "retail").length;
  if (shops > 0) {
    const notes = [source === "map" ? "teal in the snapshot" : "", design.retailSqm ? `about ${n0(design.retailSqm)} sqm of shops in total` : ""];
    const note = notes.filter(Boolean).join(", ");
    return (
      ` The bottom ${shops} floor${shops === 1 ? " is a shop floor" : "s are shop floors"} at the base${note ? ` (${note})` : ""}: ` +
      "glazed shopfronts, an arcade and canopies at street level. The floors above are homes."
    );
  }
  if (design.rooms) {
    return ` It is a hotel with about ${n0(design.rooms)} guest rooms, so the upper floors read as regular rows of guest-room windows.`;
  }
  return "";
}

export interface PromptFacts {
  design: Design;
  input: PlotInput;
  source: RenderSource;
  /** A second image marks the building area in white. */
  hasMask?: boolean;
}

const NO_TEXT =
  "Do not include any text, letters, numbers, logos, signage lettering, watermarks, map labels, map controls, measurement lines or outlines.";
const CONCEPT = "This is an AI concept render for an early feasibility study, not an exact design.";

/** Floors, height and storey height in one line: the numbers the render must keep. */
function sizeText(design: Design): string {
  const floors = design.floors.length;
  const storey = floors > 0 ? (design.heightM / floors).toFixed(1) : "3.0";
  return `exactly ${floors} floors, about ${Math.round(design.heightM)} m tall, about ${storey} m floor to floor`;
}

function buildingText(design: Design, input: PlotInput, source: RenderSource): string {
  return (
    `${MATERIALS[input.buildingType].replace(/^a /, "a photorealistic ")}.${occupancyText(design, source)} ` +
    `It has ${sizeText(design)}; its massing is ${massingText(design)}. ` +
    `Show floor lines so the ${design.floors.length} floors can be counted. Roof: flat, with a low parapet and small plant enclosures.`
  );
}

/** Street View: the real photo stays, only the drawn model becomes a real building. */
function streetPrompt(f: PromptFacts): string {
  const { design, input } = f;
  return [
    "Image 1 is a real Google Street View photo of a street in Bangkok, Thailand. A simple, slightly see-through massing model of a proposed building " +
      "has been drawn into it, outlined in magenta, with its plot marked in yellow on the ground." +
      (f.hasMask ? " Image 2 is a mask of the same size: white where the proposed building is, black everywhere else." : ""),
    "",
    `Replace the simple massing model inside the outlined area with ${buildingText(design, input, "street")}`,
    "",
    "Keep its outline, position, height, perspective and every step in its massing exactly as drawn. " +
      "Do not add, remove, stretch or move any part of it, and do not add floors, roof towers or spires.",
    "",
    "Keep everything outside the outline unchanged: the real street, the neighbouring buildings, trees, power poles and cables, the sky, cars, motorbikes and people. " +
      "Where real trees, poles or cables stand in front of the building, keep them in front of it. " +
      "Remove the magenta outline and the yellow plot marking. Match the photo's light, shadows, colours, lens and grain, " +
      "so the building looks as if it was photographed there on the same day.",
    "",
    NO_TEXT,
    "",
    CONCEPT,
  ].join("\n");
}

/** Real city 3D: Google's photoreal city mesh, with our model on the plot. */
function cityPrompt(f: PromptFacts): string {
  const { design, input } = f;
  return [
    "This image is a view of Google's photorealistic 3D city model of Bangkok, Thailand. " +
      "A plain, simple 3D model of a proposed building stands on a plot outlined in yellow near the middle of the view.",
    "",
    `Replace that simple model with ${buildingText(design, input, "city")} ${roadsText(input)}`,
    "",
    "Keep its footprint, position on the plot, height and every step in its massing exactly as in the image. " +
      "Do not add, remove, stretch or move any part of it, and do not add floors, roof towers or spires.",
    "",
    "Keep everything else where it is: every real building, road, tree and the skyline stay at the same place, size and height. " +
      "Only sharpen them into a crisp, realistic photo, fixing the melted look of the 3D mesh. Remove the yellow plot outline. " +
      "Keep the camera exactly as in the image: same position, height, angle, lens and framing, as if this were a drone photo taken from that spot.",
    "",
    "Light: clear late-morning daylight, tropical sky with a few clouds, soft natural sun and true shadows. Style: professional architectural photography, natural colours, sharp detail.",
    "",
    NO_TEXT,
    "",
    CONCEPT,
  ].join("\n");
}

/** Map 3D: a flat map with blocks, so the whole scene is made real. */
function mapPrompt({ design, input }: PromptFacts): string {
  const floors = design.floors.length;
  const height = Math.round(design.heightM);
  const storey = floors > 0 ? (design.heightM / floors).toFixed(1) : "3.0";
  return [
    "Turn this 3D massing snapshot from a planning tool into a photorealistic architectural concept render of a real place in Bangkok, Thailand.",
    "",
    `How to read the snapshot: the solid blue block in the middle is the proposed building${
      design.floors.some((f) => f.use === "retail") ? ", and its teal lower floors are part of it" : ""
    }. The beige and grey blocks around it are existing neighbouring buildings. ` +
      "The flat map, coloured lines, outlines, labels and any see-through blue volume are planning overlays, not objects.",
    "",
    `The proposed building (keep all of this exactly): ${massingText(design)}. ` +
      `${floors} floors in total, about ${height} m tall, about ${storey} m floor to floor. ` +
      `Ground footprint about ${n0(design.footprintSqm)} sqm. ${roadsText(input)} ` +
      "Keep its footprint, outline, position on the plot, setbacks from the plot edges and the road, every step in the massing and the floor count exactly as in the snapshot. " +
      "Do not add, remove, stretch or move any part of it, and do not add floors, roof towers or spires.",
    "",
    `Make it real as ${MATERIALS[input.buildingType]}.${occupancyText(design, "map")} Show floor lines so the ${floors} floors can be counted. Roof: flat, with a low parapet and small plant enclosures.`,
    "",
    "Surroundings: replace the map with a real Bangkok streetscape. Asphalt roads with lane markings at the widths shown, raised footpaths with kerbs, street trees, " +
      "concrete power poles with overhead cables, parked cars and motorbikes, a few pedestrians at a distance. " +
      "Render each neighbouring block as a realistic existing Bangkok building (shophouses, low and mid-rise blocks) at the same place and height as in the snapshot.",
    "",
    "Keep the camera exactly as in the snapshot: same position, height, angle, lens and framing, as if this were a drone photo taken from that spot.",
    "",
    "Light: clear late-morning daylight, tropical sky with a few clouds, soft natural sun and true shadows. Style: professional architectural photography, natural colours, sharp detail.",
    "",
    NO_TEXT,
    "",
    CONCEPT,
  ].join("\n");
}

export function buildRenderPrompt(facts: PromptFacts): string {
  if (facts.source === "street") return streetPrompt(facts);
  if (facts.source === "city") return cityPrompt(facts);
  return mapPrompt(facts);
}
