export type SocialPlatform =
  | 'facebook'
  | 'instagram'
  | 'x'
  | 'linkedin'
  | 'tiktok'
  | 'youtube';

export type ConnectionStatus =
  | 'connected'
  | 'expired'
  | 'revoked'
  | 'disconnected'
  | 'error';

export type PostStatus =
  | 'draft'
  | 'scheduled'
  | 'publishing'
  | 'published'
  | 'partially_published'
  | 'failed'
  | 'cancelled';

export type PlatformPublishingStatus =
  | 'pending'
  | 'publishing'
  | 'published'
  | 'failed'
  | 'cancelled';

export interface PlatformSpec {
  id: SocialPlatform;
  name: string;
  shortName: string;
  maxCaptionLength: number;
  supportsTitle?: boolean;
  maxTitleLength?: number;
  supportsTextOnly: boolean;
  supportsImages: boolean;
  supportsVideo: boolean;
  maxImages: number;
  maxVideos: number;
  allowedImageMimeTypes: string[];
  allowedVideoMimeTypes: string[];
  maxImageSizeBytes: number;
  maxVideoSizeBytes: number;
  maxVideoDurationSeconds?: number;
  minImageWidth?: number;
  maxHashtags?: number;
  maxMentions?: number;
  supportsMentionLookup: boolean;
  mentionNotes: string;
  /** True when the official API requires a public media URL instead of raw binary upload. */
  requiresPublicMediaUrl: boolean;
  apiLimitations: string;
  requiredEnvVars: string[];
}

export const VERCEL_SERVERLESS_PAYLOAD_LIMIT_BYTES = Math.floor(4.5 * 1024 * 1024);

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];

export const SUPPORTED_VIDEO_MIME_TYPES = ['video/mp4'];

