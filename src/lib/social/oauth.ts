import 'server-only';
import crypto from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase';
import { decryptSocialToken, encryptSocialToken } from './tokenEncryption';
import { SocialPlatform } from './platforms';

export class SocialAuthError extends Error {
  public readonly statusCode: number;
  public readonly markExpired: boolean;

  constructor(message: string, statusCode = 401, markExpired = true) {
    super(message);
    this.name = 'SocialAuthError';
    this.statusCode = statusCode;
    this.markExpired = markExpired;
  }
}

export interface SocialAccountRow {
  id: string;
  platform: SocialPlatform;
  account_name: string;
  platform_account_id: string;
  account_username: string | null;
  avatar_url: string | null;
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
  scopes: string[];
  metadata: Record<string, unknown>;
  connection_status: 'connected' | 'expired' | 'revoked' | 'disconnected' | 'error';
  last_error: string | null;
  connected_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResolvedOAuthAccount {
  platform: SocialPlatform;
  accountName: string;
  platformAccountId: string;
  accountUsername?: string | null;
  avatarUrl?: string | null;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: string | null;
  scopes: string[];
  metadata: Record<string, unknown>;
}

export function getBaseUrl(reqOrigin?: string): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
  if (reqOrigin && reqOrigin.startsWith('http')) {
    return reqOrigin.replace(/\/+$/, '');
  }
  return configured || 'http://localhost:3000';
}

export function getOAuthRedirectUri(platform: SocialPlatform, reqOrigin?: string): string {
  return `${getBaseUrl(reqOrigin)}/api/admin/social-media/oauth/${platform}/callback`;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function buildAuthorizationUrl(
  platform: SocialPlatform,
  state: string,
  codeChallenge: string,
  reqOrigin?: string,
): string {
  const redirectUri = getOAuthRedirectUri(platform, reqOrigin);

  switch (platform) {
    case 'facebook': {
      const clientId = process.env.META_APP_ID!;
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        response_type: 'code',
        scope: 'pages_show_list,pages_read_engagement,pages_manage_posts',
      });
      return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
    }
    case 'instagram': {
      const clientId = process.env.META_APP_ID!;
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        response_type: 'code',
        scope: 'pages_show_list,instagram_basic,instagram_content_publish',
      });
      return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
    }
    case 'x': {
      const clientId = process.env.X_CLIENT_ID!;
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'tweet.read tweet.write users.read offline.access',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return `https://twitter.com/i/oauth2/authorize?${params.toString()}`;
    }
    case 'linkedin': {
      const clientId = process.env.LINKEDIN_CLIENT_ID!;
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        scope: 'openid profile w_member_social',
      });
      return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
    }
    case 'tiktok': {
      const clientKey = process.env.TIKTOK_CLIENT_KEY!;
      const params = new URLSearchParams({
        client_key: clientKey,
        response_type: 'code',
        scope: 'user.info.basic,video.publish',
        redirect_uri: redirectUri,
        state,
      });
      return `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
    }
    case 'youtube': {
      const clientId = process.env.GOOGLE_CLIENT_ID!;
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope:
          'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
        access_type: 'offline',
        prompt: 'consent',
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }
  }
}

async function fetchJsonOrThrow(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const errMsg =
      (typeof parsed.error_description === 'string' && parsed.error_description) ||
      (typeof parsed.error === 'string' && parsed.error) ||
      (typeof (parsed.error as Record<string, unknown> | undefined)?.message === 'string' &&
        String((parsed.error as Record<string, unknown>).message)) ||
      `OAuth request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return parsed;
}

