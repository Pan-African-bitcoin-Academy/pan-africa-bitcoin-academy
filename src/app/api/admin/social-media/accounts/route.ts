import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { ALL_PLATFORMS, isPlatformConfigured } from '@/lib/social/platforms';

export async function GET(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: accounts, error } = await supabaseAdmin
    .from('social_accounts')
    .select(
      'id, platform, account_name, platform_account_id, account_username, avatar_url, token_expires_at, encrypted_refresh_token, scopes, connection_status, last_error, connected_by, created_at, updated_at',
    )
    .neq('connection_status', 'disconnected')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[social-media/accounts] Failed to load accounts:', error);
    return NextResponse.json({ error: 'Failed to load connected accounts.' }, { status: 500 });
  }

  const now = Date.now();
  const expiredIds: string[] = [];

  const sanitizedAccounts = (accounts || []).map((acc) => {
    const isExpiredWithoutRefresh =
      acc.connection_status === 'connected' &&
      acc.token_expires_at &&
      new Date(acc.token_expires_at).getTime() <= now &&
      !acc.encrypted_refresh_token;

    if (isExpiredWithoutRefresh) {
      expiredIds.push(acc.id);
    }

    return {
      id: acc.id,
      platform: acc.platform,
      account_name: acc.account_name,
      platform_account_id: acc.platform_account_id,
      account_username: acc.account_username,
      avatar_url: acc.avatar_url,
      token_expires_at: acc.token_expires_at,
      scopes: acc.scopes,
      connection_status: isExpiredWithoutRefresh ? 'expired' : acc.connection_status,
      last_error: isExpiredWithoutRefresh
        ? 'Access token expired. Please reconnect this account.'
        : acc.last_error,
      connected_by: acc.connected_by,
      created_at: acc.created_at,
      updated_at: acc.updated_at,
    };
  });

  if (expiredIds.length > 0) {
    await supabaseAdmin
      .from('social_accounts')
      .update({
        connection_status: 'expired',
        last_error: 'Access token expired. Please reconnect this account.',
      })
      .in('id', expiredIds);
  }

  const configuredPlatforms = ALL_PLATFORMS.reduce<Record<string, boolean>>((acc, platform) => {
    acc[platform] = isPlatformConfigured(platform);
    return acc;
  }, {});

  const res = NextResponse.json({
    accounts: sanitizedAccounts,
    configuredPlatforms,
  });
  attachRefresh(res, session);
  return res;
}

export async function DELETE(req: NextRequest) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const accountId = searchParams.get('id');
  if (!accountId) {
    return NextResponse.json({ error: 'Account ID is required.' }, { status: 400 });
  }

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('social_accounts')
    .select('id, platform, account_name')
    .eq('id', accountId)
    .maybeSingle();

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  const { error: updateError } = await supabaseAdmin
    .from('social_accounts')
    .update({
      connection_status: 'disconnected',
      encrypted_access_token: '',
      encrypted_refresh_token: null,
      token_expires_at: null,
      last_error: null,
    })
    .eq('id', accountId);

  if (updateError) {
    console.error('[social-media/accounts] Failed to disconnect account:', updateError);
    return NextResponse.json({ error: 'Failed to disconnect account.' }, { status: 500 });
  }

  await supabaseAdmin.from('social_publishing_logs').insert({
    platform: existing.platform,
    action: 'account_disconnected',
    status: 'success',
    message: `Disconnected ${existing.account_name} by ${session.email}`,
  });

  const res = NextResponse.json({ success: true });
  attachRefresh(res, session);
  return res;
}
