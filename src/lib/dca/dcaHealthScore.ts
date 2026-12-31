import type { DcaPlan, DcaPurchase } from '@/app/dca/DcaExperience';
import { getScheduledDates } from '@/app/dca/dca-calculations';

export interface HealthScoreResult {
  overallScore: number; // 0 - 100
  classification: 'Excellent' | 'Good' | 'Fair' | 'Needs attention' | 'Poor';
  classificationTigrinya: string;
  hasEnoughData: boolean;
  components: {
    scheduleConsistency: number; // 35% weight
    contributionConsistency: number; // 30% weight
    goalProgress: number; // 20% weight
    trackingActivity: number; // 15% weight
  };
  details: {
    onTimeContributions: number;
    dueContributions: number;
    recordedAmount: number;
    plannedAmount: number;
    currentSats: number;
    targetSats: number;
    activeTrackingPeriods: number;
    expectedTrackingPeriods: number;
  };
  insights: Array<{
    type: 'positive' | 'warning' | 'info';
    title: string;
    description: string;
  }>;
}

/**
 * Calculates the DCA Health Score based on a user's active plan, purchase history, and rolling evaluation window.
 * Formula:
 * Overall = (Schedule * 0.35) + (Contribution * 0.30) + (Goal * 0.20) + (Tracking * 0.15)
 */
