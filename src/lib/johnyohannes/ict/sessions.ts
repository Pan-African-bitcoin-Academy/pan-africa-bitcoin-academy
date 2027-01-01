import type { Candle, SessionAnalysis, SessionRange } from "../types";

function getTimeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
  }).formatToParts(date);
  const tzPart = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const match = tzPart.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2]);
  const mins = Number(match[3] ?? "0");
  return sign * (hours * 60 + mins);
}

export function formatEatTimestamp(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(",", "") + " EAT (UTC+3)";
}

function getEatHourMinute(date: Date): { dateKey: string; minutesOfDay: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const dateKey = `${get("year")}-${get("month")}-${get("day")}`;
  const minutesOfDay = Number(get("hour")) * 60 + Number(get("minute"));
  return { dateKey, minutesOfDay };
}

function computeSessionRange(
  candles: Candle[],
  name: SessionRange["name"],
  label: string,
  startMinuteEat: number,
  endMinuteEat: number,
  currentDateKey: string,
  currentMinuteEat: number,
  startEatLabel: string,
  endEatLabel: string,
): SessionRange {
  const inSession = candles.filter((c) => {
    const { dateKey, minutesOfDay } = getEatHourMinute(new Date(c.time));
    return dateKey === currentDateKey && minutesOfDay >= startMinuteEat && minutesOfDay < endMinuteEat;
  });

  const high = inSession.length > 0 ? Math.max(...inSession.map((c) => c.high)) : null;
  const low = inSession.length > 0 ? Math.min(...inSession.map((c) => c.low)) : null;
  const open = inSession.length > 0 ? inSession[0].open : null;

  let status: SessionRange["status"] = "UPCOMING";
  if (currentMinuteEat >= startMinuteEat && currentMinuteEat < endMinuteEat) {
    status = "ACTIVE";
  } else if (currentMinuteEat >= endMinuteEat) {
    status = "COMPLETED";
  }

  return {
    name,
    label,
    high,
    low,
    open,
    startEat: startEatLabel,
    endEat: endEatLabel,
    sweptPreviousHigh: false,
    sweptPreviousLow: false,
    status,
  };
}

/**
 * Computes ICT sessions in EAT (UTC+3) with automatic UK & US DST adjustment.
 * Base NY times (America/New_York):
 * - Asian Range: 19:00 - 00:00 NY (or 00:00 - 05:00 UTC) -> ~03:00 - 08:00 EAT
 * - London Kill Zone: 02:00 - 05:00 NY -> 09:00 - 12:00 EAT (DST) / 10:00 - 13:00 EAT (Std)
 * - NY Kill Zone / AM: 07:00 - 11:00 NY -> 14:00 - 18:00 EAT (DST) / 15:00 - 19:00 EAT (Std)
 * - London Close: 10:00 - 12:00 NY -> 17:00 - 19:00 EAT (DST) / 18:00 - 20:00 EAT (Std)
 */
