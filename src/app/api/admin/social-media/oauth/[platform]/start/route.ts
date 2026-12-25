import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { ALL_PLATFORMS, isPlatformConfigured, SocialPlatform } from '@/lib/social/platforms';
import { buildAuthorizationUrl, generatePkcePair } from '@/lib/social/oauth';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { platform: rawPlatform } = await context.params;
  if (!ALL_PLATFORMS.includes(rawPlatform as SocialPlatform)) {
    return NextResponse.json({ error: 'Unsupported social platform.' }, { status: 400 });
  }

  const platform = rawPlatform as SocialPlatform;
  if (!isPlatformConfigured(platform)) {
    const redirectUrl = new URL('/admin/social-media', req.nextUrl.origin);
    redirectUrl.searchParams.set('tab', 'accounts');
    redirectUrl.searchParams.set(
      'oauth_error',
      `${platform} OAuth credentials or SOCIAL_TOKEN_ENCRYPTION_KEY are not configured in environment variables.`,
    );
    return NextResponse.redirect(redirectUrl);
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const { error } = await supabaseAdmin.from('social_oauth_states').insert({
    state,
    platform,
    code_verifier: codeVerifier,
    admin_email: session.email,
    redirect_after: '/admin/social-media?tab=accounts',
    expires_at: expiresAt,
  });

  if (error) {
    console.error('[social-media/oauth/start] Failed to save OAuth state:', error);
    return NextResponse.json({ error: 'Could not initialize OAuth flow.' }, { status: 500 });
  }

  const authUrl = buildAuthorizationUrl(platform, state, codeChallenge, req.nextUrl.origin);
  return NextResponse.redirect(authUrl);
}