export function calculateDcaHealthScore(
  plan: DcaPlan | undefined,
  purchases: DcaPurchase[],
  daysWindow: 30 | 90 | 180 = 90,
  language: 'en' | 'ti' = 'en'
): HealthScoreResult {
  // If no plan or brand new with 0 purchases and created recently
  if (!plan) {
    return {
      overallScore: 0,
      classification: 'Poor',
      classificationTigrinya: 'ደኹም',
      hasEnoughData: false,
      components: {
        scheduleConsistency: 0,
        contributionConsistency: 0,
        goalProgress: 0,
        trackingActivity: 0,
      },
      details: {
        onTimeContributions: 0,
        dueContributions: 0,
        recordedAmount: 0,
        plannedAmount: 0,
        currentSats: 0,
        targetSats: 0,
        activeTrackingPeriods: 0,
        expectedTrackingPeriods: 0,
      },
      insights: [
        {
          type: 'info',
          title: 'No Active Plan Set',
          description: 'Create a DCA plan in the planner to establish your personalized DCA Health Score.',
        },
      ],
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const windowStart = new Date(Date.now() - daysWindow * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const evaluationStart = plan.startDate > windowStart ? plan.startDate : windowStart;
  const evaluationEnd = plan.endDate < today ? plan.endDate : today;
  const dueDates = evaluationStart <= evaluationEnd
    ? getScheduledDates(plan.startDate, evaluationEnd, plan.frequency)
      .filter((date) => date >= evaluationStart)
    : [];
  const planPurchases = purchases.filter((purchase) => purchase.planId === plan.id);
  const windowPurchases = planPurchases.filter((purchase) =>
    purchase.purchaseDate >= evaluationStart && purchase.purchaseDate <= evaluationEnd
  );
  const dueContributions = dueDates.length;

  if (dueContributions === 0) {
    return {
      overallScore: 100,
      classification: 'Good',
      classificationTigrinya: 'ጽቡቕ',
      hasEnoughData: false,
      components: {
        scheduleConsistency: 100,
        contributionConsistency: 100,
        goalProgress: 100,
        trackingActivity: 100,
      },
      details: {
        onTimeContributions: 0,
        dueContributions: 0,
        recordedAmount: 0,
        plannedAmount: 0,
        currentSats: Math.round(planPurchases.reduce((sum, purchase) => sum + purchase.btcReceived, 0) * 100_000_000),
        targetSats: plan.targetBtc ? Math.round(plan.targetBtc * 100_000_000) : 0,
        activeTrackingPeriods: 0,
        expectedTrackingPeriods: 0,
      },
      insights: [
        {
          type: 'info',
          title: 'Getting Started',
          description: 'No scheduled contributions have fallen within this evaluation window.',
        },
      ],
    };
  }

  // 1. Schedule Consistency (35% weight)
  // Evaluates on-time contribution events vs due periods
  const loggedSlots = new Set<number>();
  for (const purchase of windowPurchases) {
    let slot = -1;
    for (let index = 0; index < dueDates.length; index += 1) {
      const periodEnd = dueDates[index + 1] ?? evaluationEnd;
      if (purchase.purchaseDate >= dueDates[index] &&
        (index === dueDates.length - 1 ? purchase.purchaseDate <= periodEnd : purchase.purchaseDate < periodEnd)) {
        slot = index;
        break;
      }
    }
    if (slot >= 0) loggedSlots.add(slot);
  }
  const onTimeCount = loggedSlots.size;
  const scheduleConsistency = Math.round((onTimeCount / dueContributions) * 100);

  // 2. Contribution Consistency (30% weight)
  // Compares total amount recorded vs planned recurring amount
  const plannedAmount = dueContributions * plan.contributionAmount +
    (plan.startDate >= evaluationStart && plan.startDate <= evaluationEnd ? plan.initialContribution : 0);
  const recordedAmount = windowPurchases.reduce((acc, p) => acc + (p.amountUsd || 0), 0);
  const contributionConsistency = Math.round(Math.min(100, (recordedAmount / Math.max(1, plannedAmount)) * 100));

  // 3. Goal Progress (20% weight)
  // Accumulation progress against plan's projected or target satoshis (or initial target of 0.01 BTC if unspecified)
  const totalSatsAccumulated = Math.round(planPurchases.reduce((acc, purchase) => acc + (purchase.btcReceived || 0), 0) * 100_000_000);
  const targetSats = plan.targetBtc ? Math.round(plan.targetBtc * 100_000_000) : 0;
  const goalProgress = targetSats > 0
    ? Math.round(Math.min(100, (totalSatsAccumulated / targetSats) * 100))
    : 100;

  // 4. Tracking Activity (15% weight)
  // Up-to-date logging regularity without multi-week silence
  const startMonth = new Date(`${evaluationStart}T00:00:00.000Z`);
  const endMonth = new Date(`${evaluationEnd}T00:00:00.000Z`);
  const expectedTrackingPeriods =
    (endMonth.getUTCFullYear() - startMonth.getUTCFullYear()) * 12 +
    endMonth.getUTCMonth() - startMonth.getUTCMonth() + 1;
  const activeTrackingPeriods = new Set(
    windowPurchases.map((purchase) => purchase.purchaseDate.slice(0, 7)),
  ).size;
  const trackingActivity = Math.round(
    Math.min(100, (activeTrackingPeriods / expectedTrackingPeriods) * 100),
  );

  // Weighted overall calculation
  const weightedScore =
    scheduleConsistency * 0.35 +
    contributionConsistency * 0.3 +
    goalProgress * (targetSats > 0 ? 0.2 : 0) +
    trackingActivity * 0.15;
  const overall = Math.round(targetSats > 0 ? weightedScore : weightedScore / 0.8);

  // Classification
  let classification: HealthScoreResult['classification'] = 'Poor';
  let classificationTigrinya = 'ደኹም';
  if (overall >= 90) {
    classification = 'Excellent';
    classificationTigrinya = 'ብሉጽ';
  } else if (overall >= 75) {
    classification = 'Good';
    classificationTigrinya = 'ጽቡቕ';
  } else if (overall >= 60) {
    classification = 'Fair';
    classificationTigrinya = 'ማእከላይ';
  } else if (overall >= 40) {
    classification = 'Needs attention';
    classificationTigrinya = 'ትኲረት የድሊ';
  }

  // Actionable Insights
  const isTi = language === 'ti';
  const insights: HealthScoreResult['insights'] = [];

  if (scheduleConsistency >= 85) {
    insights.push({
      type: 'positive',
      title: isTi ? 'ጽኑዕ ስሩዕነት መደብ' : 'Strong Schedule Discipline',
      description: isTi
        ? `${onTimeCount} ካብ ${dueContributions} ዕድጊታት ብእዋኑ ተመዝጊቡ።`
        : `You logged ${onTimeCount} of your last ${dueContributions} scheduled contributions on time.`,
    });
  } else {
    insights.push({
      type: 'warning',
      title: isTi ? 'ዝሓለፈ ዕድጊታት' : 'Missed Scheduled Contributions',
      description: isTi
        ? `ኣብ ዝሓለፉ ${daysWindow} መዓልታት ${dueContributions - onTimeCount} ዕድጊታት ኣይተመዝገቡን።`
        : `You missed ${dueContributions - onTimeCount} scheduled contribution periods in the last ${daysWindow} days.`,
    });
  }

  if (contributionConsistency >= 90) {
    insights.push({
      type: 'positive',
      title: isTi ? 'እሙን መጠን ዕድጊ' : 'Reliable Contribution Volume',
      description: isTi
        ? `${contributionConsistency}% ካብቲ $${plannedAmount.toLocaleString()} USD ናይ መደብ በጀት ተመዝጊቡ።`
        : `You reached ${contributionConsistency}% of your planned $${plannedAmount.toLocaleString()} USD budget.`,
    });
  } else if (contributionConsistency < 75) {
    insights.push({
      type: 'warning',
      title: isTi ? 'ካብቲ መደብ ዝወሓደ ዕድጊ' : 'Under-contributed Relative to Plan',
      description: isTi
        ? `$${recordedAmount.toLocaleString()} USD ጥራይ ተመዝጊቡ (ካብ $${plannedAmount.toLocaleString()} USD ናይ መደብ)።`
        : `Recorded $${recordedAmount.toLocaleString()} out of $${plannedAmount.toLocaleString()} USD scheduled for this window.`,
    });
  }

  if (targetSats > 0) {
    insights.push({
      type: 'info',
      title: isTi ? 'ምዕባለ ሸቶ' : 'Goal Progression',
      description: isTi
        ? `${goalProgress}% ካብቲ ዝመረጽካዮ ናይ ምእካብ ሸቶ በጺሕካ ኣለኻ (${(totalSatsAccumulated / 100_000_000).toFixed(4)} BTC ተኣኪቡ)።`
        : `You have reached ${goalProgress}% of your accumulation target (${(totalSatsAccumulated / 100_000_000).toFixed(4)} BTC accumulated).`,
    });
  }

  return {
    overallScore: overall,
    classification,
    classificationTigrinya,
    hasEnoughData: true,
    components: {
      scheduleConsistency,
      contributionConsistency,
      goalProgress,
      trackingActivity,
    },
    details: {
      onTimeContributions: onTimeCount,
      dueContributions,
      recordedAmount,
      plannedAmount,
      currentSats: totalSatsAccumulated,
      targetSats,
      activeTrackingPeriods,
      expectedTrackingPeriods,
    },
    insights,
  };
}
