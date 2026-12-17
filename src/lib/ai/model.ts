/**
 * The one place that picks the AI provider. AI_PROVIDER=vertex uses Vertex AI on the Google Cloud
 * project (credentials from GOOGLE_APPLICATION_CREDENTIALS, read by google-auth); otherwise the
 * AI Studio key in GEMINI_API_KEY. Model ids come from GEMINI_MODEL and GEMINI_IMAGE_MODEL.
 * Returns null when the chosen provider is not configured, so the routes can say "unavailable".
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGoogleVertex } from "@ai-sdk/google-vertex";

export const DEFAULT_CHAT_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_IMAGE_MODEL = "gemini-3.1-flash-image";

type Env = Record<string, string | undefined>;

const vertex = (env: Env) =>
  env.GOOGLE_VERTEX_PROJECT ? createGoogleVertex({ project: env.GOOGLE_VERTEX_PROJECT, location: env.GOOGLE_VERTEX_LOCATION || "global" }) : null;
const studio = (env: Env) => (env.GEMINI_API_KEY ? createGoogleGenerativeAI({ apiKey: env.GEMINI_API_KEY }) : null);

export function chatModel(env: Env = process.env) {
  const id = env.GEMINI_MODEL || DEFAULT_CHAT_MODEL;
  if (env.AI_PROVIDER === "vertex") return vertex(env)?.(id) ?? null;
  return studio(env)?.(id) ?? null;
}

export function imageModel(env: Env = process.env) {
  const id = env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
  if (env.AI_PROVIDER === "vertex") return vertex(env)?.image(id) ?? null;
  return studio(env)?.image(id) ?? null;
}
