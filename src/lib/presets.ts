/**
 * Ready-made plots inside the demo area (Phaya Thai / Samsen Nai), each in a mapped ย.8 zone
 * (public/data/zone-y8.geojson) and fronting a real road from public/data/roads.geojson,
 * with that road's width and width source. The plot's road side sits on the road's edge
 * (centreline plus half the width), and no other mapped road crosses the plot.
 * Edge 0 is always the main road edge.
 */
import type { PlotInput, RoadEdge } from "./types";

export interface Preset {
  id: string;
  name: string;
  description: string;
  input: PlotInput;
}

const road = (edgeIndex: number, widthM: number, widthSource: RoadEdge["widthSource"], roadName: string): RoadEdge => ({
  edgeIndex,
  widthM,
  widthSource,
  roadName,
});

const plot = (ring: [number, number][], roads: RoadEdge[], buildingType: PlotInput["buildingType"] = "condo"): PlotInput => ({
  ring,
  roads,
  buildingType,
  disabledRules: [],
});

export const PRESETS: Preset[] = [
  {
    id: "wide-road",
    name: "1 rai on a wide road",
    description: "40 x 40 m on Ratchawithi Road (30 m). High-rise allowed; the tower reaches FAR 6.",
    input: plot(
      [
        [100.5076804, 13.7788502],
        [100.5073437, 13.7790001],
        [100.507497, 13.7793293],
        [100.5078337, 13.7791794],
      ],
      [road(0, 30, "road-class", "Ratchawithi Road")],
    ),
  },
  {
    id: "narrow-soi",
    name: "Narrow soi, 8 m",
    description: "40 x 40 m on Charan Sanitwong Soi 84 (8 m). No high-rise, so everything stays under 23 m.",
    input: plot(
      [
        [100.5099931, 13.794114],
        [100.5096517, 13.7942535],
        [100.5095091, 13.7939196],
        [100.5098505, 13.7937802],
      ],
      [road(0, 8, "road-class", "Charan Sanitwong Soi 84")],
    ),
  },
  {
    id: "l-shape",
    name: "L-shaped plot",
    description: "An L of 1,200 sqm on Phichai Road (17 m). The envelope follows the inner corner.",
    input: plot(
      [
        [100.5196074, 13.7847834],
        [100.5194367, 13.7844625],
        [100.5196009, 13.784379],
        [100.5196862, 13.7845395],
        [100.5198503, 13.784456],
        [100.5199357, 13.7846165],
      ],
      [road(0, 17, "osm-lanes", "Phichai Road")],
    ),
  },
  {
    id: "trapezoid",
    name: "Trapezoid widening away from the road",
    description: "20 m of frontage on Ratchawithi Road (19 m), 40 m wide at the back. Height is set by distance to the road line.",
    input: plot(
      [
        [100.5040603, 13.7802474],
        [100.5038921, 13.7803227],
        [100.5036924, 13.7801137],
        [100.5040288, 13.779963],
      ],
      [road(0, 19, "osm-lanes", "Ratchawithi Road")],
    ),
  },
  {
    id: "corner",
    name: "Corner plot, soi and main road",
    description: "40 x 40 m where an 8 m soi meets Sam Sen Road (19 m). Height follows the wider road within 60 m of it.",
    input: plot(
      [
        [100.5113956, 13.7844028],
        [100.5115533, 13.78473],
        [100.5118852, 13.7845701],
        [100.5117275, 13.7842429],
      ],
      [road(0, 19, "osm-lanes", "Sam Sen Road"), road(3, 8, "road-class", "Soi off Sam Sen Road")],
    ),
  },
  {
    id: "tiny",
    name: "Tiny plot (no buildable area)",
    description: "6 x 6 m on an 8 m soi. The setbacks leave no room for a floor.",
    input: plot(
      [
        [100.5099846, 13.7941175],
        [100.5099334, 13.7941384],
        [100.509912, 13.7940883],
        [100.5099632, 13.7940674],
      ],
      [road(0, 8, "road-class", "Charan Sanitwong Soi 84")],
    ),
  },
  {
    id: "office-12m",
    name: "Office on a 12 m road",
    description: "40 x 40 m office on Nakhon Chai Si Road (12.5 m). ย.8 caps an office here at 2,000 sqm.",
    input: plot(
      [
        [100.5155687, 13.783328],
        [100.5158909, 13.7831501],
        [100.5160728, 13.7834652],
        [100.5157506, 13.783643],
      ],
      [road(0, 12.5, "osm-lanes", "Nakhon Chai Si Road")],
      "office",
    ),
  },
];
