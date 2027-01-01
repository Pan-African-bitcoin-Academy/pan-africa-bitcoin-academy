export type Timeframe = "1MO" | "1W" | "1D" | "4H" | "1H" | "30M" | "15M" | "5M" | "1M";

export type BiasDirection = "BULLISH" | "BEARISH" | "NEUTRAL";
export type ConfidenceLevel = "LOW" | "MEDIUM" | "HIGH";

export type MarketRegimeType =
  | "TRENDING_BULLISH"
  | "TRENDING_BEARISH"
  | "RANGING"
  | "CONSOLIDATING_BEFORE_EXPANSION"
  | "HIGH_VOLATILITY_NEWS"
  | "LOW_VOLATILITY";

export interface MarketRegime {
  regime: MarketRegimeType;
  atrRatio: number;
  newsRiskElevated: boolean;
  summary: string;
  ictAdaptation: string;
}

export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  complete: boolean;
}

export interface MarketQuote {
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  time: string;
  status: string;
  isRealtime: boolean;
}

export interface DataQualityReport {
  provider: string;
  environment?: string;
  isRealtime: boolean;
  lastSuccessfulUpdate: string;
  latestCandleTime: string | null;
  quoteAgeMs: number;
  quoteIsStale: boolean;
  missingCandlesDetected: number;
  abnormalGapsDetected: number;
  tickVolumeNote: string;
  warnings: string[];
  spotReference?: {
    provider: string;
    quote: MarketQuote;
    basisVsAnalysisFeed: number;
  } | null;
}

export interface SwingPoint {
  id: string;
  type: "HIGH" | "LOW";
  tier: "SHORT_TERM" | "INTERMEDIATE" | "EXTERNAL" | "INTERNAL";
  price: number;
  time: string;
  index: number;
  timeframe: Timeframe;
}

export interface StructureEvent {
  id: string;
  kind: "BOS" | "MSS" | "CISD";
  direction: "BULLISH" | "BEARISH";
  price: number;
  time: string;
  timeframe: Timeframe;
  brokenSwingTime: string;
  significance: string;
}

export interface DisplacementEvent {
  id: string;
  direction: "BULLISH" | "BEARISH";
  startTime: string;
  endTime: string;
  high: number;
  low: number;
  bodyRatio: number;
  atrMultiple: number;
  closingPosition?: number;
  followThroughMaintained?: boolean;
  qualityScore?: number;
  createdFvg: boolean;
  brokeStructure: boolean;
  retraced: boolean;
  classification: "CONTINUATION" | "REVERSAL" | "IMPULSE";
  timeframe: Timeframe;
}

export type LiquidityStatus = "UNTOUCHED" | "SWEPT" | "RECLAIMED" | "BROKEN" | "REJECTED";

export interface LiquidityPool {
  id: string;
  side: "BSL" | "SSL";
  category:
    | "EQUAL_HIGHS"
    | "EQUAL_LOWS"
    | "PDH"
    | "PDL"
    | "PWH"
    | "PWL"
    | "PMH"
    | "PML"
    | "SWING_HIGH"
    | "SWING_LOW"
    | "SESSION_HIGH"
    | "SESSION_LOW";
  label: string;
  price: number;
  time: string;
  timeframe: Timeframe;
  status: LiquidityStatus;
  distanceFromPrice: number;
  distancePercent: number;
  hierarchyTier?: "EXTERNAL_HTF" | "PERIOD_KEY" | "EQUAL_POOL" | "SESSION_POOL" | "INTERNAL_RANGE";
  priorityRank?: number;
  relevance?: "ACTIONABLE" | "DISTANT_HISTORICAL";
}

export interface LiquiditySweep {
  id: string;
  side: "BSL" | "SSL";
  levelSwept: number;
  label: string;
  sweepTime: string;
  timeframe: Timeframe;
  closedBeyond: boolean;
  reclaimed: boolean;
  displacementFollowed: boolean;
  mssFollowed: boolean;
  oppositeLiquidityTargeted: boolean;
  classification: "LIQUIDITY_SWEEP" | "CONTINUATION_BREAKOUT";
}

export type PDArrayRelevance = "IMMEDIATELY_ACTIONABLE" | "RELEVANT_HTF" | "DISTANT_HISTORICAL";

export interface FairValueGap {
  id: string;
  type: "BULLISH_FVG" | "BEARISH_FVG" | "BULLISH_IFVG" | "BEARISH_IFVG";
  upper: number;
  lower: number;
  consequentEncroachment: number;
  formationTime: string;
  timeframe: Timeframe;
  mitigationStatus: "UNMITIGATED" | "PARTIALLY_MITIGATED" | "MITIGATED";
  distanceFromPrice: number;
  distancePercent: number;
  relevance: PDArrayRelevance;
  qualityScore?: number;
  causedDisplacement?: boolean;
  alignedWithHtf?: boolean;
  overlapsOtherArray?: boolean;
}