export async function exchangeCodeForAccounts(
  platform: SocialPlatform,
  code: string,
  codeVerifier: string | null,
  reqOrigin?: string,
): Promise<ResolvedOAuthAccount[]> {
  const redirectUri = getOAuthRedirectUri(platform, reqOrigin);

  switch (platform) {
    case 'facebook': {
      const tokenParams = new URLSearchParams({
        client_id: process.env.META_APP_ID!,
        client_secret: process.env.META_APP_SECRET!,
        redirect_uri: redirectUri,
        code,
      });
      const tokenData = await fetchJsonOrThrow(
        `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`,
      );
      const userAccessToken = String(tokenData.access_token || '');
      const expiresIn = Number(tokenData.expires_in || 0);
      const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

      const pagesData = await fetchJsonOrThrow(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,picture{url}&access_token=${encodeURIComponent(userAccessToken)}`,
      );
      const pages = Array.isArray(pagesData.data) ? pagesData.data : [];
      if (pages.length === 0) {
        throw new Error(
          'No Facebook Pages were found for this account. Ensure you manage at least one Facebook Page and granted Page permissions.',
        );
      }

      return pages.map((page: Record<string, unknown>) => {
        const picture = page.picture as { data?: { url?: string } } | undefined;
        return {
          platform: 'facebook',
          accountName: String(page.name || 'Facebook Page'),
          platformAccountId: String(page.id),
          avatarUrl: picture?.data?.url || null,
          accessToken: String(page.access_token || userAccessToken),
          refreshToken: null,
          expiresAt,
          scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
          metadata: { page_id: String(page.id) },
        };
      });
    }

    case 'instagram': {
      const tokenParams = new URLSearchParams({
        client_id: process.env.META_APP_ID!,
        client_secret: process.env.META_APP_SECRET!,
        redirect_uri: redirectUri,
        code,
      });
      const tokenData = await fetchJsonOrThrow(
        `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`,
      );
      const userAccessToken = String(tokenData.access_token || '');
      const expiresIn = Number(tokenData.expires_in || 0);
      const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

      const pagesData = await fetchJsonOrThrow(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(userAccessToken)}`,
      );
      const pages = Array.isArray(pagesData.data) ? pagesData.data : [];
      const igAccounts: ResolvedOAuthAccount[] = [];

      for (const page of pages as Array<Record<string, unknown>>) {
        const ig = page.instagram_business_account as Record<string, unknown> | undefined;
        if (ig?.id) {
          igAccounts.push({
            platform: 'instagram',
            accountName: String(ig.name || ig.username || page.name || 'Instagram Account'),
            platformAccountId: String(ig.id),
            accountUsername: ig.username ? String(ig.username) : null,
            avatarUrl: ig.profile_picture_url ? String(ig.profile_picture_url) : null,
            accessToken: userAccessToken,
            refreshToken: null,
            expiresAt,
            scopes: ['pages_show_list', 'instagram_basic', 'instagram_content_publish'],
            metadata: {
              ig_user_id: String(ig.id),
              linked_page_id: String(page.id),
            },
          });
        }
      }

      if (igAccounts.length === 0) {
        throw new Error(
          'No Instagram Professional (Business/Creator) account linked to your Facebook Pages was found.',
        );
      }

      return igAccounts;
    }

    case 'x': {
      const credentials = Buffer.from(
        `${process.env.X_CLIENT_ID!}:${process.env.X_CLIENT_SECRET!}`,
      ).toString('base64');
      const body = new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: process.env.X_CLIENT_ID!,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier || '',
      });
      const tokenData = await fetchJsonOrThrow('https://api.twitter.com/2/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
        body: body.toString(),
      });

      const accessToken = String(tokenData.access_token || '');
      const refreshToken = tokenData.refresh_token ? String(tokenData.refresh_token) : null;
      const expiresIn = Number(tokenData.expires_in || 7200);
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

      const meData = await fetchJsonOrThrow(
        'https://api.twitter.com/2/users/me?user.fields=profile_image_url,username,name',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      const user = (meData.data || {}) as Record<string, unknown>;

      return [
        {
          platform: 'x',
          accountName: String(user.name || user.username || 'X Account'),
          platformAccountId: String(user.id),
          accountUsername: user.username ? String(user.username) : null,
          avatarUrl: user.profile_image_url ? String(user.profile_image_url) : null,
          accessToken,
          refreshToken,
          expiresAt,
          scopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
          metadata: {},
        },
      ];
    }

    case 'linkedin': {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: process.env.LINKEDIN_CLIENT_ID!,
        client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
      });
      const tokenData = await fetchJsonOrThrow('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      const accessToken = String(tokenData.access_token || '');
      const refreshToken = tokenData.refresh_token ? String(tokenData.refresh_token) : null;
      const expiresIn = Number(tokenData.expires_in || 5184000);
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

      const profile = await fetchJsonOrThrow('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      const sub = String(profile.sub || '');
      return [
        {
          platform: 'linkedin',
          accountName: String(profile.name || 'LinkedIn Account'),
          platformAccountId: sub,
          avatarUrl: profile.picture ? String(profile.picture) : null,
          accessToken,
          refreshToken,
          expiresAt,
          scopes: ['openid', 'profile', 'w_member_social'],
          metadata: { author_urn: `urn:li:person:${sub}` },
        },
      ];
    }

    case 'tiktok': {
      const body = new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY!,
        client_secret: process.env.TIKTOK_CLIENT_SECRET!,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      });
      const tokenData = await fetchJsonOrThrow('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      const accessToken = String(tokenData.access_token || '');
      const refreshToken = tokenData.refresh_token ? String(tokenData.refresh_token) : null;
      const openId = String(tokenData.open_id || '');
      const expiresIn = Number(tokenData.expires_in || 86400);
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

      let displayName = 'TikTok Account';
      let avatarUrl: string | null = null;
      try {
        const userInfo = await fetchJsonOrThrow(
          'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url',
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        const user = ((userInfo.data as Record<string, unknown> | undefined)?.user ||
          {}) as Record<string, unknown>;
        if (user.display_name) displayName = String(user.display_name);
        if (user.avatar_url) avatarUrl = String(user.avatar_url);
      } catch {
        // Fallback to open_id if user.info.basic returns partial data
      }

      return [
        {
          platform: 'tiktok',
          accountName: displayName,
          platformAccountId: openId,
          avatarUrl,
          accessToken,
          refreshToken,
          expiresAt,
          scopes: ['user.info.basic', 'video.publish'],
          metadata: { open_id: openId },
        },
      ];
    }

    case 'youtube': {
      const body = new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });
      const tokenData = await fetchJsonOrThrow('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });

      const accessToken = String(tokenData.access_token || '');
      const refreshToken = tokenData.refresh_token ? String(tokenData.refresh_token) : null;
      const expiresIn = Number(tokenData.expires_in || 3600);
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

      const channelData = await fetchJsonOrThrow(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      const items = Array.isArray(channelData.items) ? channelData.items : [];
      if (items.length === 0) {
        throw new Error('No YouTube channel was found for this Google account.');
      }
      const channel = items[0] as Record<string, unknown>;
      const snippet = (channel.snippet || {}) as Record<string, unknown>;
      const thumbnails = (snippet.thumbnails || {}) as Record<string, { url?: string }>;

      return [
        {
          platform: 'youtube',
          accountName: String(snippet.title || 'YouTube Channel'),
          platformAccountId: String(channel.id),
          accountUsername: snippet.customUrl ? String(snippet.customUrl) : null,
          avatarUrl: thumbnails.default?.url || null,
          accessToken,
          refreshToken,
          expiresAt,
          scopes: [
            'https://www.googleapis.com/auth/youtube.upload',
            'https://www.googleapis.com/auth/youtube.readonly',
          ],
          metadata: { channel_id: String(channel.id) },
        },
      ];
    }
  }
}

