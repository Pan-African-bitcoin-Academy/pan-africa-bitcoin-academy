"use client";

import { useState } from "react";

type Bias = "NEUTRAL" | "BULLISH" | "BEARISH";
type FieldKey =
  | "date"
  | "price"
  | "monthly"
  | "weekly"
  | "daily"
  | "structure"
  | "displacement"
  | "pdArrays"
  | "buyLiquidity"
  | "sellLiquidity"
  | "sweeps"
  | "drawOnLiquidity"
  | "rangeHigh"
  | "rangeLow"
  | "currentPrice"
  | "premiumDiscount"
  | "fourHour"
  | "oneHour"
  | "fifteenMinute"
  | "sessions"
  | "dxy"
  | "yields"
  | "fed"
  | "economicCalendar"
  | "fundamentals"
  | "bullishConfirmation"
  | "bullishTarget"
  | "bullishInvalidation"
  | "bearishConfirmation"
  | "bearishTarget"
  | "bearishInvalidation"
  | "mainReason"
  | "waitFor";

type ReportFields = Record<FieldKey, string>;

const initialFields: ReportFields = {
  date: "",
  price: "",
  monthly: "",
  weekly: "",
  daily: "",
  structure: "",
  displacement: "",
  pdArrays: "",
  buyLiquidity: "",
  sellLiquidity: "",
  sweeps: "",
  drawOnLiquidity: "",
  rangeHigh: "",
  rangeLow: "",
  currentPrice: "",
  premiumDiscount: "",
  fourHour: "",
  oneHour: "",
  fifteenMinute: "",
  sessions: "",
  dxy: "",
  yields: "",
  fed: "",
  economicCalendar: "",
  fundamentals: "",
  bullishConfirmation: "",
  bullishTarget: "",
  bullishInvalidation: "",
  bearishConfirmation: "",
  bearishTarget: "",
  bearishInvalidation: "",
  mainReason: "",
  waitFor: "",
};

const inputClass =
  "mt-2 w-full rounded-xl border border-white/10 bg-[#0b111b] px-3.5 py-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/10";

function Field({
  id,
  label,
  value,
  onChange,
  multiline = false,
  placeholder = "Add verified observations…",
}: {
  id: FieldKey;
  label: string;
  value: string;
  onChange: (id: FieldKey, value: string) => void;
  multiline?: boolean;
  placeholder?: string;
}) {
  return (
    <label htmlFor={id} className="block text-sm font-medium text-slate-300">
      {label}
      {multiline ? (
        <textarea
          id={id}
          value={value}
          onChange={(event) => onChange(id, event.target.value)}
          placeholder={placeholder}
          rows={3}
          className={`${inputClass} resize-y`}
        />
      ) : (
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(id, event.target.value)}
          placeholder={placeholder}
          className={inputClass}
        />
      )}
    </label>
  );
}

