/**
 * Engine entry point. The UI calls only computeFeasibility.
 *
 * STUB: returns fixture-shaped output so the UI can be built before the real engine lands.
 * The backend teammate replaces the body; the signature stays.
 */
import type { EngineResult, PlotInput } from "./types";
import { stubResult } from "./fixtures/stub-result";

export function computeFeasibility(input: PlotInput): EngineResult {
  return stubResult(input);
}