export function analyzeSessions(
  intradayCandles: Candle[],
  now = new Date(),
  dailyOpen: number | null = null,
  weeklyOpen: number | null = null,
): SessionAnalysis {
  const ukOffsetMin = getTimeZoneOffsetMinutes(now, "Europe/London");
  const usOffsetMin = getTimeZoneOffsetMinutes(now, "America/New_York");
  const ukDstActive = ukOffsetMin === 60;
  const usDstActive = usOffsetMin === -240;

  // EAT is always UTC+3 (+180 min)
  const nyToEatShiftMin = 180 - usOffsetMin; // 420 min (7h) in EDT, 480 min (8h) in EST
  const londonStartMin = 2 * 60 + nyToEatShiftMin; // 02:00 NY -> 09:00 / 10:00 EAT
  const londonEndMin = 5 * 60 + nyToEatShiftMin; // 05:00 NY -> 12:00 / 13:00 EAT
  const nyStartMin = 7 * 60 + nyToEatShiftMin; // 07:00 NY -> 14:00 / 15:00 EAT
  const nyEndMin = 16 * 60 + nyToEatShiftMin; // 16:00 NY -> 23:00 / 24:00 (1440) EAT

  const asianStartMin = 3 * 60; // 03:00 EAT
  const asianEndMin = londonStartMin; // up to London open

  const fmtMin = (m: number) => {
    const normalized = m >= 1440 ? m - 1440 : m;
    return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")} EAT`;
  };

  const { dateKey, minutesOfDay } = getEatHourMinute(now);

  const asian = computeSessionRange(
    intradayCandles,
    "ASIAN",
    "Asian Session",
    asianStartMin,
    asianEndMin,
    dateKey,
    minutesOfDay,
    fmtMin(asianStartMin),
    fmtMin(asianEndMin),
  );
  const london = computeSessionRange(
    intradayCandles,
    "LONDON",
    "London Session",
    londonStartMin,
    nyStartMin,
    dateKey,
    minutesOfDay,
    fmtMin(londonStartMin),
    fmtMin(nyStartMin),
  );
  const newYork = computeSessionRange(
    intradayCandles,
    "NEW_YORK",
    "New York Session",
    nyStartMin,
    nyEndMin,
    dateKey,
    minutesOfDay,
    fmtMin(nyStartMin),
    fmtMin(nyEndMin),
  );

  if (asian.high != null && london.high != null && london.high > asian.high) {
    london.sweptPreviousHigh = true;
  }
  if (asian.low != null && london.low != null && london.low < asian.low) {
    london.sweptPreviousLow = true;
  }
  if (london.high != null && newYork.high != null && newYork.high > london.high) {
    newYork.sweptPreviousHigh = true;
  }
  if (london.low != null && newYork.low != null && newYork.low < london.low) {
    newYork.sweptPreviousLow = true;
  }

  let activeSession: SessionAnalysis["activeSession"] = "OFF_HOURS";
  if (minutesOfDay >= asianStartMin && minutesOfDay < asianEndMin) activeSession = "ASIAN";
  else if (minutesOfDay >= londonStartMin && minutesOfDay < nyStartMin) activeSession = "LONDON";
  else if (minutesOfDay >= nyStartMin && minutesOfDay < nyEndMin) activeSession = "NEW_YORK";

  const nyKillStart = nyStartMin;
  const nyKillEnd = 10 * 60 + nyToEatShiftMin;
  const nyAmEnd = 11 * 60 + nyToEatShiftMin;
  const overlapStart = 8 * 60 + nyToEatShiftMin; // 08:00 NY (London/NY Overlap)
  const londonCloseStart = 10 * 60 + nyToEatShiftMin;
  const londonCloseEnd = 12 * 60 + nyToEatShiftMin;
  const nyPmStart = 13 * 60 + nyToEatShiftMin;
  const nyPmEnd = 16 * 60 + nyToEatShiftMin;

  let activeKillZone: SessionAnalysis["activeKillZone"] = "NONE";
  if (minutesOfDay >= londonStartMin && minutesOfDay < londonEndMin) {
    activeKillZone = "LONDON_KILL_ZONE";
  } else if (minutesOfDay >= nyKillStart && minutesOfDay < overlapStart) {
    activeKillZone = "NY_KILL_ZONE";
  } else if (minutesOfDay >= overlapStart && minutesOfDay < nyKillEnd) {
    activeKillZone = "LONDON_NY_OVERLAP";
  } else if (minutesOfDay >= nyKillEnd && minutesOfDay < nyAmEnd) {
    activeKillZone = "NY_AM";
  } else if (minutesOfDay >= londonCloseStart && minutesOfDay < londonCloseEnd) {
    activeKillZone = "LONDON_CLOSE";
  } else if (minutesOfDay >= nyPmStart && minutesOfDay < nyPmEnd) {
    activeKillZone = "NY_PM";
  }

  // NY Midnight Open (00:00 NY = nyToEatShiftMin in EAT)
  const nyMidnightCandle = intradayCandles.find((c) => {
    const { dateKey: dk, minutesOfDay: m } = getEatHourMinute(new Date(c.time));
    return dk === dateKey && Math.abs(m - nyToEatShiftMin) <= 15;
  });
  const eatMidnightCandle = intradayCandles.find((c) => {
    const { dateKey: dk, minutesOfDay: m } = getEatHourMinute(new Date(c.time));
    return dk === dateKey && m <= 15;
  });

  let judasSwingDetected: string | null = null;
  let amdEvidence = "Awaiting session sweep + structural confirmation before classifying manipulation.";
  if (london.sweptPreviousHigh && !london.sweptPreviousLow && london.open != null) {
    judasSwingDetected = "London swept Asian High (candidate bearish Judas Swing; confirm with displacement/MSS lower).";
    amdEvidence = "Asian range formed; London raided Asian High (requires bearish MSS to confirm manipulation).";
  } else if (london.sweptPreviousLow && !london.sweptPreviousHigh && london.open != null) {
    judasSwingDetected = "London swept Asian Low (candidate bullish Judas Swing; confirm with displacement/MSS higher).";
    amdEvidence = "Asian range formed; London raided Asian Low (requires bullish MSS to confirm manipulation).";
  }

  // Detect Weekend / Major Holiday (Jan 1 New Year's Day, Dec 25 Christmas)
  const utcDay = now.getUTCDay();
  const utcMonth = now.getUTCMonth() + 1;
  const utcDate = now.getUTCDate();
  const isWeekend = utcDay === 0 || utcDay === 6;
  const isMajorHoliday = (utcMonth === 1 && utcDate === 1) || (utcMonth === 12 && utcDate === 25);
  const marketClosedOrHoliday = isWeekend || isMajorHoliday;
  const exchangeStatus: SessionAnalysis["exchangeStatus"] = isMajorHoliday
    ? "CLOSED_HOLIDAY"
    : isWeekend
      ? "CLOSED_WEEKEND"
      : "OPEN";
  const scheduledSession = activeSession;
  const liveSessionDelivery: SessionAnalysis["liveSessionDelivery"] =
    marketClosedOrHoliday ? "UNAVAILABLE" : "ACTIVE";
  const marketStatusLabel = isMajorHoliday
    ? "MARKET HOLIDAY (Major Exchanges Closed)"
    : isWeekend
      ? "WEEKEND CLOSED"
      : "MARKET OPEN";

  let powerOfThreePhase: SessionAnalysis["powerOfThreePhase"] = "UNCLEAR";
  const activeSessionHasCandles =
    (activeSession === "ASIAN" && asian.high != null) ||
    (activeSession === "LONDON" && london.high != null) ||
    (activeSession === "NEW_YORK" && newYork.high != null);

  if (marketClosedOrHoliday || !activeSessionHasCandles) {
    powerOfThreePhase = "UNCLEAR";
    amdEvidence = marketClosedOrHoliday
      ? `${marketStatusLabel} — session clock is not active trading delivery.`
      : "No session price candles recorded for the current session window yet.";
  } else if (activeSession === "ASIAN") {
    powerOfThreePhase = "ACCUMULATION";
    amdEvidence = "Asian session range building liquidity above/below.";
  } else if (activeSession === "LONDON") {
    powerOfThreePhase = judasSwingDetected ? "MANIPULATION" : "UNCLEAR";
  } else if (activeSession === "NEW_YORK") {
    powerOfThreePhase = "DISTRIBUTION";
  }

  const narrative: string[] = [
    `${marketStatusLabel} · Session window: ${activeSession} (Kill Zone: ${activeKillZone}).`,
    `DST status: UK ${ukDstActive ? "BST (UTC+1)" : "GMT (UTC+0)"}, US ${usDstActive ? "EDT (UTC-4)" : "EST (UTC-5)"}.`,
  ];
  if (judasSwingDetected) narrative.push(judasSwingDetected);

  return {
    timezone: "EAT (UTC+3)",
    currentEatTime: formatEatTimestamp(now),
    ukDstActive,
    usDstActive,
    marketClosedOrHoliday,
    marketStatusLabel,
    scheduledSession,
    exchangeStatus,
    liveSessionDelivery,
    activeSession,
    activeKillZone,
    asian,
    london,
    newYork,
    nyMidnightOpen: nyMidnightCandle?.open ?? null,
    eatMidnightOpen: eatMidnightCandle?.open ?? null,
    dailyOpen,
    weeklyOpen,
    judasSwingDetected,
    powerOfThreePhase,
    amdEvidence,
    narrative,
  };
}
