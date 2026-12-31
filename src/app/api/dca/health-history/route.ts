import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { attachSessionRefresh, requireStudent } from '@/lib/session';

function responseWithSession(body: object, status: number, session: NonNullable<ReturnType<typeof requireStudent>>) {
  const response = NextResponse.json(body, { status });
  attachSessionRefresh(response, {
    userId: session.userId,
    email: session.email,
    userType: 'student',
    issuedAt: session.issuedAt,
    lastActive: Date.now(),
  });
  return response;
}

export async function GET(request: NextRequest) {
  const session = requireStudent(request);
  if (!session) return NextResponse.json({ error: 'Sign in to load DCA health history.' }, { status: 401 });
  const windowDays = Number(request.nextUrl.searchParams.get('days') ?? '90');
  const planId = request.nextUrl.searchParams.get('planId');
  if (![30, 90, 180].includes(windowDays) || !planId) {
    return responseWithSession({ error: 'Invalid health-score window.' }, 400, session);
  }
  const { data: ownedPlan, error: planError } = await supabaseAdmin
    .from('dca_plans')
    .select('id')
    .eq('id', planId)
    .eq('user_id', session.userId)
    .maybeSingle();
  if (planError) return responseWithSession({ error: 'Unable to verify the DCA plan.' }, 500, session);
  if (!ownedPlan) return responseWithSession({ error: 'DCA plan not found.' }, 404, session);
  const { data, error } = await supabaseAdmin
    .from('dca_health_history')
    .select('*')
    .eq('user_id', session.userId)
    .eq('plan_id', planId)
    .eq('window_days', windowDays)
    .order('recorded_at', { ascending: false })
    .limit(90);
  if (error) {
    console.error('Failed to load DCA health history:', error);
    return responseWithSession({ error: 'Unable to load DCA health history.' }, 500, session);
  }
  return responseWithSession({ history: (data ?? []).reverse() }, 200, session);
}

export async function POST(request: NextRequest) {
  const session = requireStudent(request);
  if (!session) return NextResponse.json({ error: 'Sign in to save DCA health history.' }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.overallScore !== 'number') {
    return responseWithSession({ error: 'Invalid DCA health score.' }, 400, session);
  }
  const windowDays = Number(body.windowDays);
  const scores = ['overallScore', 'scheduleScore', 'contributionScore', 'goalScore', 'trackingScore'] as const;
  if (![30, 90, 180].includes(windowDays) ||
    scores.some((key) => typeof body[key] !== 'number') ||
    scores.some((key) => typeof body[key] === 'number' &&
      (!Number.isInteger(body[key]) || (body[key] as number) < 0 || (body[key] as number) > 100))) {
    return responseWithSession({ error: 'Invalid DCA health score.' }, 400, session);
  }
  const planId = typeof body.planId === 'string' ? body.planId : null;
  if (planId) {
    const { data: ownedPlan, error: planError } = await supabaseAdmin
      .from('dca_plans')
      .select('id')
      .eq('id', planId)
      .eq('user_id', session.userId)
      .maybeSingle();
    if (planError) {
      console.error('Failed to validate DCA health plan:', planError);
      return responseWithSession({ error: 'Unable to verify the DCA plan.' }, 500, session);
    }
    if (!ownedPlan) {
      return responseWithSession({ error: 'DCA plan not found.' }, 404, session);
    }
  }
  const { error } = await supabaseAdmin
    .from('dca_health_history')
    .upsert({
      user_id: session.userId,
      plan_id: planId,
      window_days: windowDays,
      overall_score: body.overallScore,
      schedule_score: body.scheduleScore,
      contribution_score: body.contributionScore,
      goal_score: body.goalScore,
      tracking_score: body.trackingScore,
      recorded_at: new Date().toISOString().slice(0, 10),
    }, {
      onConflict: 'user_id,plan_id,window_days,recorded_at',
    });
  if (error) {
    console.error('Failed to save DCA health history:', error);
    return responseWithSession({ error: 'Unable to save DCA health history.' }, 500, session);
  }
  return responseWithSession({ saved: true }, 200, session);
}
