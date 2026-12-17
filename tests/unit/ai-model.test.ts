import { beforeEach, describe, expect, it, vi } from "vitest";

const vertexCalls: unknown[] = [];
const googleCalls: unknown[] = [];

vi.mock("@ai-sdk/google-vertex", () => ({
  createGoogleVertex: (opts: unknown) => {
    vertexCalls.push(opts);
    const p = (id: string) => ({ provider: "vertex", id });
    p.image = (id: string) => ({ provider: "vertex-image", id });
    return p;
  },
}));
vi.mock("@ai-sdk/google", () => ({
  createGoogleGenerativeAI: (opts: unknown) => {
    googleCalls.push(opts);
    const p = (id: string) => ({ provider: "google", id });
    p.image = (id: string) => ({ provider: "google-image", id });
    return p;
  },
}));

const { chatModel, imageModel, DEFAULT_CHAT_MODEL } = await import("@/lib/ai/model");

beforeEach(() => {
  vertexCalls.length = 0;
  googleCalls.length = 0;
});

describe("AI provider", () => {
  it("uses Vertex with the project and location when AI_PROVIDER is vertex", () => {
    const env = { AI_PROVIDER: "vertex", GOOGLE_VERTEX_PROJECT: "proj-1", GOOGLE_VERTEX_LOCATION: "global", GEMINI_MODEL: "gemini-x" };
    expect(chatModel(env)).toEqual({ provider: "vertex", id: "gemini-x" });
    expect(vertexCalls).toEqual([{ project: "proj-1", location: "global" }]);
    expect(googleCalls).toEqual([]);
  });

  it("defaults the location to global and the model to flash-lite", () => {
    expect(chatModel({ AI_PROVIDER: "vertex", GOOGLE_VERTEX_PROJECT: "p" })).toEqual({ provider: "vertex", id: DEFAULT_CHAT_MODEL });
    expect(DEFAULT_CHAT_MODEL).toBe("gemini-3.5-flash-lite");
    expect(vertexCalls).toEqual([{ project: "p", location: "global" }]);
  });

  it("uses the AI Studio key otherwise", () => {
    expect(chatModel({ GEMINI_API_KEY: "k" })).toEqual({ provider: "google", id: DEFAULT_CHAT_MODEL });
    expect(googleCalls).toEqual([{ apiKey: "k" }]);
  });

  it("is off when the chosen provider is not configured", () => {
    expect(chatModel({ AI_PROVIDER: "vertex" })).toBeNull();
    expect(chatModel({})).toBeNull();
    expect(imageModel({})).toBeNull();
  });

  it("makes image models from the same provider", () => {
    expect(imageModel({ AI_PROVIDER: "vertex", GOOGLE_VERTEX_PROJECT: "p", GEMINI_IMAGE_MODEL: "img-1" })).toEqual({ provider: "vertex-image", id: "img-1" });
    expect(imageModel({ GEMINI_API_KEY: "k", GEMINI_IMAGE_MODEL: "img-1" })).toEqual({ provider: "google-image", id: "img-1" });
  });
});
