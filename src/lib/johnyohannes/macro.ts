import type { BiasDirection, EconomicEvent, MacroNewsItem, MacroSnapshot } from "./types";
import { formatEatTimestamp } from "./ict/sessions";
import { detectMarketStructure, detectSwingPoints } from "./ict/structure";
import { aggregateHourlyTo4H, fetchYahooChart } from "./yahoo";

const HIGH_IMPACT_KEYWORDS = [
  "cpi",
  "core cpi",
  "pce",
  "core pce",
  "nonfarm",
  "nfp",
  "unemployment",
  "hourly earnings",
  "ppi",
  "gdp",
  "retail sales",
  "ism manufacturing",
  "ism services",
  "fomc",
  "federal reserve",
  "fed",
  "jobless claims",
];

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<unknown | null> {
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

async function fetchDxy(): Promise<MacroSnapshot["dxy"]> {
  const tdKey = process.env.TWELVEDATA_API_KEY?.trim();
  if (tdKey) {
    const url = `https://api.twelvedata.com/time_series?symbol=DXY&interval=1h&outputsize=48&apikey=${encodeURIComponent(tdKey)}`;
    const payload = (await fetchJsonWithTimeout(url)) as {
      status?: string;
      values?: { datetime: string; open: string; high: string; low: string; close: string }[];
    } | null;

    if (payload?.status === "ok" && Array.isArray(payload.values) && payload.values.length >= 2) {
      const latest = Number(payload.values[0].close);
      const prev = Number(payload.values[payload.values.length - 1].close);
      const highs = payload.values.map((v) => Number(v.high)).filter(Number.isFinite);
      const lows = payload.values.map((v) => Number(v.low)).filter(Number.isFinite);
      if (Number.isFinite(latest) && Number.isFinite(prev) && prev > 0) {
        const changePct = ((latest - prev) / prev) * 100;
        const direction: BiasDirection =
          changePct > 0.12 ? "BULLISH" : changePct < -0.12 ? "BEARISH" : "NEUTRAL";
        return {
          available: true,
          provider: "Twelve Data",
          price: Number(latest.toFixed(3)),
          changePercent: Number(changePct.toFixed(2)),
          direction,
          recentHigh: highs.length ? Math.max(...highs) : null,
          recentLow: lows.length ? Math.min(...lows) : null,
          goldRelation:
            direction === "BULLISH"
              ? "OPPOSES_GOLD"
              : direction === "BEARISH"
                ? "SUPPORTS_GOLD"
                : "NEUTRAL",
          note: `DXY ${direction.toLowerCase()} (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}% over 48H).`,
        };
      }
    }
  }

  // Free fallback: Yahoo Finance DX-Y.NYB with 1D / 4H / 1H ICT structure
  try {
    const [dxy1D, dxy1H] = await Promise.all([
      fetchYahooChart("DX-Y.NYB", "1d", "6mo"),
      fetchYahooChart("DX-Y.NYB", "1h", "1mo"),
    ]);
    const dxy4H = aggregateHourlyTo4H(dxy1H.candles);
    if (dxy1H.price !== null && dxy1H.candles.length >= 2) {
      const latest = dxy1H.price;
      const prev = dxy1H.candles[Math.max(0, dxy1H.candles.length - 48)].open;
      const changePct = prev > 0 ? ((latest - prev) / prev) * 100 : 0;

      const s1D = detectMarketStructure(dxy1D.candles, detectSwingPoints(dxy1D.candles, "1D"), "1D");
      const s4H = detectMarketStructure(dxy4H, detectSwingPoints(dxy4H, "4H"), "4H");
      const s1H = detectMarketStructure(dxy1H.candles, detectSwingPoints(dxy1H.candles, "1H"), "1H");

      const direction: BiasDirection =
        s1D.direction !== "NEUTRAL"
          ? s1D.direction
          : changePct > 0.12
            ? "BULLISH"
            : changePct < -0.12
              ? "BEARISH"
              : "NEUTRAL";

      return {
        available: true,
        provider: "Yahoo Finance (DX-Y.NYB)",
        price: Number(latest.toFixed(3)),
        changePercent: Number(changePct.toFixed(2)),
        direction,
        recentHigh: Math.max(...dxy1H.candles.slice(-48).map((c) => c.high)),
        recentLow: Math.min(...dxy1H.candles.slice(-48).map((c) => c.low)),
        goldRelation:
          direction === "BULLISH"
            ? "OPPOSES_GOLD"
            : direction === "BEARISH"
              ? "SUPPORTS_GOLD"
              : "NEUTRAL",
        structureSummary: `1D: ${s1D.direction} (${s1D.structureLabel}) · 4H: ${s4H.direction} · 1H: ${s1H.direction}`,
        smtDivergence: null,
        note: `DXY ${direction.toLowerCase()} (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}% over 48H).`,
      };
    }
  } catch {
    // Fall through to unavailable
  }

  return {
    available: false,
    provider: null,
    price: null,
    changePercent: null,
    direction: "NEUTRAL",
    recentHigh: null,
    recentLow: null,
    goldRelation: "UNAVAILABLE",
    note: "DATA UNAVAILABLE — configure TWELVEDATA_API_KEY or check Yahoo Finance DX-Y.NYB.",
  };
}

async function fetchFredSeries(seriesId: string, apiKey: string) {
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${encodeURIComponent(apiKey)}&file_type=json&sort_order=desc&limit=5`;
  const payload = (await fetchJsonWithTimeout(url)) as {
    observations?: { date: string; value: string }[];
  } | null;

  const valid = (payload?.observations ?? [])
    .map((o) => ({ date: o.date, value: Number(o.value) }))
    .filter((o) => Number.isFinite(o.value));

  if (valid.length === 0) return { value: null, changeBps: null, date: null };
  const latest = valid[0];
  const prev = valid[1];
  const changeBps = prev ? Math.round((latest.value - prev.value) * 100) : null;
  return { value: latest.value, changeBps, date: latest.date };
}

async function fetchYields(): Promise<MacroSnapshot["yields"]> {
  const fredKey = process.env.FRED_API_KEY?.trim();
  if (!fredKey) {
    // Free fallback: Yahoo Finance ^TNX (US 10Y Treasury Yield)
    try {
      const tnx = await fetchYahooChart("^TNX", "1d", "1mo");
      if (tnx.price !== null && tnx.candles.length >= 2) {
        const latest = tnx.price;
        const prev = tnx.candles[tnx.candles.length - 2].close;
        const changeBps = Math.round((latest - prev) * 100);
        const direction: MacroSnapshot["yields"]["direction"] =
          changeBps > 2 ? "RISING" : changeBps < -2 ? "FALLING" : "FLAT";
        return {
          available: true,
          provider: "Yahoo Finance (^TNX)",
          us2Y: { value: null, changeBps: null, date: null },
          us10Y: {
            value: Number(latest.toFixed(2)),
            changeBps,
            date: tnx.candles[tnx.candles.length - 1].time.slice(0, 10),
          },
          realYield10YTips: { value: null, changeBps: null, date: null },
          direction,
          goldImplication:
            direction === "RISING"
              ? "US 10Y nominal yield rising (headwind for Gold). Configure FRED_API_KEY for 2Y & 10Y TIPS real yields."
              : direction === "FALLING"
                ? "US 10Y nominal yield falling (tailwind for Gold). Configure FRED_API_KEY for 2Y & 10Y TIPS real yields."
                : "US 10Y nominal yield broadly flat. Configure FRED_API_KEY for 2Y & 10Y TIPS real yields.",
        };
      }
    } catch {
      // Fall through to unavailable
    }

    return {
      available: false,
      provider: null,
      us2Y: { value: null, changeBps: null, date: null },
      us10Y: { value: null, changeBps: null, date: null },
      realYield10YTips: { value: null, changeBps: null, date: null },
      direction: "UNAVAILABLE",
      goldImplication: "DATA UNAVAILABLE — configure FRED_API_KEY for US 2Y, 10Y, and 10Y TIPS real yields.",
    };
  }

  const [us2Y, us10Y, realYield10YTips] = await Promise.all([
    fetchFredSeries("DGS2", fredKey),
    fetchFredSeries("DGS10", fredKey),
    fetchFredSeries("DFII10", fredKey),
  ]);

  const anyAvailable = us2Y.value !== null || us10Y.value !== null || realYield10YTips.value !== null;
  if (!anyAvailable) {
    return {
      available: false,
      provider: "FRED",
      us2Y,
      us10Y,
      realYield10YTips,
      direction: "UNAVAILABLE",
      goldImplication: "FRED returned no valid Treasury yield observations.",
    };
  }

  const realChange = realYield10YTips.changeBps ?? us10Y.changeBps ?? 0;
  const direction: MacroSnapshot["yields"]["direction"] =
    realChange > 2 ? "RISING" : realChange < -2 ? "FALLING" : "FLAT";

  const goldImplication =
    direction === "RISING"
      ? "Rising real/nominal yields increase the opportunity cost of holding non-yielding Gold (headwind)."
      : direction === "FALLING"
        ? "Falling real/nominal yields reduce the opportunity cost of holding Gold (tailwind)."
        : "Yields are broadly flat; bond market is not providing a strong directional impulse.";

  return {
    available: true,
    provider: "FRED",
    us2Y,
    us10Y,
    realYield10YTips,
    direction,
    goldImplication,
  };
}

async function fetchEconomicCalendar(): Promise<MacroSnapshot["calendar"]> {
  const finnhubKey = process.env.FINNHUB_API_KEY?.trim();
  if (!finnhubKey) {
    return {
      available: false,
      provider: null,
      events: [],
      nextHighImpact: null,
      note: "DATA UNAVAILABLE — configure FINNHUB_API_KEY for US economic calendar.",
    };
  }

  const now = new Date();
  const from = new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  const url = `https://finnhub.io/api/v1/calendar/economic?from=${from}&to=${to}&token=${encodeURIComponent(finnhubKey)}`;

  const payload = (await fetchJsonWithTimeout(url)) as {
    economicCalendar?: {
      event?: string;
      time?: string;
      country?: string;
      impact?: string;
      actual?: number | string | null;
      estimate?: number | string | null;
      prev?: number | string | null;
    }[];
  } | null;

  const raw = payload?.economicCalendar ?? [];
  const filtered: EconomicEvent[] = raw
    .filter((item) => {
      if ((item.country ?? "").toUpperCase() !== "US") return false;
      const name = (item.event ?? "").toLowerCase();
      return item.impact === "high" || HIGH_IMPACT_KEYWORDS.some((kw) => name.includes(kw));
    })
    .slice(0, 15)
    .map((item, idx) => {
      const actualNum = item.actual !== null && item.actual !== undefined ? Number(item.actual) : NaN;
      const forecastNum = item.estimate !== null && item.estimate !== undefined ? Number(item.estimate) : NaN;
      let surpriseDirection: EconomicEvent["surpriseDirection"] = "PENDING";
      if (Number.isFinite(actualNum) && Number.isFinite(forecastNum)) {
        if (actualNum > forecastNum) surpriseDirection = "ABOVE_FORECAST";
        else if (actualNum < forecastNum) surpriseDirection = "BELOW_FORECAST";
        else surpriseDirection = "IN_LINE";
      }
      const timeIso = item.time ? new Date(item.time).toISOString() : now.toISOString();

      return {
        id: `CAL-${idx}-${timeIso}`,
        name: item.event ?? "US Economic Release",
        time: timeIso,
        timeEat: formatEatTimestamp(timeIso),
        currency: "USD",
        importance: item.impact === "high" ? "HIGH" : "MEDIUM",
        actual: item.actual != null ? String(item.actual) : null,
        forecast: item.estimate != null ? String(item.estimate) : null,
        previous: item.prev != null ? String(item.prev) : null,
        surpriseDirection,
        goldImplication:
          surpriseDirection === "PENDING"
            ? "Upcoming release — monitor for USD & yield volatility."
            : surpriseDirection === "ABOVE_FORECAST"
              ? "Stronger-than-expected US data; evaluate Fed rate-cut repricing and DXY reaction."
              : surpriseDirection === "BELOW_FORECAST"
                ? "Softer-than-expected US data; evaluate dovish Fed repricing and yield pullback."
                : "In-line release; unlikely to shift Fed expectations alone.",
      };
    });

  const nextHighImpact =
    filtered.find((e) => e.importance === "HIGH" && Date.parse(e.time) >= now.getTime()) ?? null;

  const twoHoursMs = 2 * 3_600_000;
  const highImpactWindowActive = filtered.some(
    (e) => e.importance === "HIGH" && Math.abs(Date.parse(e.time) - now.getTime()) <= twoHoursMs,
  );
  const eventRiskLevel: MacroSnapshot["calendar"]["eventRiskLevel"] = highImpactWindowActive
    ? "HIGH"
    : nextHighImpact && Date.parse(nextHighImpact.time) - now.getTime() <= 12 * 3_600_000
      ? "ELEVATED"
      : "NORMAL";

  return {
    available: true,
    provider: "Finnhub",
    events: filtered,
    nextHighImpact,
    highImpactWindowActive,
    eventRiskLevel,
    note: filtered.length ? `${filtered.length} US macro events tracked.` : "No major US releases in window.",
  };
}

async function fetchFinancialNews(): Promise<MacroSnapshot["news"]> {
  const finnhubKey = process.env.FINNHUB_API_KEY?.trim();
  if (!finnhubKey) {
    return {
      available: false,
      provider: null,
      items: [],
      note: "DATA UNAVAILABLE — configure FINNHUB_API_KEY for financial news.",
    };
  }

  const url = `https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(finnhubKey)}`;
  const payload = (await fetchJsonWithTimeout(url)) as
    | { id?: number; headline?: string; source?: string; datetime?: number; url?: string }[]
    | null;

  if (!Array.isArray(payload)) {
    return {
      available: false,
      provider: "Finnhub",
      items: [],
      note: "News feed returned no items.",
    };
  }

  const relevant = payload
    .filter((item) => {
      const h = (item.headline ?? "").toLowerCase();
      return (
        h.includes("gold") ||
        h.includes("fed") ||
        h.includes("powell") ||
        h.includes("inflation") ||
        h.includes("treasury") ||
        h.includes("yield") ||
        h.includes("dollar") ||
        h.includes("cpi") ||
        h.includes("central bank")
      );
    })
    .slice(0, 8)
    .map((item, idx) => {
      const h = (item.headline ?? "").toLowerCase();
      let category: MacroNewsItem["category"] = "GENERAL";
      if (h.includes("fed") || h.includes("powell") || h.includes("fomc")) category = "FED";
      else if (h.includes("central bank") || h.includes("bullion")) category = "CENTRAL_BANK_GOLD";
      else if (h.includes("cpi") || h.includes("inflation") || h.includes("pce")) category = "INFLATION";
      else if (h.includes("war") || h.includes("tariff") || h.includes("sanction")) category = "GEOPOLITICS";
      else if (h.includes("jobs") || h.includes("gdp") || h.includes("treasury")) category = "US_ECONOMY";

      return {
        id: String(item.id ?? idx),
        headline: item.headline ?? "",
        source: item.source ?? "Finnhub",
        publishedAt: item.datetime ? new Date(item.datetime * 1000).toISOString() : new Date().toISOString(),
        url: item.url ?? "",
        category,
        status: h.includes("may") || h.includes("could") || h.includes("expect") ? "DEVELOPING" : "CONFIRMED",
      } satisfies MacroNewsItem;
    });

  return {
    available: true,
    provider: "Finnhub",
    items: relevant,
    note: relevant.length ? `${relevant.length} Gold/macro headlines retrieved.` : "No Gold/Fed headlines in latest feed.",
  };
}

async function fetchSilverReference(): Promise<MacroSnapshot["silverSmt"]> {
  try {
    const [silver1D, silver1H] = await Promise.all([
      fetchYahooChart("SI=F", "1d", "3mo"),
      fetchYahooChart("SI=F", "1h", "1mo"),
    ]);
    if (silver1D.price !== null) {
      const swings1D = detectSwingPoints(silver1D.candles, "1D");
      const structure1D = detectMarketStructure(silver1D.candles, swings1D, "1D");
      const highs1D = swings1D.filter((s) => s.type === "HIGH").slice(-2);
      const lows1D = swings1D.filter((s) => s.type === "LOW").slice(-2);

      const silver4H = aggregateHourlyTo4H(silver1H.candles);
      const swings4H = detectSwingPoints(silver4H, "4H");
      const highs4H = swings4H.filter((s) => s.type === "HIGH").slice(-2);
      const lows4H = swings4H.filter((s) => s.type === "LOW").slice(-2);

      return {
        available: true,
        silverPrice: Number(silver1D.price.toFixed(3)),
        direction: structure1D.direction,
        madeHigherHigh: highs1D.length === 2 ? highs1D[1].price > highs1D[0].price : undefined,
        madeLowerLow: lows1D.length === 2 ? lows1D[1].price < lows1D[0].price : undefined,
        madeHigherHigh4H: highs4H.length === 2 ? highs4H[1].price > highs4H[0].price : undefined,
        madeLowerLow4H: lows4H.length === 2 ? lows4H[1].price < lows4H[0].price : undefined,
        divergence: null,
      };
    }
  } catch {
    // Ignore
  }
  return { available: false, silverPrice: null, divergence: null };
}

export async function fetchMacroSnapshot(): Promise<MacroSnapshot> {
  const [dxy, yields, calendar, news, silverSmt] = await Promise.all([
    fetchDxy(),
    fetchYields(),
    fetchEconomicCalendar(),
    fetchFinancialNews(),
    fetchSilverReference(),
  ]);

  let bullScore = 0;
  let bearScore = 0;
  if (dxy.available) {
    if (dxy.goldRelation === "SUPPORTS_GOLD") bullScore += 1;
    if (dxy.goldRelation === "OPPOSES_GOLD") bearScore += 1;
  }
  if (yields.available) {
    if (yields.direction === "FALLING") bullScore += 1;
    if (yields.direction === "RISING") bearScore += 1;
  }

  let fundamentalAlignment: MacroSnapshot["fundamentalAlignment"] = "UNAVAILABLE";
  if (dxy.available || yields.available) {
    if (bullScore > 0 && bearScore === 0) fundamentalAlignment = "SUPPORTS_BULLISH";
    else if (bearScore > 0 && bullScore === 0) fundamentalAlignment = "SUPPORTS_BEARISH";
    else fundamentalAlignment = "CONFLICTING";
  }

  const fedExpectationsSummary =
    yields.available && yields.us2Y.value !== null
      ? `US 2Y at ${yields.us2Y.value.toFixed(2)}% (${yields.direction.toLowerCase()} yields); ${yields.goldImplication}`
      : "Live Treasury/Fed rate feed not configured (FRED_API_KEY missing).";

  return {
    dxy,
    yields,
    calendar,
    news,
    silverSmt,
    fedExpectationsSummary,
    fundamentalAlignment,
  };
}