export const PLATFORM_SPECS: Record<SocialPlatform, PlatformSpec> = {
  facebook: {
    id: 'facebook',
    name: 'Facebook Pages',
    shortName: 'Facebook',
    maxCaptionLength: 63206,
    supportsTextOnly: true,
    supportsImages: true,
    supportsVideo: true,
    maxImages: 10,
    maxVideos: 1,
    allowedImageMimeTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
    allowedVideoMimeTypes: ['video/mp4'],
    maxImageSizeBytes: 10 * 1024 * 1024, // 10 MB
    maxVideoSizeBytes: 1024 * 1024 * 1024, // 1 GB (note: Vercel direct API limit is 4.5 MB)
    maxVideoDurationSeconds: 240 * 60,
    minImageWidth: 200,
    supportsMentionLookup: false,
    mentionNotes:
      'Facebook Graph API publishes @username as plain text; clickable Page mentions require Page Public Content Access and @[page-id] tagging.',
    requiresPublicMediaUrl: false,
    apiLimitations:
      'Requires a Facebook Page (personal profiles are not supported) and Meta App Review for pages_manage_posts and pages_read_engagement in Live mode.',
    requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram Professional',
    shortName: 'Instagram',
    maxCaptionLength: 2200,
    supportsTextOnly: false,
    supportsImages: true,
    supportsVideo: true,
    maxImages: 10,
    maxVideos: 1,
    allowedImageMimeTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    allowedVideoMimeTypes: ['video/mp4'],
    maxImageSizeBytes: 8 * 1024 * 1024, // 8 MB
    maxVideoSizeBytes: 100 * 1024 * 1024, // 100 MB
    maxVideoDurationSeconds: 15 * 60,
    minImageWidth: 320,
    maxHashtags: 30,
    maxMentions: 20,
    supportsMentionLookup: false,
    mentionNotes:
      'Instagram Graph API supports up to 30 hashtags and 20 @mentions in captions; clickable resolution is handled by Instagram when published.',
    requiresPublicMediaUrl: true,
    apiLimitations:
      'Requires an Instagram Business or Creator account linked to a Facebook Page, plus Meta App Review for instagram_content_publish. Instagram Graph API requires a publicly accessible media URL (raw local file upload is not supported directly by Graph API).',
    requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
  },
  x: {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X',
    maxCaptionLength: 280,
    supportsTextOnly: true,
    supportsImages: true,
    supportsVideo: true,
    maxImages: 4,
    maxVideos: 1,
    allowedImageMimeTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
    allowedVideoMimeTypes: ['video/mp4'],
    maxImageSizeBytes: 5 * 1024 * 1024, // 5 MB
    maxVideoSizeBytes: 512 * 1024 * 1024, // 512 MB
    maxVideoDurationSeconds: 140,
    supportsMentionLookup: true,
    mentionNotes:
      'X API v2 links valid @username mentions automatically and supports official username lookup when an X account is connected.',
    requiresPublicMediaUrl: false,
    apiLimitations:
      'Uses X API v2 OAuth 2.0 with PKCE (tweet.write, users.read, offline.access). Media upload requires X API tier access for media endpoints.',
    requiredEnvVars: ['X_CLIENT_ID', 'X_CLIENT_SECRET'],
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    shortName: 'LinkedIn',
    maxCaptionLength: 3000,
    supportsTextOnly: true,
    supportsImages: true,
    supportsVideo: true,
    maxImages: 9,
    maxVideos: 1,
    allowedImageMimeTypes: ['image/jpeg', 'image/jpg', 'image/png'],
    allowedVideoMimeTypes: ['video/mp4'],
    maxImageSizeBytes: 10 * 1024 * 1024, // 10 MB
    maxVideoSizeBytes: 200 * 1024 * 1024, // 200 MB
    maxVideoDurationSeconds: 10 * 60,
    supportsMentionLookup: false,
    mentionNotes:
      'LinkedIn UGC Posts API publishes @username as plain text unless formatted with an Organization/Member URN; plain @handles are not auto-tagged.',
    requiresPublicMediaUrl: false,
    apiLimitations:
      'Uses LinkedIn OAuth 2.0 (w_member_social or w_organization_social). Posting to a LinkedIn Organization Page requires Marketing Developer Platform approval.',
    requiredEnvVars: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    shortName: 'TikTok',
    maxCaptionLength: 2200,
    supportsTextOnly: false,
    supportsImages: false,
    supportsVideo: true,
    maxImages: 0,
    maxVideos: 1,
    allowedImageMimeTypes: [],
    allowedVideoMimeTypes: ['video/mp4'],
    maxImageSizeBytes: 0,
    maxVideoSizeBytes: 500 * 1024 * 1024, // 500 MB
    maxVideoDurationSeconds: 10 * 60,
    supportsMentionLookup: false,
    mentionNotes:
      'TikTok Content Posting API publishes @username in captions as plain text; clickable user mentions are not resolved via API.',
    requiresPublicMediaUrl: false,
    apiLimitations:
      'Requires TikTok Content Posting API (video.publish) approval. Only MP4 video posts are supported; unaudited apps post as private/self-only until TikTok App Audit is approved.',
    requiredEnvVars: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YouTube',
    maxCaptionLength: 5000,
    supportsTitle: true,
    maxTitleLength: 100,
    supportsTextOnly: false,
    supportsImages: false,
    supportsVideo: true,
    maxImages: 0,
    maxVideos: 1,
    allowedImageMimeTypes: [],
    allowedVideoMimeTypes: ['video/mp4'],
    maxImageSizeBytes: 0,
    maxVideoSizeBytes: 2 * 1024 * 1024 * 1024, // 2 GB
    maxHashtags: 15,
    supportsMentionLookup: false,
    mentionNotes:
      'YouTube Data API v3 publishes @handle in descriptions as written (max 15 hashtags recommended; >15 hashtags are ignored by YouTube).',
    requiresPublicMediaUrl: false,
    apiLimitations:
      'Requires YouTube Data API v3 (youtube.upload scope) and Google OAuth verification for public uploads. Only video uploads are supported.',
    requiredEnvVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  },
};

export const ALL_PLATFORMS: SocialPlatform[] = [
  'facebook',
  'instagram',
  'x',
  'linkedin',
  'tiktok',
  'youtube',
];

export interface MediaValidationInput {
  type: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  name: string;
  publicUrl?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
}

export interface PlatformValidationInput {
  platform: SocialPlatform;
  caption: string;
  title?: string;
  media: MediaValidationInput[];
  hasPublicMediaUrl?: boolean;
}

