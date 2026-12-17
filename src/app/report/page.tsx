import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft, FileX } from "lucide-react";
import { computeFeasibility } from "@/lib/engine";
import { decodeInput } from "@/lib/share";
import type { DesignId } from "@/lib/types";
import { LogoMark } from "@/components/icons";
import { buildReport, elevation, mainEdge, moneySummary, sitePlan } from "@/components/report/data";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { linesFromGeoJson, type NamedLine } from "@/lib/value/nearby";
import type { ValueData } from "@/lib/value";
import { ReportDocument, type ReportViews } from "@/components/report/ReportDocument";
import { PrintButton } from "@/components/report/PrintButton";
import { formatDate, translate, type Locale } from "@/lib/i18n";
import { thaiAddress } from "@/lib/i18n/address";
import { LineShareButton } from "@/lib/i18n/LineShareButton";

export const metadata: Metadata = { title: "Client report · Plotline", robots: { index: false } };

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

/** The land value file and the road lines from public/data, read on the server. Null data when the file is missing. */
async function valueData(): Promise<{ data: ValueData | null; lines: NamedLine[] }> {
  const read = (f: string) => readFile(path.join(process.cwd(), "public", "data", f), "utf8").then((t) => JSON.parse(t));
  const [data, roads] = await Promise.all([read("land-value.json").catch(() => null), read("roads.geojson").catch(() => null)]);
  return { data: data as ValueData | null, lines: roads ? linesFromGeoJson(roads as GeoJSON.FeatureCollection) : [] };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function Toolbar({ back, lang, title, shareUrl }: { back: string; lang: Locale; title: string; shareUrl: string }) {
  return (
    <nav className="report-chrome sticky top-3 z-10 mx-auto mb-6 flex w-[calc(100%-1.5rem)] max-w-[210mm] items-center justify-between gap-2 rounded-full border bg-card/80 py-1.5 pr-1.5 pl-4 shadow-lg shadow-black/5 backdrop-blur-xl">
      <Link href={back} className="flex min-w-0 items-center gap-2 text-sm font-medium">
        <LogoMark size={24} />
        <span className="font-heading text-base font-extrabold tracking-tight max-sm:sr-only">
          Plotline<span className="text-primary">.</span>
        </span>
        <span className="truncate text-muted-foreground">{translate(lang, "report.title")}</span>
      </Link>
      <div className="flex shrink-0 items-center gap-1.5">
        <Link
          href={back}
          className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors hover:bg-muted"
          aria-label={translate(lang, "report.back")}
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> <span className="max-sm:sr-only">{translate(lang, "report.back")}</span>
        </Link>
        <LineShareButton title={title} url={shareUrl} className="max-sm:[&>span]:sr-only" />
        <PrintButton />
      </div>
    </nav>
  );
}

function Problem({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-full place-items-center p-6">
      <div className="flex max-w-md flex-col items-start gap-3 rounded-3xl border bg-card p-6 shadow-xl shadow-black/5">
        <span className="grid size-11 place-items-center rounded-2xl bg-overdue/10 text-[color:var(--overdue)]">
          <FileX className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h1 className="font-heading text-xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{body}</p>
        </div>
        <Link href="/" className="inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">
          Open Plotline
        </Link>
      </div>
    </main>
  );
}

export default async function ReportPage({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  const code = one(q.p);
  const input = decodeInput(code);
  if (!input) return <Problem title="This report link has no plot" body="Open Plotline, draw or load a plot, then press Client report." />;

  let result;
  try {
    result = computeFeasibility(input);
  } catch {
    result = null;
  }
  if (!result?.ok) {
    return (
      <Problem
        title="This plot cannot be reported yet"
        body={result ? `${result.error.message} Fix the shape in Plotline, then make the report again.` : "Something went wrong working out this plot. Open it in Plotline and try again."}
      />
    );
  }

  const designId = one(q.d) as DesignId;
  const report = buildReport(input, result, designId);
  const all = [...result.designs, result.reference];
  const selected = all.find((d) => d.id === report.selectedId);
  const main = input.roads.find((r) => r.edgeIndex === mainEdge(input));
  const views: ReportViews = {
    plan: sitePlan(input, result, selected),
    elevations: Object.fromEntries(
      all.map((d) => [d.id, { front: elevation(input, result, d, "u"), side: elevation(input, result, d, "v") }]),
    ),
    mainRoad: { name: main?.roadName ?? (main ? "the road" : "the front"), widthM: main?.widthM ?? 0 },
  };

  const value = await valueData();
  const money = value.data ? moneySummary(input, result, selected, value.data, value.lines) : null;

  const now = new Date();
  const dateEn = formatDate(now, "en");
  const dateTh = formatDate(now, "th");
  const lang: Locale = one(q.lang) === "th" ? "th" : "en";
  const n = input.ring.length;
  const addressTh = await thaiAddress([input.ring.reduce((a, p) => a + p[0], 0) / n, input.ring.reduce((a, p) => a + p[1], 0) / n]);

  const back = `/?p=${code}${report.selectedId ? `&d=${report.selectedId}` : ""}${lang === "th" ? "&lang=th" : ""}`;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "plotline.sushank.dev";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  return (
    <main className="py-4 sm:py-6 print:p-0">
      <Toolbar back={back} lang={lang} title={lang === "th" ? report.titleTh : report.title} shareUrl={`${proto}://${host}${back}`} />
      <ReportDocument
        report={report}
        views={views}
        dateEn={dateEn}
        dateTh={dateTh}
        appUrl={`${proto}://${host}${back}`}
        money={money}
        lang={lang}
        addressTh={addressTh}
      />
    </main>
  );
}
