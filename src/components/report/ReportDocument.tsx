import { LogoMark } from "../icons";
import { PERMITS_NOTE, type PermitStage, type PermitStep } from "@/lib/permits";
import { formatPerWah, formatTHB } from "@/lib/value/format";
import {
  DISCLAIMER,
  DISCLAIMER_TH,
  fmt,
  statusWord,
  type Elevation,
  type MoneySummary,
  type Report,
  type ReportDesign,
  type SitePlan,
} from "./data";
import { ElevationLegend, ElevationSvg } from "./ElevationSvg";
import { formatRaiNganWah, translate, type Locale } from "@/lib/i18n";
import { PlanLegend, SitePlanSvg } from "./SitePlanSvg";

export interface ReportViews {
  plan: SitePlan;
  /** Front and side elevations per design id. */
  elevations: Record<string, { front: Elevation; side: Elevation }>;
  mainRoad: { name: string; widthM: number };
}

interface Props {
  report: Report;
  views: ReportViews;
  dateEn: string;
  dateTh: string;
  /** Absolute link back to this plot in the app. */
  appUrl: string;
  /** Land value and pro forma for the selected design; null when the value data could not be read. */
  money: MoneySummary | null;
  /** Thai leads in "th"; English leads otherwise. Both languages stay on the page. */
  lang: Locale;
  /** The plot's address in Thai, when the lookup found one. */
  addressTh?: string | null;
}

const STAGE: Record<PermitStage, { en: string; th: string }> = {
  "before-design": { en: "Before design", th: "ก่อนออกแบบ" },
  "before-permit": { en: "Before the building permit", th: "ก่อนขออนุญาต" },
  permit: { en: "Building permit", th: "ขออนุญาตก่อสร้าง" },
  construction: { en: "During construction", th: "ระหว่างก่อสร้าง" },
  completion: { en: "At completion", th: "เมื่อก่อสร้างเสร็จ" },
  sales: { en: "Before selling units", th: "ก่อนขายห้องชุด" },
};

const STATUS_CLS: Record<string, string> = {
  pass: "bg-good/12 text-[color:oklch(0.45_0.13_155)]",
  fail: "bg-overdue/12 text-[color:var(--overdue)]",
  ignored: "bg-muted text-muted-foreground",
  "needs-input": "bg-soon/15 text-[color:oklch(0.48_0.13_65)]",
  "not-checked": "bg-soon/15 text-[color:oklch(0.48_0.13_65)]",
  info: "bg-primary/10 text-primary",
};

