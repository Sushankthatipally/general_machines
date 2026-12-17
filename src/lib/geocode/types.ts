export interface GeoResult {
  name: string;
  /** Longer line for the list: district, city, line, Thai name. */
  label: string;
  lng: number;
  lat: number;
  /** "coordinates", "road", "station", "place", or the geocoder's own type (e.g. "neighbourhood"). */
  kind: string;
  source: "coordinates" | "local" | "photon" | "nominatim";
}

export interface GeocodeBody {
  results: GeoResult[];
  /** Both public geocoders failed; only our own names were searched. */
  offline?: boolean;
  error?: string;
}
