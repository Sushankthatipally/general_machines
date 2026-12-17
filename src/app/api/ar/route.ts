import { glbForShareCode, parseArQuery } from "@/lib/ar/serve";

/**
 * GET /api/ar?p=<plot code>&design=<id>&scale=real|tabletop&env=0|1
 * Returns the design as GLB, so AR apps that need a real URL can open it.
 */
export async function GET(request: Request) {
  const query = parseArQuery(new URL(request.url).searchParams);
  if (!query) return Response.json({ error: "Expected p, design, scale=real|tabletop and env=0|1." }, { status: 400 });
  const out = await glbForShareCode(query);
  if (!out.ok) return Response.json({ error: out.message }, { status: out.status });
  return new Response(out.glb, {
    headers: {
      "Content-Type": "model/gltf-binary",
      "Content-Disposition": `inline; filename="${query.designId}.glb"`,
      // Same code always gives the same model, so a short public cache is safe.
      "Cache-Control": "public, max-age=300",
    },
  });
}
