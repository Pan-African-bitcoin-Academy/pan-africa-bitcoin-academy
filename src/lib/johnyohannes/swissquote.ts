import type { MarketQuote } from "./types";

interface SwissquoteEntry {
  topo?: { platform?: string; server?: string };
  spreadProfilePrices?: Array<{
    spreadProfile?: string;
    bid?: number;
    ask?: number;
  }>;
  ts?: number;
}

export async function fetchSwissquoteXauusdQuote(): Promise<{
  quote: MarketQuote;
  provider: string;
}> {
  const url = "https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD";
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });

  if (!res.ok) {
    throw new Error(`Swissquote returned HTTP ${res.status}.`);
  }

  const payload = (await res.json()) as SwissquoteEntry[];
  const first = Array.isArray(payload) ? payload[0] : null;
  const profiles = first?.spreadProfilePrices ?? [];
  const profile =
    profiles.find((p) => p.spreadProfile === "prime") ??
    profiles.find((p) => p.spreadProfile === "premium") ??
    profiles[0];

  if (
    !first ||
    !profile ||
    typeof profile.bid !== "number" ||
    typeof profile.ask !== "number" ||
    !Number.isFinite(profile.bid) ||
    !Number.isFinite(profile.ask) ||
    profile.ask < profile.bid
  ) {
    throw new Error("Swissquote returned an invalid XAU/USD quote.");
  }

  const tsMs = typeof first.ts === "number" && Number.isFinite(first.ts) ? first.ts : Date.now();
  const ageMs = Math.max(0, Date.now() - tsMs);
  const isRealtime = ageMs <= 120_000;

  return {
    provider: `Swissquote (${first.topo?.server ?? "Live"})`,
    quote: {
      bid: Number(profile.bid.toFixed(2)),
      ask: Number(profile.ask.toFixed(2)),
      mid: Number(((profile.bid + profile.ask) / 2).toFixed(2)),
      spread: Number((profile.ask - profile.bid).toFixed(2)),
      time: new Date(tsMs).toISOString(),
      status: isRealtime ? "tradeable" : "delayed_or_closed",
      isRealtime,
    },
  };
}
