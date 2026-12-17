/**
 * The image prompt for a concept render. Every number in it comes from the engine run on the server,
 * never from the client, so the render is asked to keep the massing the rules allow.
 */
import type { Design, PlotInput } from "@/lib/types";
import type { RenderView } from "./request";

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
function occupancyText(design: Design): string {
  const shops = design.floors.filter((f) => f.use === "retail").length;
  if (shops > 0) {
    const retail = design.retailSqm ? `, about ${n0(design.retailSqm)} sqm of shops in total` : "";
    return (
      ` The bottom ${shops} floor${shops === 1 ? " is a shop floor" : "s are shop floors"} at the base (teal in the snapshot${retail}): ` +
      "glazed shopfronts, an arcade and canopies at street level. The floors above are homes."
    );
  }
  if (design.rooms) {
    return ` It is a hotel with about ${n0(design.rooms)} guest rooms, so the upper floors read as regular rows of guest-room windows.`;
  }
  return "";
}

const CAMERA: Record<RenderView, string> = {
  aerial:
    "Keep the camera exactly as in the snapshot: same position, height, angle, lens and framing, " +
    "as if this were a drone photo taken from that spot.",
  street:
    "Show it as an eye-level photo taken by a person standing on the far footpath of the main road, " +
    "looking at the building's street front, with a natural 24 to 35 mm lens and vertical lines kept vertical. " +
    "Use the snapshot only as the exact reference for the building's shape, position, floors and setbacks.",
};

export interface PromptFacts {
  design: Design;
  input: PlotInput;
  view: RenderView;
}

export function buildRenderPrompt({ design, input, view }: PromptFacts): string {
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
    `Make it real as ${MATERIALS[input.buildingType]}.${occupancyText(design)} Show floor lines so the ${floors} floors can be counted. Roof: flat, with a low parapet and small plant enclosures.`,
    "",
    "Surroundings: replace the map with a real Bangkok streetscape. Asphalt roads with lane markings at the widths shown, raised footpaths with kerbs, street trees, " +
      "concrete power poles with overhead cables, parked cars and motorbikes, a few pedestrians at a distance. " +
      "Render each neighbouring block as a realistic existing Bangkok building (shophouses, low and mid-rise blocks) at the same place and height as in the snapshot.",
    "",
    CAMERA[view],
    "",
    "Light: clear late-morning daylight, tropical sky with a few clouds, soft natural sun and true shadows. Style: professional architectural photography, natural colours, sharp detail.",
    "",
    "Do not include any text, letters, numbers, logos, signage lettering, watermarks, map labels, map controls, measurement lines or outlines.",
    "",
    "This is an AI concept render for an early feasibility study, not an exact design.",
  ].join("\n");
}