/**
 * Ensures an account has a valid, non-expired access token, refreshing it if possible.
 */
export async function ensureValidAccessToken(account: SocialAccountRow): Promise<string> {
  if (account.connection_status !== 'connected') {
    throw new SocialAuthError(
      `${account.account_name} (${account.platform}) is ${account.connection_status}. Please reconnect the account.`,
      401,
      false,
    );
  }

  if (!account.encrypted_access_token) {
    throw new SocialAuthError(
      `${account.account_name} (${account.platform}) has no stored access token. Please reconnect.`,
      401,
      true,
    );
  }

  const bufferMs = 2 * 60 * 1000;
  const isExpired =
    account.token_expires_at &&
    new Date(account.token_expires_at).getTime() <= Date.now() + bufferMs;

  if (!isExpired) {
    return decryptSocialToken(account.encrypted_access_token);
  }

  if (!account.encrypted_refresh_token) {
    await markAccountConnectionStatus(
      account.id,
      'expired',
      'Access token expired and no refresh token is available. Please reconnect.',
    );
    throw new SocialAuthError(
      `${account.account_name} (${account.platform}) authorization has expired. Please reconnect.`,
      401,
      false,
    );
  }

  const refreshToken = decryptSocialToken(account.encrypted_refresh_token);

  try {
    const refreshed = await refreshAccessTokenForPlatform(account.platform, refreshToken);
    const encryptedAccess = encryptSocialToken(refreshed.accessToken);
    const encryptedRefresh = refreshed.refreshToken
      ? encryptSocialToken(refreshed.refreshToken)
      : account.encrypted_refresh_token;

    await supabaseAdmin
      .from('social_accounts')
      .update({
        encrypted_access_token: encryptedAccess,
        encrypted_refresh_token: encryptedRefresh,
        token_expires_at: refreshed.expiresAt,
        connection_status: 'connected',
        last_error: null,
      })
      .eq('id', account.id);

    return refreshed.accessToken;
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Token refresh failed';
    await markAccountConnectionStatus(account.id, 'expired', msg);
    throw new SocialAuthError(
      `${account.account_name} (${account.platform}) token refresh failed: ${msg}`,
      401,
      false,
    );
  }
}