export interface PDArray {
  id: string;
  kind:
    | "ORDER_BLOCK"
    | "BREAKER_BLOCK"
    | "MITIGATION_BLOCK"
    | "REJECTION_BLOCK"
    | "BALANCED_PRICE_RANGE"
    | "LIQUIDITY_VOID"
    | "VOLUME_IMBALANCE";
  direction: "BULLISH" | "BEARISH";
  upper: number;
  lower: number;
  midpoint: number;
  formationTime: string;
  timeframe: Timeframe;
  mitigationStatus: "UNMITIGATED" | "TESTED" | "MITIGATED";
  justification: string;
  distanceFromPrice: number;
  distancePercent: number;
  relevance: PDArrayRelevance;
  qualityScore?: number;
  alignedWithHtf?: boolean;
  overlapsOtherArray?: boolean;
}

export interface DealingRange {
  timeframe: Timeframe;
  rangeHigh: number;
  rangeHighTime: string;
  rangeHighTier?: SwingPoint["tier"];
  rangeLow: number;
  rangeLowTime: string;
  rangeLowTier?: SwingPoint["tier"];
  equilibrium: number;
  oteBullishZone: { low: number; high: number };
  oteBearishZone: { low: number; high: number };
  inOteZone: boolean;
  currentPrice: number;
  zone: "PREMIUM" | "DISCOUNT" | "EQUILIBRIUM";
  percentInRange: number;
  distanceToEquilibrium: number;
  bullishArraysInDiscount: number;
  bearishArraysInPremium: number;
  legDirection?: "BULLISH_LEG" | "BEARISH_LEG";
  legClassification?:
    | "BULLISH_EXPANSION_LEG"
    | "BULLISH_RETRACEMENT_LEG"
    | "BEARISH_EXPANSION_LEG"
    | "BEARISH_RETRACEMENT_LEG"
    | "INTERNAL_RANGE";
  highViolated?: boolean;
  lowViolated?: boolean;
  isValid?: boolean;
  selectionReason?: string;
}

export interface TimeframeAnalysis {
  timeframe: Timeframe;
  candleCount: number;
  latestCandleTime: string | null;
  direction: BiasDirection;
  swingDirection?: BiasDirection;
  deliveryState?: "EXPANSION" | "RETRACEMENT" | "MSS_SHIFT" | "CONSOLIDATING";
  structureLabel: string;
  swings: SwingPoint[];
  structureEvents: StructureEvent[];
  displacements: DisplacementEvent[];
  fvgs: FairValueGap[];
  pdArrays: PDArray[];
  dealingRange: DealingRange | null;
  previousPeriodHigh: number | null;
  previousPeriodLow: number | null;
  previousPeriodClose?: number | null;
  priorToPreviousHigh?: number | null;
  priorToPreviousLow?: number | null;
  currentPeriodOpen: number | null;
  notes: string[];
}

export interface SessionRange {
  name: "ASIAN" | "LONDON" | "NEW_YORK";
  label: string;
  high: number | null;
  low: number | null;
  open: number | null;
  startEat: string;
  endEat: string;
  sweptPreviousHigh: boolean;
  sweptPreviousLow: boolean;
  status: "ACTIVE" | "COMPLETED" | "UPCOMING";
}

export interface SessionAnalysis {
  timezone: "EAT (UTC+3)";
  currentEatTime: string;
  ukDstActive: boolean;
  usDstActive: boolean;
  marketClosedOrHoliday?: boolean;
  marketStatusLabel?: string;
  scheduledSession?: "ASIAN" | "LONDON" | "NEW_YORK" | "OFF_HOURS";
  exchangeStatus?: "OPEN" | "CLOSED_HOLIDAY" | "CLOSED_WEEKEND";
  liveSessionDelivery?: "ACTIVE" | "UNAVAILABLE";
  activeSession: "ASIAN" | "LONDON" | "NEW_YORK" | "OFF_HOURS";
  activeKillZone: "LONDON_KILL_ZONE" | "NY_KILL_ZONE" | "NY_AM" | "LONDON_NY_OVERLAP" | "NY_PM" | "LONDON_CLOSE" | "NONE";
  asian: SessionRange;
  london: SessionRange;
  newYork: SessionRange;
  nyMidnightOpen: number | null;
  eatMidnightOpen: number | null;
  dailyOpen?: number | null;
  weeklyOpen?: number | null;
  judasSwingDetected: string | null;
  powerOfThreePhase: "ACCUMULATION" | "MANIPULATION" | "DISTRIBUTION" | "UNCLEAR";
  amdEvidence?: string;
  narrative: string[];
}

