/** The browser-side Google Maps key, or null when it is not set. */
export function readMapsKey(raw: string | undefined): string | null {
  const key = raw?.trim();
  return key ? key : null;
}

/** Next inlines NEXT_PUBLIC_ values at build time, so this reads the literal name. */
export function googleMapsKey(): string | null {
  return readMapsKey(process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY);
}