export function countHashtags(text: string): number {
  const matches = text.match(/(^|\s)#[A-Za-z0-9_]+/g);
  return matches ? matches.length : 0;
}

export function countMentions(text: string): number {
  const matches = text.match(/(^|\s)@[A-Za-z0-9._]+/g);
  return matches ? matches.length : 0;
}

/**
 * Validates post content and media against a specific platform's API rules.
 */
export function validatePlatformPost(input: PlatformValidationInput): string[] {
  const spec = PLATFORM_SPECS[input.platform];
  const errors: string[] = [];
  const trimmedCaption = input.caption.trim();

  if (spec.supportsTextOnly && !trimmedCaption && input.media.length === 0) {
    errors.push(`${spec.shortName}: Post caption or media is required.`);
  }

  if (trimmedCaption.length > spec.maxCaptionLength) {
    errors.push(
      `${spec.shortName}: Caption exceeds ${spec.maxCaptionLength.toLocaleString()} characters (${trimmedCaption.length}).`,
    );
  }

  const hashtagCount = countHashtags(trimmedCaption);
  if (spec.maxHashtags && hashtagCount > spec.maxHashtags) {
    errors.push(
      `${spec.shortName}: Too many hashtags (${hashtagCount}/${spec.maxHashtags} max).`,
    );
  }

  const mentionCount = countMentions(trimmedCaption);
  if (spec.maxMentions && mentionCount > spec.maxMentions) {
    errors.push(
      `${spec.shortName}: Too many @mentions (${mentionCount}/${spec.maxMentions} max).`,
    );
  }

  if (spec.supportsTitle) {
    const title = (input.title || '').trim();
    if (!title) {
      errors.push(`${spec.shortName}: Video title is required.`);
    } else if (spec.maxTitleLength && title.length > spec.maxTitleLength) {
      errors.push(
        `${spec.shortName}: Video title exceeds ${spec.maxTitleLength} characters.`,
      );
    }
  }

  if (!spec.supportsTextOnly && input.media.length === 0 && !input.hasPublicMediaUrl) {
    errors.push(`${spec.shortName}: Requires at least one media item (text-only posts are not supported).`);
  }

  const images = input.media.filter((m) => m.type === 'image');
  const videos = input.media.filter((m) => m.type === 'video');

  if (images.length > 0 && !spec.supportsImages) {
    errors.push(`${spec.shortName}: Image posts are not supported by this platform's API.`);
  }
  if (videos.length > 0 && !spec.supportsVideo) {
    errors.push(`${spec.shortName}: Video posts are not supported.`);
  }
  if (images.length > 0 && videos.length > 0) {
    errors.push(`${spec.shortName}: Mixing images and videos in the same post is not supported.`);
  }
  if (images.length > spec.maxImages && spec.maxImages > 0) {
    errors.push(`${spec.shortName}: Maximum ${spec.maxImages} images allowed.`);
  }
  if (videos.length > spec.maxVideos && spec.maxVideos > 0) {
    errors.push(`${spec.shortName}: Maximum ${spec.maxVideos} video allowed.`);
  }

  for (const item of input.media) {
    const normalizedMime = item.mimeType.toLowerCase();
    if (item.type === 'image' && spec.supportsImages) {
      if (!spec.allowedImageMimeTypes.includes(normalizedMime)) {
        errors.push(
          `${spec.shortName}: Image "${item.name}" (${item.mimeType}) is not supported. Allowed: ${spec.allowedImageMimeTypes.join(', ')}.`,
        );
      }
      if (item.sizeBytes > spec.maxImageSizeBytes) {
        errors.push(
          `${spec.shortName}: Image "${item.name}" exceeds max size (${Math.round(spec.maxImageSizeBytes / (1024 * 1024))} MB).`,
        );
      }
      if (spec.minImageWidth && item.width && item.width < spec.minImageWidth) {
        errors.push(
          `${spec.shortName}: Image "${item.name}" width (${item.width}px) is below minimum ${spec.minImageWidth}px.`,
        );
      }
    }
    if (item.type === 'video' && spec.supportsVideo) {
      if (!spec.allowedVideoMimeTypes.includes(normalizedMime)) {
        errors.push(
          `${spec.shortName}: Video "${item.name}" (${item.mimeType}) is not supported. Allowed: ${spec.allowedVideoMimeTypes.join(', ')}.`,
        );
      }
      if (item.sizeBytes > spec.maxVideoSizeBytes) {
        errors.push(
          `${spec.shortName}: Video "${item.name}" exceeds max size (${Math.round(spec.maxVideoSizeBytes / (1024 * 1024))} MB).`,
        );
      }
      if (
        spec.maxVideoDurationSeconds &&
        item.durationSeconds &&
        item.durationSeconds > spec.maxVideoDurationSeconds
      ) {
        errors.push(
          `${spec.shortName}: Video "${item.name}" (${Math.round(item.durationSeconds)}s) exceeds max duration (${spec.maxVideoDurationSeconds}s).`,
        );
      }
    }
  }

  if (spec.requiresPublicMediaUrl && input.media.length > 0 && !input.hasPublicMediaUrl) {
    const allHavePublicUrl = input.media.every((m) => Boolean(m.publicUrl?.trim()));
    if (!allHavePublicUrl) {
      errors.push(
        `${spec.shortName}: Instagram Graph API requires a publicly accessible media URL (https://...) because raw local files cannot be uploaded directly.`,
      );
    }
  }

  return errors;
}

export function isPlatformConfigured(platform: SocialPlatform): boolean {
  const spec = PLATFORM_SPECS[platform];
  return (
    Boolean(process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim()) &&
    spec.requiredEnvVars.every((key) => Boolean(process.env[key]?.trim()))
  );
}