export interface EconomicEvent {
  id: string;
  name: string;
  time: string;
  timeEat: string;
  currency: string;
  importance: "HIGH" | "MEDIUM" | "LOW";
  actual: string | null;
  forecast: string | null;
  previous: string | null;
  surpriseDirection: "ABOVE_FORECAST" | "BELOW_FORECAST" | "IN_LINE" | "PENDING";
  goldImplication: string;
}

export interface MacroNewsItem {
  id: string;
  headline: string;
  source: string;
  publishedAt: string;
  url: string;
  category: "FED" | "CENTRAL_BANK_GOLD" | "GEOPOLITICS" | "INFLATION" | "US_ECONOMY" | "GENERAL";
  status: "CONFIRMED" | "DEVELOPING";
}

export interface MacroSnapshot {
  dxy: {
    available: boolean;
    provider: string | null;
    price: number | null;
    changePercent: number | null;
    direction: BiasDirection;
    recentHigh: number | null;
    recentLow: number | null;
    goldRelation: "SUPPORTS_GOLD" | "OPPOSES_GOLD" | "NEUTRAL" | "UNAVAILABLE";
    structureSummary?: string;
    smtDivergence?: string | null;
    note: string;
  };
  yields: {
    available: boolean;
    provider: string | null;
    us2Y: { value: number | null; changeBps: number | null; date: string | null };
    us10Y: { value: number | null; changeBps: number | null; date: string | null };
    realYield10YTips: { value: number | null; changeBps: number | null; date: string | null };
    direction: "RISING" | "FALLING" | "FLAT" | "UNAVAILABLE";
    goldImplication: string;
  };
  calendar: {
    available: boolean;
    provider: string | null;
    events: EconomicEvent[];
    nextHighImpact: EconomicEvent | null;
    highImpactWindowActive?: boolean;
    eventRiskLevel?: "HIGH" | "ELEVATED" | "NORMAL";
    note: string;
  };
  silverSmt?: {
    available: boolean;
    silverPrice: number | null;
    direction?: BiasDirection;
    madeHigherHigh?: boolean;
    madeLowerLow?: boolean;
    madeHigherHigh4H?: boolean;
    madeLowerLow4H?: boolean;
    divergence: string | null;
  };
  news: {
    available: boolean;
    provider: string | null;
    items: MacroNewsItem[];
    note: string;
  };
  fedExpectationsSummary: string;
  fundamentalAlignment: "SUPPORTS_BULLISH" | "SUPPORTS_BEARISH" | "CONFLICTING" | "UNAVAILABLE";
}

export interface ScenarioPlan {
  direction: "BULLISH" | "BEARISH";
  confidence: ConfidenceLevel;
  supportingEvidence: string[];
  liquiditySwept: string;
  structuralTrigger: string;
  keyPdArray: string;
  confirmationCondition: string;
  nextLiquidityTarget: number | null;
  targetLabel: string;
  invalidationLevel: number | null;
  invalidationCondition: string;
}

export type BiasLifecycleState =
  | "BIAS_CONFIRMED"
  | "BIAS_WEAKENING"
  | "BIAS_INVALIDATED"
  | "NEW_BIAS_DEVELOPING";

export interface DecisionMatrix {
  directionalBias: BiasDirection;
  marketCondition: "TRENDING" | "RANGING" | "RETRACING" | "CONSOLIDATING";
  setupReadiness: "READY_TO_MONITOR" | "DEVELOPING" | "NOT_READY";
  confirmationStatus: "CONFIRMED" | "PENDING" | "NONE";
}

export interface SetupConfirmationTracker {
  // Setup Preparation (context / levels mapped)
  liquiditySwept: boolean;
  fvgFormed: boolean;
  retracementCompleted: boolean;
  targetLiquidityIdentified: boolean;
  invalidationDefined: boolean;
  preparationCount: number;
  preparationTotal: number;
  // Live Execution Confirmation (must occur in real time on LTF)
  displacementConfirmed: boolean;
  mssConfirmed: boolean;
  liveFeedActive: boolean;
  executionCount: number;
  executionTotal: number;
  completedCount: number;
  totalChecks: number;
}

export interface ConsistencyCheckReport {
  ictConsistencyWarnings: string[];
  dataIntegrityWarnings: string[];
  isReliableForLiveConfirmation: boolean;
}