function Status({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${STATUS_CLS[status] ?? STATUS_CLS.info}`}>
      {statusWord(status)}
    </span>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <span lang="th" className="report-th text-muted-foreground">
      {children}
    </span>
  );
}

/** A label in both languages: the page language first, the other one muted after it. */
function Bi({ en, th, lang }: { en: React.ReactNode; th: React.ReactNode; lang: Locale }) {
  return lang === "th" ? (
    <>
      <span lang="th" className="report-th">{th}</span> <span className="text-muted-foreground">· {en}</span>
    </>
  ) : (
    <>
      {en} <Th>· {th}</Th>
    </>
  );
}

function SectionHead({ n, label, en, th, lead, lang }: { n: number; label?: string; en: string; th: string; lead?: string; lang: Locale }) {
  return (
    <header className="mb-5 border-b pb-3">
      <p lang={lang} className="report-kicker text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">
        {label ?? translate(lang, "report.section", { n })}
      </p>
      <h2 className="mt-1 font-heading text-[26px] leading-tight font-extrabold tracking-tight">
        <Bi en={en} th={th} lang={lang} />
      </h2>
      {lead && <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{lead}</p>}
    </header>
  );
}

export function ReportDocument({ report, views, dateEn, dateTh, appUrl, money, lang, addressTh }: Props) {
  const best = report.designs.find((d) => d.selected) ?? report.designs[0];
  const cap = report.headlines[0];
  const height = report.headlines[2];
  return (
    <article className="report-paper">
      <Cover
        report={report}
        views={views}
        dateEn={dateEn}
        dateTh={dateTh}
        best={best}
        cap={cap.value}
        height={height.value}
        appUrl={appUrl}
        lang={lang}
        addressTh={addressTh}
      />
      <RulesSection report={report} lang={lang} />
      <DesignsSection report={report} views={views} lang={lang} />
      <PermitsSection steps={report.permits} designName={best?.name} lang={lang} />
      {money && <MoneySection money={money} lang={lang} />}
      <SourcesSection report={report} appUrl={appUrl} lang={lang} />
    </article>
  );
}

function Cover({
  report,
  views,
  dateEn,
  dateTh,
  best,
  cap,
  height,
  appUrl,
  lang,
  addressTh,
}: {
  report: Report;
  views: ReportViews;
  dateEn: string;
  dateTh: string;
  best?: ReportDesign;
  cap: string;
  height: string;
  appUrl: string;
  lang: Locale;
  addressTh?: string | null;
}) {
  const units = best?.stats.find((s) => s.label === "Units" || s.label === "Hotel rooms");
  const facts: { k: string; th: string; v: React.ReactNode }[] = [
    {
      k: "Plot area",
      th: "เนื้อที่",
      v: (
        <>
          {fmt(report.plotAreaSqm)} sqm
          <span className="block text-xs font-normal text-muted-foreground">
            {fmt(report.raiDecimal, 2)} rai · <span lang="th" className="report-th">{formatRaiNganWah(report.plotAreaSqm, "th")}</span>
          </span>
        </>
      ),
    },
    {
      k: "Zone",
      th: "ผังเมืองรวม",
      v: (
        <>
          <span lang="th" className="report-th">ย.8</span>
          <span className="block text-xs font-normal text-muted-foreground">High-density residential, Bangkok City Plan 2013</span>
        </>
      ),
    },
    {
      k: "Building type",
      th: "ประเภทอาคาร",
      v: (
        <>
          {report.buildingType}
          <span lang="th" className="report-th block text-xs font-normal text-muted-foreground">{report.buildingTypeTh}</span>
        </>
      ),
    },
    {
      k: report.roads.length > 1 ? "Roads" : "Road",
      th: "ถนน",
      v: report.roads.length ? (
        report.roads.map((r) => (
          <span key={r.name} className="block">
            {r.name} <span className="text-xs font-normal text-muted-foreground">{fmt(r.widthM, r.widthM % 1 ? 1 : 0)} m wide</span>
          </span>
        ))
      ) : (
        <span className="text-muted-foreground">No road picked</span>
      ),
    },
  ];
  return (
    <section className="report-page flex flex-col" aria-label="Cover">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <LogoMark size={34} />
          <span className="font-heading text-xl font-extrabold tracking-tight">
            Plotline<span className="text-primary">.</span>
          </span>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          {lang === "th" ? (
            <>
              <p lang="th" className="report-th font-semibold text-foreground">รายงานสำหรับลูกค้า</p>
              <p>Client report</p>
              <p lang="th" className="report-th mt-1">{dateTh}</p>
              <p className="tabular-nums">{dateEn}</p>
            </>
          ) : (
            <>
              <p className="font-semibold text-foreground">Client report</p>
              <p lang="th" className="report-th">รายงานสำหรับลูกค้า</p>
              <p className="mt-1 tabular-nums">{dateEn}</p>
              <p lang="th" className="report-th">{dateTh}</p>
            </>
          )}
        </div>
      </div>

      <div className="mt-10">
        <p lang={lang} className="report-kicker text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
          {translate(lang, "report.kicker")}
        </p>
        {lang === "th" ? (
          <>
            <h1 lang="th" className="report-th mt-2 font-heading text-[40px] leading-[1.15] font-extrabold tracking-tight text-balance">
              {report.titleTh}
            </h1>
            <p className="mt-1 text-lg text-muted-foreground">{report.title}</p>
          </>
        ) : (
          <>
            <h1 className="mt-2 font-heading text-[40px] leading-[1.05] font-extrabold tracking-tight text-balance">{report.title}</h1>
            <p lang="th" className="report-th mt-1 text-lg text-muted-foreground">{report.titleTh}</p>
          </>
        )}
        {addressTh && (
          <p className="mt-2 text-sm">
            <span className="text-muted-foreground">{translate(lang, "report.address")}: </span>
            <span lang="th" className="report-th">{addressTh}</span>
          </p>
        )}
      </div>

      <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-y py-4 sm:grid-cols-4 print:grid-cols-4">
        {facts.map((f) => (
          <div key={f.k} className="min-w-0">
            <dt className="text-[11px] text-muted-foreground">
              <Bi en={f.k} th={f.th} lang={lang} />
            </dt>
            <dd className="mt-0.5 font-heading text-[15px] font-bold">{f.v}</dd>
          </div>
        ))}
      </dl>

      <figure className="mt-6 flex-1">
        <div className="rounded-2xl border bg-[oklch(0.99_0.003_95)] p-3">
          <SitePlanSvg plan={views.plan} maxHeight={430} />
        </div>
        <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <PlanLegend hasFootprint={views.plan.footprint.length > 0} />
          <a href={appUrl} className="text-[11px] font-medium text-primary underline underline-offset-2">
            See it from the street in Plotline
          </a>
        </figcaption>
      </figure>

      <div className="mt-6 rounded-2xl bg-primary/8 p-4">
        <p lang={lang} className="report-kicker text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">
          {translate(lang, "report.inShort")}
        </p>
        <p className="mt-1 font-heading text-lg leading-snug font-bold text-balance">
          Up to {cap} sqm of floor area and {height} m of height.
          {best && !best.isReference && (
            <>
              {" "}
              The {best.name.toLowerCase()} design fits {best.stats.find((s) => s.label === "Floors")?.value} floors
              {units ? `, ${units.value} ${units.label.toLowerCase()}` : ""}, and{" "}
              {best.passes ? `passes all ${best.scoredCount} checks` : `passes ${best.passCount} of ${best.scoredCount} checks`}.
            </>
          )}
        </p>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        <Bi en={DISCLAIMER} th={DISCLAIMER_TH} lang={lang} />
      </p>
    </section>
  );
}

function RulesSection({ report, lang }: { report: Report; lang: Locale }) {
  return (
    <section className="report-page" aria-labelledby="s1">
      <div id="s1">
        <SectionHead
          n={1}
          lang={lang}
          en="What the rules allow"
          th="สิ่งที่กฎหมายอนุญาต"
          lead="The limits for this plot under zone ย.8 and the building laws, worked out from its shape and the road it faces."
        />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3">
        {report.headlines.map((h, i) => (
          <div key={h.label} className={`rounded-2xl border p-3.5 ${i === 0 ? "col-span-2 bg-primary/6 sm:col-span-1 print:col-span-1" : ""}`}>
            <p className="text-[11px] text-muted-foreground">
              <Bi en={h.label} th={h.labelTh} lang={lang} />
            </p>
            <p className="mt-1 font-heading text-[26px] leading-none font-extrabold tabular-nums">
              {h.value}
              {h.unit && <span className="ml-1 text-sm font-bold text-muted-foreground">{h.unit}</span>}
            </p>
            {h.note && <p className="mt-1.5 text-[11px] text-muted-foreground">{h.note}</p>}
          </div>
        ))}
      </div>

      {report.binding && (
        <div className="mt-4 rounded-2xl border-l-4 border-primary bg-muted/70 p-4">
          <p className="text-xs font-semibold">
            <Bi en="What sets the floor area cap" th="ข้อกำหนดที่จำกัดพื้นที่อาคารรวม" lang={lang} />
          </p>
          <p className="mt-1 font-heading text-base font-bold">{report.binding.reason}</p>
          {report.binding.citation && <p className="mt-1 text-xs text-muted-foreground">Source: {report.binding.citation}</p>}
        </div>
      )}

      <h3 className="mt-7 mb-2 text-sm font-semibold">
        <Bi en="Every rule applied" th="ข้อกำหนดทั้งหมด" lang={lang} />
      </h3>
      <table className="report-table">
        <thead>
          <tr>
            <th className="w-[34%]">{translate(lang, "report.rule")}</th>
            <th>{translate(lang, "report.thisPlot")}</th>
            <th className="w-[64px]">{translate(lang, "report.status")}</th>
            <th className="w-[30%]">{translate(lang, "report.source")}</th>
          </tr>
        </thead>
        <tbody>
          {report.rules.map((r) => (
            <tr key={r.id}>
              <td>
                {lang === "th" ? (
                  <>
                    <span lang="th" className="report-th font-medium">{r.nameTh}</span>
                    <span className="block text-[10.5px] text-muted-foreground">{r.nameEn}</span>
                  </>
                ) : (
                  <>
                    <span className="font-medium">{r.nameEn}</span>
                    <span lang="th" className="report-th block text-[10.5px] text-muted-foreground">{r.nameTh}</span>
                  </>
                )}
              </td>
              <td className="tabular-nums">{r.value}</td>
              <td>
                <Status status={r.status} />
              </td>
              <td className="text-[10.5px] text-muted-foreground">
                {r.citation}
                {r.confidence !== "verified" && <span className="block italic">{r.confidence === "secondary" ? "Secondary source" : "Our reading"}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function DesignsSection({ report, views, lang }: { report: Report; views: ReportViews; lang: Locale }) {
  return (
    <section className="report-page" aria-labelledby="s2">
      <div id="s2">
        <SectionHead
          n={2}
          lang={lang}
          en="Concept designs"
          th="แบบร่างอาคาร"
          lead="Massing studies drawn inside the legal envelope, each checked rule by rule. The envelope reference shows the most the rules allow and is not a design."
        />
      </div>
      <div className="space-y-10">
        {report.designs.map((d, i) => (
          <DesignBlock key={d.id} d={d} views={views} breakBefore={i > 0} lang={lang} />
        ))}
      </div>
    </section>
  );
}

function DesignBlock({ d, views, breakBefore, lang }: { d: ReportDesign; views: ReportViews; breakBefore: boolean; lang: Locale }) {
  const el = views.elevations[d.id];
  const hasRetail = !!el?.front.blocks.some((b) => b.retail);
  return (
    <div className={breakBefore ? "print:break-before-page" : ""}>
      <div className="break-inside-avoid">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-heading text-xl font-extrabold tracking-tight">
            {d.name}
            {d.selected && !d.isReference && (
              <span className="ml-2 rounded-full bg-primary/12 px-2 py-0.5 align-middle font-sans text-[11px] font-semibold text-primary">Selected</span>
            )}
          </h3>
          {d.isReference ? (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">For comparison</span>
          ) : (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${d.passes ? STATUS_CLS.pass : STATUS_CLS.fail}`}
            >
              {d.passes ? `Passes all ${d.scoredCount} checks` : `Passes ${d.passCount} of ${d.scoredCount} checks`}
            </span>
          )}
        </div>
        {!d.passes && !d.isReference && d.failReason && <p className="mt-1 text-sm text-[color:var(--overdue)]">Fails: {d.failReason}</p>}
        <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2.5 rounded-2xl border p-3.5 sm:grid-cols-5 print:grid-cols-5">
          {d.stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className="text-[10.5px] text-muted-foreground">
                {s.labelTh !== s.label ? <Bi en={s.label} th={s.labelTh} lang={lang} /> : s.label}
              </dt>
              <dd className="font-heading text-[15px] font-bold tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
        {el && (
          <figure className="mt-3">
            <div className="rounded-2xl border bg-[oklch(0.99_0.003_95)] p-3">
              <ElevationSvg front={el.front} side={el.side} roadWidthM={views.mainRoad.widthM} roadName={views.mainRoad.name} />
            </div>
            <figcaption className="mt-2">
              <ElevationLegend hasRetail={hasRetail} />
            </figcaption>
          </figure>
        )}
      </div>
      {d.checks.length > 0 && (
        <table className="report-table mt-4">
          <thead>
            <tr>
              <th className="w-[30%]">{translate(lang, "report.check")}</th>
              <th>{translate(lang, "report.thisDesign")}</th>
              <th>{translate(lang, "report.limit")}</th>
              <th className="w-[64px]">{translate(lang, "report.result")}</th>
              <th className="w-[22%]">{translate(lang, "report.source")}</th>
            </tr>
          </thead>
          <tbody>
            {d.checks.map((c) => (
              <tr key={c.ruleId}>
                <td className="font-medium">
                  {c.label}
                  {c.binding && <span className="ml-1 text-[10px] font-semibold text-primary">binding</span>}
                  {c.note && <span className="block text-[10.5px] font-normal text-muted-foreground">{c.note}</span>}
                </td>
                <td className="tabular-nums">{c.actual}</td>
                <td className="tabular-nums">{c.limit}</td>
                <td>
                  <Status status={c.status} />
                </td>
                <td className="text-[10.5px] text-muted-foreground">{c.citation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const APPLIES: Record<PermitStep["applies"], { label: string; cls: string }> = {
  yes: { label: "Needed", cls: "bg-primary/12 text-primary" },
  check: { label: "Check", cls: STATUS_CLS["needs-input"] },
  no: { label: "Not needed", cls: "bg-muted text-muted-foreground" },
};

function PermitsSection({ steps, designName, lang }: { steps: PermitStep[]; designName?: string; lang: Locale }) {
  const shown = steps.filter((s) => s.applies !== "no");
  const skipped = steps.filter((s) => s.applies === "no");
  const stages = [...new Set(shown.map((s) => s.stage))];
  return (
    <section className="report-page" aria-labelledby="s3">
      <div id="s3">
        <SectionHead
          n={3}
          lang={lang}
          en="Permits path"
          th="ขั้นตอนการขออนุญาต"
          lead={`The approvals, registrations and official services a project like this needs, in order${designName ? `, for the ${designName.toLowerCase()} design` : ""}.`}
        />
      </div>
      {stages.map((stage) => (
        <div key={stage} className="mb-5 break-inside-avoid-page">
          <h3 className="mb-2 text-sm font-semibold">
            <Bi en={STAGE[stage].en} th={STAGE[stage].th} lang={lang} />
          </h3>
          <ol className="relative space-y-3 border-l-2 border-primary/25 pl-5">
            {shown
              .filter((s) => s.stage === stage)
              .map((s) => (
                <li key={s.id} className="relative break-inside-avoid">
                  <span className="absolute top-0 -left-[33px] grid size-6 place-items-center rounded-full bg-primary font-heading text-[11px] font-bold text-primary-foreground tabular-nums">
                    {s.order}
                  </span>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold">{s.title}</p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${APPLIES[s.applies].cls}`}>{APPLIES[s.applies].label}</span>
                  </div>
                  <p className="mt-0.5 text-xs">
                    {s.agency}
                    {s.agencyTh && (
                      <>
                        {" "}
                        <Th>· {s.agencyTh}</Th>
                      </>
                    )}
                    {s.duration && <span className="text-muted-foreground"> · {s.duration}</span>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{s.reason}</p>
                  {s.documents.length > 0 && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">Documents:</span> {s.documents.join("; ")}
                    </p>
                  )}
                </li>
              ))}
          </ol>
        </div>
      ))}
      {skipped.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Not needed here:</span> {skipped.map((s) => s.title).join("; ")}.
        </p>
      )}
      <p className="mt-3 rounded-xl bg-soon/10 p-3 text-xs">{PERMITS_NOTE}</p>
    </section>
  );
}

function MoneySection({ money, lang }: { money: MoneySummary; lang: Locale }) {
  const { land, proForma: pf } = money;
  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: "Land", value: formatTHB(pf.landCostTHB) },
    { label: "Transfer fee", value: formatTHB(pf.acquisitionFeesTHB) },
    { label: "Construction", value: formatTHB(pf.constructionCostTHB) },
    { label: "Soft costs", value: formatTHB(pf.softCostTHB) },
    ...(pf.salesCostTHB !== null ? [{ label: "Sales cost", value: formatTHB(pf.salesCostTHB) }] : []),
    { label: "Total cost", value: formatTHB(pf.totalCostTHB), strong: true },
    ...(pf.revenueTHB !== null ? [{ label: "Revenue", value: formatTHB(pf.revenueTHB) }] : []),
    ...(pf.grossMarginTHB !== null
      ? [
          {
            label: "Gross margin",
            value: `${pf.grossMarginTHB < 0 ? "Loss " : ""}${formatTHB(pf.grossMarginTHB)}${pf.grossMarginPct !== null ? ` (${Math.round(pf.grossMarginPct * 1000) / 10}%)` : ""}`,
            strong: true,
          },
        ]
      : []),
    ...(pf.residualLandValueTHB !== null
      ? [
          {
            label: "Residual land value",
            value: `${formatTHB(pf.residualLandValueTHB)}${pf.residualPerSqWah !== null ? `, ${formatPerWah(pf.residualPerSqWah)}` : ""}`,
          },
        ]
      : []),
  ];
  const m = land.marketValueTHB;
  return (
    <section className="report-page" aria-labelledby="s3b">
      <div id="s3b">
        <SectionHead
          n={3}
          lang={lang}
          label={translate(lang, "report.section", { n: "3b" })}
          en="Land and money"
          th="มูลค่าที่ดินและต้นทุน"
          lead={`A rough land value and a quick pro forma for the ${money.designName.toLowerCase()} design, at Plotline's default assumptions.`}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <div className="min-w-0 rounded-2xl border p-4">
          <h3 className="text-sm font-semibold">
            <Bi en="Land value" th="มูลค่าที่ดิน" lang={lang} />
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{fmt(land.plotAreaSqWah)} sq wah</p>
          <dl className="mt-3 space-y-3">
            <div>
              <dt className="text-[11px] text-muted-foreground">
                <Bi en="Official appraisal" th="ราคาประเมินกรมธนารักษ์" lang={lang} />
              </dt>
              <dd className="font-heading text-[22px] leading-tight font-extrabold tabular-nums">
                {land.appraisedValueTHB !== null ? formatTHB(land.appraisedValueTHB) : "No rate found"}
              </dd>
              {land.appraisalPerSqWah !== null && land.roadUsed && (
                <p className="text-[11px] text-muted-foreground">
                  {formatPerWah(land.appraisalPerSqWah)}, {land.roadUsed.nameEn}
                </p>
              )}
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">
                <Bi en="Market estimate" th="ราคาตลาดโดยประมาณ" lang={lang} />
              </dt>
              <dd className="font-heading text-[22px] leading-tight font-extrabold tabular-nums">{formatTHB(m.mid)}</dd>
              <p className="text-[11px] text-muted-foreground">
                Range {formatTHB(m.low)} to {formatTHB(m.high)}, {land.marketRange.area}
              </p>
            </div>
          </dl>
          {land.notes.length > 0 && (
            <ul className="mt-3 space-y-1 text-[11px] text-muted-foreground">
              {land.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0 rounded-2xl border p-4">
          <h3 className="text-sm font-semibold">
            <Bi en="Quick pro forma" th="ประมาณการต้นทุนและรายได้" lang={lang} />
          </h3>
          <dl className="mt-2 divide-y text-xs">
            {rows.map((r) => (
              <div key={r.label} className={`flex justify-between gap-3 py-1.5 ${r.strong ? "font-semibold" : ""}`}>
                <dt className={r.strong ? "" : "text-muted-foreground"}>{r.label}</dt>
                <dd className="text-right font-heading tabular-nums">{r.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-1.5 text-xs font-semibold">Assumptions used</h3>
          <dl className="space-y-0.5 text-[11px]">
            {money.basis.map((b) => (
              <div key={b.label} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{b.label}</dt>
                <dd className="text-right tabular-nums">{b.value}</dd>
              </div>
            ))}
          </dl>
          {pf.notes.length > 0 && (
            <ul className="mt-2 space-y-1 text-[11px] text-muted-foreground">
              {pf.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="mb-1.5 text-xs font-semibold">Sources</h3>
          <ul className="space-y-1 text-[11px] text-muted-foreground">
            {money.sources.map((s) => (
              <li key={s.id}>
                <a href={s.url} className="underline decoration-primary/40 underline-offset-2">
                  {s.title}
                </a>
                , {s.publisher}, {s.date}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-4 rounded-xl bg-soon/10 p-3 text-xs">{pf.disclaimer} Change the assumptions in Plotline to test your own numbers.</p>
    </section>
  );
}

function SourcesSection({ report, appUrl, lang }: { report: Report; appUrl: string; lang: Locale }) {
  return (
    <section className="report-page" aria-labelledby="s4">
      <div id="s4">
        <SectionHead n={4} lang={lang} en="Assumptions and sources" th="สมมติฐานและแหล่งอ้างอิง" />
      </div>
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] print:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">
            <Bi en="Assumptions" th="สมมติฐาน" lang={lang} />
          </h3>
          <dl className="divide-y rounded-2xl border text-xs">
            {report.assumptions.map((a) => (
              <div key={a.label} className="flex justify-between gap-3 px-3 py-2">
                <dt className="text-muted-foreground">{a.label}</dt>
                <dd className="text-right font-medium tabular-nums">{a.value}</dd>
              </div>
            ))}
          </dl>
          {report.ignoredRules.length > 0 && (
            <p className="mt-3 rounded-xl bg-overdue/8 p-3 text-xs">
              <span className="font-semibold">Rules switched off:</span> {report.ignoredRules.join(", ")}. The results are not a legal envelope.
            </p>
          )}
          {report.warnings.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
              {report.warnings.map((w) => (
                <li key={w} className="rounded-xl bg-muted/70 p-2.5">
                  {w}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold">
            <Bi en="Sources" th="แหล่งอ้างอิง" lang={lang} />
          </h3>
          <ul className="space-y-2.5 text-xs">
            {report.sources.map((s) => (
              <li key={s.document}>
                <p className="font-medium">
                  {s.url ? (
                    <a href={s.url} className="underline decoration-primary/40 underline-offset-2">
                      {s.document}
                    </a>
                  ) : (
                    s.document
                  )}
                </p>
                {s.clauses.length > 0 && <p className="text-muted-foreground">{s.clauses.join("; ")}</p>}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-8 rounded-2xl border-2 border-foreground/80 p-4 break-inside-avoid">
        <p className="font-heading text-lg font-extrabold">{DISCLAIMER}</p>
        <p lang="th" className="report-th text-sm text-muted-foreground">{DISCLAIMER_TH}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Plotline reads the 2013 Bangkok City Plan and the building laws as of its research date and applies them to the plot as drawn. Plot
          lines, road widths and the law can differ on the ground. Before you buy, design or apply, confirm with a licensed architect or
          engineer, the district office and the title deed.
        </p>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Open this plot in Plotline:{" "}
        <a href={appUrl} className="break-all text-primary underline underline-offset-2">
          {appUrl.length > 90 ? `${appUrl.slice(0, 88)}...` : appUrl}
        </a>
      </p>
    </section>
  );
}
