import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { ALL_PLATFORMS, SocialPlatform } from '@/lib/social/platforms';
import { exchangeCodeForAccounts } from '@/lib/social/oauth';
import { encryptSocialToken } from '@/lib/social/tokenEncryption';

function redirectWithError(origin: string, message: string) {
  const url = new URL('/admin/social-media', origin);
  url.searchParams.set('tab', 'accounts');
  url.searchParams.set('oauth_error', message);
  return NextResponse.redirect(url);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ platform: string }> },
) {
  const session = requireAdmin(req);
  if (!session) {
    return redirectWithError(
      req.nextUrl.origin,
      'Admin session expired or unauthorized. Please sign in and try again.',
    );
  }

  const { platform: rawPlatform } = await context.params;
  if (!ALL_PLATFORMS.includes(rawPlatform as SocialPlatform)) {
    return redirectWithError(req.nextUrl.origin, 'Unsupported social platform.');
  }
  const platform = rawPlatform as SocialPlatform;

  const { searchParams } = req.nextUrl;
  const oauthError = searchParams.get('error_description') || searchParams.get('error');
  if (oauthError) {
    return redirectWithError(req.nextUrl.origin, `Authorization cancelled or failed: ${oauthError}`);
  }

  const code = searchParams.get('code');
  const state = searchParams.get('state');
  if (!code || !state) {
    return redirectWithError(req.nextUrl.origin, 'Missing OAuth authorization code or state.');
  }

  const { data: stateRow, error: stateError } = await supabaseAdmin
    .from('social_oauth_states')
    .select('state, platform, code_verifier, admin_email, expires_at')
    .eq('state', state)
    .maybeSingle();

  // Delete state immediately so it cannot be replayed
  await supabaseAdmin.from('social_oauth_states').delete().eq('state', state);

  if (
    stateError ||
    !stateRow ||
    stateRow.platform !== platform ||
    stateRow.admin_email !== session.email ||
    new Date(stateRow.expires_at).getTime() < Date.now()
  ) {
    return redirectWithError(
      req.nextUrl.origin,
      'Invalid or expired OAuth state. Please try connecting again.',
    );
  }

  try {
    const resolvedAccounts = await exchangeCodeForAccounts(
      platform,
      code,
      stateRow.code_verifier,
      req.nextUrl.origin,
    );

    for (const account of resolvedAccounts) {
      const encryptedAccessToken = encryptSocialToken(account.accessToken);
      const encryptedRefreshToken = account.refreshToken
        ? encryptSocialToken(account.refreshToken)
        : null;

      const { error: upsertError } = await supabaseAdmin
        .from('social_accounts')
        .upsert(
          {
            platform: account.platform,
            account_name: account.accountName,
            platform_account_id: account.platformAccountId,
            account_username: account.accountUsername || null,
            avatar_url: account.avatarUrl || null,
            encrypted_access_token: encryptedAccessToken,
            encrypted_refresh_token: encryptedRefreshToken,
            token_expires_at: account.expiresAt || null,
            scopes: account.scopes,
            metadata: account.metadata,
            connection_status: 'connected',
            last_error: null,
            connected_by: session.email,
          },
          { onConflict: 'platform,platform_account_id' },
        );

      if (upsertError) {
        throw new Error(`Failed to store ${account.accountName}: ${upsertError.message}`);
      }

      await supabaseAdmin.from('social_publishing_logs').insert({
        platform: account.platform,
        action: 'account_connected',
        status: 'success',
        message: `Connected ${account.accountName} by ${session.email}`,
      });
    }

    const successUrl = new URL('/admin/social-media', req.nextUrl.origin);
    successUrl.searchParams.set('tab', 'accounts');
    successUrl.searchParams.set('connected', platform);
    return NextResponse.redirect(successUrl);
  } catch (error) {
    console.error(`[social-media/oauth/${platform}/callback] OAuth error:`, error);
    const message = error instanceof Error ? error.message : 'OAuth connection failed.';
    await supabaseAdmin.from('social_publishing_logs').insert({
      platform,
      action: 'account_connect_failed',
      status: 'failed',
      message,
    });
    return redirectWithError(req.nextUrl.origin, message);
  }
}