export interface DirectionalBiasResult {
  timestamp: string;
  timestampEat: string;
  currentPrice: number;
  provider: string;
  primaryBias: BiasDirection;
  dailyBias?: BiasDirection;
  intradayBias?: BiasDirection;
  intradayRelation?: "ALIGNED_CONTINUATION" | "TEMPORARY_RETRACEMENT" | "POTENTIAL_REVERSAL" | "CONFLICTING";
  biasLifecycle?: BiasLifecycleState;
  decisionMatrix?: DecisionMatrix;
  setupTracker?: SetupConfirmationTracker;
  bullishTracker?: SetupConfirmationTracker;
  bearishTracker?: SetupConfirmationTracker;
  consistencyReport?: ConsistencyCheckReport;
  regime?: MarketRegime;
  confidence: ConfidenceLevel;
  htfBiasSummary: string;
  intradayBiasSummary: string;
  drawOnLiquidity: {
    direction: "ABOVE" | "BELOW" | "BALANCED";
    targetPrice: number | null;
    targetLabel: string;
    reasons: string[];
  };
  nearestBsl: LiquidityPool | null;
  nearestSsl: LiquidityPool | null;
  invalidationLevel: number | null;
  invalidationReason: string;
  fundamentalAlignment: string;
  tradingCondition: "WAIT_FOR_CONFIRMATION" | "MONITOR_SETUP" | "NO_CLEAR_EDGE";
  topReasons: string[];
  conflicts: string[];
  bullishScenario: ScenarioPlan;
  bearishScenario: ScenarioPlan;
  formattedReport: string;
}

export interface BiasHistoryEntry {
  id: string;
  provider: string;
  dataTimestamp: string;
  currentPrice: number;
  bias: BiasDirection;
  confidence: ConfidenceLevel;
  targetPrice: number | null;
  invalidationPrice: number | null;
  summaryReasons: string[];
  createdAt: string;
}

export interface BiasChangeEntry {
  id: string;
  previousBias: BiasDirection;
  newBias: BiasDirection;
  priceAtChange: number;
  reason: string;
  changedAt: string;
}

export interface ValidationMetrics {
  totalEvaluated: number;
  directionalAccuracyPct: number | null;
  bullishAccuracyPct: number | null;
  bearishAccuracyPct: number | null;
  targetHitRatePct?: number | null;
  invalidationRatePct?: number | null;
  neutralFrequencyPct: number | null;
  avgMfe: number | null;
  avgMae: number | null;
  avgHoursToTarget: number | null;
  biasChangesCount: number;
  byWeekday?: Array<{ weekday: string; evaluated: number; accuracyPct: number | null }>;
  bySession?: Array<{ session: string; evaluated: number; accuracyPct: number | null }>;
}

export interface NarrativeEventItem {
  category: string;
  timeframe: Timeframe | "SESSION" | "MACRO";
  price: string;
  timestampEat: string;
  description: string;
}

export interface PDArrayInteraction {
  bullishLabel: string;
  bullishRange: string;
  bullishTimeframe: Timeframe;
  bullishMitigation: string;
  bearishLabel: string;
  bearishRange: string;
  bearishTimeframe: Timeframe;
  bearishMitigation: string;
  ltfReaction: string;
  controllingArray: "BULLISH" | "BEARISH" | "CONTESTED";
}

export interface InstitutionalNarrative {
  whatHasHappened: NarrativeEventItem[];
  whatIsHappeningNow: {
    currentStructure: string;
    dealingRangePosition: string;
    deliveryPhase: "EXPANDING" | "RETRACING" | "CONSOLIDATING";
    approachingPdArray: string;
    liquidityFocus: "SEEKING_IRL" | "SEEKING_ERL" | "BALANCED";
    summary: string;
  };
  whatIsLikelyNext: {
    primaryDraw: string;
    retracementArea: string;
    expectedDelivery: string;
    requiredConfirmation: string;
    alternativeScenario: string;
  };
  states: {
    confirmed: string[];
    developing: string[];
    unconfirmed: string[];
  };
  pdArrayInteractions: PDArrayInteraction[];
  biasTransitions: {
    currentBias: BiasDirection;
    toNeutral: string[];
    toOpposite: string[];
    antiNoiseRule: string;
  };
  finalNarrative: {
    higherTimeframeNarrative: string;
    liquidityNarrative: string;
    priceDeliveryNarrative: string;
    nextLikelyDestination: string;
    requiredConfirmation: string;
    biasInvalidation: string;
    readinessConclusion: string;
  };
}