function Section({
  number,
  title,
  description,
  children,
}: {
  number: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5 shadow-xl shadow-black/10 sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300/20 bg-amber-300/10 text-xs font-bold text-amber-200">
          {number}
        </span>
        <div>
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          {description && <p className="mt-1 text-sm leading-6 text-slate-400">{description}</p>}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function reportText(fields: ReportFields, bias: Bias, confidence: string, equilibrium: string) {
  const value = (key: FieldKey) => fields[key].trim() || "Not entered";

  return [
    "GOLD (XAUUSD) DAILY BIAS REPORT",
    `Date / data timestamp: ${value("date")}`,
    `Current price: ${value("price")}`,
    `Primary bias: ${bias}`,
    `Confidence: ${confidence}`,
    "",
    "HIGHER-TIMEFRAME DIRECTION",
    `Monthly: ${value("monthly")}`,
    `Weekly: ${value("weekly")}`,
    `Daily: ${value("daily")}`,
    "",
    "INSTITUTIONAL MARKET STRUCTURE",
    `Structure / MSS / BOS / CISD: ${value("structure")}`,
    `Displacement: ${value("displacement")}`,
    `Important PD arrays: ${value("pdArrays")}`,
    "",
    "LIQUIDITY",
    `Buy-side liquidity: ${value("buyLiquidity")}`,
    `Sell-side liquidity: ${value("sellLiquidity")}`,
    `Liquidity swept: ${value("sweeps")}`,
    `Next draw on liquidity: ${value("drawOnLiquidity")}`,
    "",
    "PREMIUM / DISCOUNT",
    `Dealing range high / low: ${value("rangeHigh")} / ${value("rangeLow")}`,
    `Equilibrium: ${equilibrium || "Unavailable; enter a valid range"}`,
    `Current price / positioning: ${value("currentPrice")} / ${value("premiumDiscount")}`,
    "",
    "INTRADAY EXPECTATION",
    `4H: ${value("fourHour")}`,
    `1H: ${value("oneHour")}`,
    `15M: ${value("fifteenMinute")}`,
    `Sessions (EAT, UTC+3): ${value("sessions")}`,
    "",
    "MACROECONOMIC ENVIRONMENT",
    `DXY: ${value("dxy")}`,
    `US yields / real yields: ${value("yields")}`,
    `Federal Reserve: ${value("fed")}`,
    `Economic calendar: ${value("economicCalendar")}`,
    `Gold fundamentals: ${value("fundamentals")}`,
    "",
    "BULLISH SCENARIO",
    `Confirmation: ${value("bullishConfirmation")}`,
    `Target: ${value("bullishTarget")}`,
    `Invalidation: ${value("bullishInvalidation")}`,
    "",
    "BEARISH SCENARIO",
    `Confirmation: ${value("bearishConfirmation")}`,
    `Target: ${value("bearishTarget")}`,
    `Invalidation: ${value("bearishInvalidation")}`,
    "",
    "FINAL CONCLUSION",
    `Directional bias: ${bias}`,
    `Main reason: ${value("mainReason")}`,
    `What to wait for: ${value("waitFor")}`,
    "",
    "Note: This report is manually entered. Verify data and timestamps independently; it is not a trade recommendation.",
  ].join("\n");
}

export function JohnyohannesWorkbench() {
  const [fields, setFields] = useState<ReportFields>(initialFields);
  const [bias, setBias] = useState<Bias>("NEUTRAL");
  const [confidence, setConfidence] = useState("Low");
  const [copyStatus, setCopyStatus] = useState("");

  const updateField = (id: FieldKey, value: string) => {
    setFields((current) => ({ ...current, [id]: value }));
    setCopyStatus("");
  };

  const high = Number(fields.rangeHigh);
  const low = Number(fields.rangeLow);
  const equilibrium =
    fields.rangeHigh.trim() &&
    fields.rangeLow.trim() &&
    Number.isFinite(high) &&
    Number.isFinite(low) &&
    high >= low
      ? ((high + low) / 2).toLocaleString(undefined, { maximumFractionDigits: 4 })
      : "";

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(reportText(fields, bias, confidence, equilibrium));
      setCopyStatus("Report copied.");
    } catch {
      setCopyStatus("Could not copy the report. Check clipboard permissions and try again.");
    }
  };

  return (
    <div className="min-h-screen bg-[#080c12] px-4 py-10 text-slate-100 sm:px-6 lg:py-14">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 rounded-3xl border border-amber-300/15 bg-[radial-gradient(ellipse_at_top_right,_rgba(245,158,11,0.12),_transparent_45%),linear-gradient(135deg,_#141b25,_#0d121a)] p-6 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-amber-200/80">
                Standalone market workspace
              </p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Johnyohannes
              </h1>
              <p className="mt-2 text-base text-slate-300">ICT Gold (XAUUSD) daily bias workbench</p>
            </div>
            <span className="rounded-full border border-slate-600/70 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-300">
              Manual analysis · EAT (UTC+3)
            </span>
          </div>
          <div className="mt-6 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm leading-6 text-amber-100/90">
            No live market or macroeconomic feed is connected. Enter only data you have verified,
            include its timestamp, and leave unknown levels blank. This workspace does not generate
            trade signals.
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
          <div className="space-y-5">
            <Section number="01" title="Market snapshot" description="Record the source and timestamp with every quote.">
              <Field
                id="date"
                label="Data timestamp and source"
                value={fields.date}
                onChange={updateField}
                placeholder="e.g. 2026-12-31 14:30 EAT · provider"
              />
              <Field
                id="price"
                label="Verified XAUUSD price"
                value={fields.price}
                onChange={updateField}
                placeholder="No live price loaded"
              />
            </Section>

            <Section number="02" title="Higher-timeframe direction" description="Start with the monthly, weekly, and daily context before lower timeframes.">
              <Field id="monthly" label="Monthly structure and draw" value={fields.monthly} onChange={updateField} multiline />
              <Field id="weekly" label="Weekly structure, PWH / PWL" value={fields.weekly} onChange={updateField} multiline />
              <Field id="daily" label="Daily structure, PDH / PDL" value={fields.daily} onChange={updateField} multiline />
              <Field id="structure" label="BOS, MSS, CISD and swing structure" value={fields.structure} onChange={updateField} multiline />
              <Field id="displacement" label="Displacement and retracement evidence" value={fields.displacement} onChange={updateField} multiline />
              <Field id="pdArrays" label="Relevant PD arrays (range, timeframe, status)" value={fields.pdArrays} onChange={updateField} multiline />
            </Section>

            <Section number="03" title="Liquidity and dealing range" description="Use actual highs, lows, sweeps, and price levels; do not infer missing data.">
              <Field id="buyLiquidity" label="Buy-side liquidity (BSL)" value={fields.buyLiquidity} onChange={updateField} multiline />
              <Field id="sellLiquidity" label="Sell-side liquidity (SSL)" value={fields.sellLiquidity} onChange={updateField} multiline />
              <Field id="sweeps" label="Liquidity taken and reaction" value={fields.sweeps} onChange={updateField} multiline />
              <Field id="drawOnLiquidity" label="Next draw on liquidity" value={fields.drawOnLiquidity} onChange={updateField} multiline />
              <Field id="rangeHigh" label="Dealing-range high" value={fields.rangeHigh} onChange={updateField} placeholder="Numeric price" />
              <Field id="rangeLow" label="Dealing-range low" value={fields.rangeLow} onChange={updateField} placeholder="Numeric price" />
              <Field id="currentPrice" label="Current price used for range comparison" value={fields.currentPrice} onChange={updateField} placeholder="Numeric price" />
              <Field id="premiumDiscount" label="Positioning and reasoning" value={fields.premiumDiscount} onChange={updateField} multiline />
              <div className="rounded-xl border border-white/10 bg-[#0b111b] p-4 text-sm sm:col-span-2">
                <span className="text-slate-400">Calculated equilibrium (50%): </span>
                <span className="font-semibold tabular-nums text-amber-200">{equilibrium || "Enter valid numeric range high and low"}</span>
              </div>
            </Section>

            <Section number="04" title="Intraday and session context" description="Check session highs and lows against the same verified data source.">
              <Field id="fourHour" label="4H structure" value={fields.fourHour} onChange={updateField} multiline />
              <Field id="oneHour" label="1H structure" value={fields.oneHour} onChange={updateField} multiline />
              <Field id="fifteenMinute" label="15M confirmation" value={fields.fifteenMinute} onChange={updateField} multiline />
              <Field id="sessions" label="Asia, London, New York (EAT) and session sweeps" value={fields.sessions} onChange={updateField} multiline />
            </Section>

            <Section number="05" title="Macro and fundamentals" description="Separate confirmed releases and events from expectations or speculation.">
              <Field id="dxy" label="DXY direction and relevant levels" value={fields.dxy} onChange={updateField} multiline />
              <Field id="yields" label="US 2Y / 10Y and real yields" value={fields.yields} onChange={updateField} multiline />
              <Field id="fed" label="Federal Reserve and rate expectations" value={fields.fed} onChange={updateField} multiline />
              <Field id="economicCalendar" label="Economic calendar: actual vs. forecast" value={fields.economicCalendar} onChange={updateField} multiline />
              <Field id="fundamentals" label="Geopolitical, central-bank and physical-demand factors" value={fields.fundamentals} onChange={updateField} multiline />
            </Section>

            <Section number="06" title="Independent scenarios" description="Define confirmation, target, and invalidation for each scenario.">
              <Field id="bullishConfirmation" label="Bullish confirmation" value={fields.bullishConfirmation} onChange={updateField} multiline />
              <Field id="bullishTarget" label="Bullish liquidity target" value={fields.bullishTarget} onChange={updateField} multiline />
              <Field id="bullishInvalidation" label="Bullish invalidation" value={fields.bullishInvalidation} onChange={updateField} multiline />
              <Field id="bearishConfirmation" label="Bearish confirmation" value={fields.bearishConfirmation} onChange={updateField} multiline />
              <Field id="bearishTarget" label="Bearish liquidity target" value={fields.bearishTarget} onChange={updateField} multiline />
              <Field id="bearishInvalidation" label="Bearish invalidation" value={fields.bearishInvalidation} onChange={updateField} multiline />
            </Section>
          </div>

          <aside className="h-fit space-y-5 lg:sticky lg:top-6">
            <section className="rounded-2xl border border-white/10 bg-[#111821]/90 p-5 shadow-xl shadow-black/10 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Report conclusion</p>
              <label htmlFor="bias" className="mt-5 block text-sm font-medium text-slate-300">
                Primary directional bias
                <select
                  id="bias"
                  value={bias}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "NEUTRAL" || value === "BULLISH" || value === "BEARISH") {
                      setBias(value);
                    }
                    setCopyStatus("");
                  }}
                  className={inputClass}
                >
                  <option value="NEUTRAL">Neutral — insufficient confirmation</option>
                  <option value="BULLISH">Bullish</option>
                  <option value="BEARISH">Bearish</option>
                </select>
              </label>
              <label htmlFor="confidence" className="mt-4 block text-sm font-medium text-slate-300">
                Evidence confidence (not a probability)
                <select
                  id="confidence"
                  value={confidence}
                  onChange={(event) => {
                    setConfidence(event.target.value);
                    setCopyStatus("");
                  }}
                  className={inputClass}
                >
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                </select>
              </label>
              <div className="mt-4 space-y-4">
                <Field id="mainReason" label="Main reason for the bias" value={fields.mainReason} onChange={updateField} multiline />
                <Field id="waitFor" label="What must happen before acting?" value={fields.waitFor} onChange={updateField} multiline />
              </div>
              <button
                type="button"
                onClick={copyReport}
                className="mt-5 w-full rounded-xl bg-amber-300 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-100 focus:ring-offset-2 focus:ring-offset-[#111821]"
              >
                Copy structured report
              </button>
              <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm text-slate-300">
                {copyStatus}
              </p>
            </section>

            <section className="rounded-2xl border border-sky-300/15 bg-sky-300/[0.05] p-5 text-sm leading-6 text-slate-300">
              <h2 className="font-semibold text-sky-100">Evidence checklist</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 marker:text-sky-300/70">
                <li>Higher timeframes guide lower-timeframe interpretation.</li>
                <li>A liquidity sweep alone does not confirm a reversal.</li>
                <li>Record actual levels, source, timeframe, and timestamp.</li>
                <li>If evidence conflicts or is missing, keep the bias neutral.</li>
                <li>Do not treat this report as a trade recommendation.</li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
