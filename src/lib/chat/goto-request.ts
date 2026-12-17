/** "Go to Siam Square", "take me to 13.78, 100.51": a place to fly the map to, answered by code. */
import { parseLocation } from "../geocode/parse";

const VERB =
  /^\s*(?:please\s+|can you\s+)?(?:go to|take me to|fly to|zoom to|navigate to|jump to|move to|show(?! me\b)|where is|where's|locate|ไปที่|ไป)\s*(.+?)\s*(?:please)?\s*[?.!]*\s*$/i;
/** Questions about what is around the plot, not places to go. */
const NOT_A_PLACE = /^(the\s+)?(nearest|closest|permits?|rules?|designs?|results?|plot|envelope)\b/i;

export function gotoIntent(text: string): { query: string } | null {
  const t = text.trim();
  if (parseLocation(t) && !/\b(rai|sqm|plot)\b/i.test(t)) {
    const m = t.match(VERB);
    return { query: m ? m[1] : t };
  }
  const m = t.match(VERB);
  if (!m || !m[1] || NOT_A_PLACE.test(m[1])) return null;
  return { query: m[1] };
}