async function refreshAccessTokenForPlatform(
  platform: SocialPlatform,
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken?: string | null; expiresAt: string | null }> {
  switch (platform) {
    case 'x': {
      const credentials = Buffer.from(
        `${process.env.X_CLIENT_ID!}:${process.env.X_CLIENT_SECRET!}`,
      ).toString('base64');
      const body = new URLSearchParams({
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
        client_id: process.env.X_CLIENT_ID!,
      });
      const data = await fetchJsonOrThrow('https://api.twitter.com/2/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
        body: body.toString(),
      });
      return {
        accessToken: String(data.access_token || ''),
        refreshToken: data.refresh_token ? String(data.refresh_token) : null,
        expiresAt: new Date(Date.now() + Number(data.expires_in || 7200) * 1000).toISOString(),
      };
    }
    case 'linkedin': {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: process.env.LINKEDIN_CLIENT_ID!,
        client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
      });
      const data = await fetchJsonOrThrow('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      return {
        accessToken: String(data.access_token || ''),
        refreshToken: data.refresh_token ? String(data.refresh_token) : null,
        expiresAt: new Date(Date.now() + Number(data.expires_in || 5184000) * 1000).toISOString(),
      };
    }
    case 'tiktok': {
      const body = new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY!,
        client_secret: process.env.TIKTOK_CLIENT_SECRET!,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });
      const data = await fetchJsonOrThrow('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      return {
        accessToken: String(data.access_token || ''),
        refreshToken: data.refresh_token ? String(data.refresh_token) : null,
        expiresAt: new Date(Date.now() + Number(data.expires_in || 86400) * 1000).toISOString(),
      };
    }
    case 'youtube': {
      const body = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      });
      const data = await fetchJsonOrThrow('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      return {
        accessToken: String(data.access_token || ''),
        refreshToken: null,
        expiresAt: new Date(Date.now() + Number(data.expires_in || 3600) * 1000).toISOString(),
      };
    }
    case 'facebook':
    case 'instagram':
      throw new Error('Meta tokens must be re-authorized via OAuth when expired.');
  }
}

export async function markAccountConnectionStatus(
  accountId: string,
  status: 'connected' | 'expired' | 'revoked' | 'disconnected' | 'error',
  lastError: string | null = null,
): Promise<void> {
  await supabaseAdmin
    .from('social_accounts')
    .update({
      connection_status: status,
      last_error: lastError,
    })
    .eq('id', accountId);
}
