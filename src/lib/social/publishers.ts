import 'server-only';
import { SocialAccountRow, SocialAuthError, markAccountConnectionStatus } from './oauth';
import { SocialPlatform } from './platforms';

export interface UploadedMediaPayload {
  name: string;
  mimeType: string;
  sizeBytes: number;
  type: 'image' | 'video';
  buffer?: Buffer;
  publicUrl?: string;
}

export interface PublishInput {
  account: SocialAccountRow;
  accessToken: string;
  caption: string;
  title?: string | null;
  media: UploadedMediaPayload[];
  idempotencyKey: string;
}

export interface PublishResult {
  platformPostId: string;
  publishedUrl: string | null;
}

function extractApiError(status: number, bodyText: string, platform: SocialPlatform): never {
  let message = `${platform} API error (${status})`;
  try {
    const parsed = JSON.parse(bodyText) as Record<string, unknown>;
    const nested = parsed.error as Record<string, unknown> | undefined;
    message =
      (typeof nested?.message === 'string' && nested.message) ||
      (typeof parsed.detail === 'string' && parsed.detail) ||
      (typeof parsed.message === 'string' && parsed.message) ||
      (typeof parsed.error_description === 'string' && parsed.error_description) ||
      message;
  } catch {
    if (bodyText) {
      message = `${platform} API error (${status}): ${bodyText.slice(0, 240)}`;
    }
  }

  if (status === 401 || status === 403) {
    throw new SocialAuthError(
      `Authorization expired or missing permissions on ${platform}: ${message}`,
      status,
      true,
    );
  }
  if (status === 429) {
    throw new Error(`Rate limit reached on ${platform}. Please retry shortly.`);
  }
  if (status >= 500) {
    throw new Error(`${platform} is temporarily unavailable (${status}). Please retry.`);
  }
  throw new Error(message);
}

async function publishToFacebook(input: PublishInput): Promise<PublishResult> {
  const pageId = String(input.account.metadata?.page_id || input.account.platform_account_id);
  const firstMedia = input.media[0];

  if (!firstMedia) {
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: input.caption,
        access_token: input.accessToken,
      }),
    });
    const text = await res.text();
    if (!res.ok) extractApiError(res.status, text, 'facebook');
    const data = JSON.parse(text) as { id: string };
    return {
      platformPostId: data.id,
      publishedUrl: `https://www.facebook.com/${data.id}`,
    };
  }

  if (firstMedia.type === 'image') {
    if (input.media.length === 1) {
      const form = new FormData();
      form.append('caption', input.caption);
      form.append('access_token', input.accessToken);
      if (firstMedia.buffer) {
        form.append(
          'source',
          new Blob([new Uint8Array(firstMedia.buffer)], { type: firstMedia.mimeType }),
          firstMedia.name,
        );
      } else if (firstMedia.publicUrl) {
        form.append('url', firstMedia.publicUrl);
      }

      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`,
        { method: 'POST', body: form },
      );
      const text = await res.text();
      if (!res.ok) extractApiError(res.status, text, 'facebook');
      const data = JSON.parse(text) as { id: string; post_id?: string };
      const postId = data.post_id || data.id;
      return {
        platformPostId: postId,
        publishedUrl: `https://www.facebook.com/${postId}`,
      };
    }

    // Multiple images: upload unpublished photos first, then attach to feed post
    const attachedMedia: Array<{ media_fbid: string }> = [];
    for (const img of input.media) {
      const form = new FormData();
      form.append('published', 'false');
      form.append('access_token', input.accessToken);
      if (img.buffer) {
        form.append(
          'source',
          new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }),
          img.name,
        );
      } else if (img.publicUrl) {
        form.append('url', img.publicUrl);
      }
      const uploadRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`,
        { method: 'POST', body: form },
      );
      const uploadText = await uploadRes.text();
      if (!uploadRes.ok) extractApiError(uploadRes.status, uploadText, 'facebook');
      const uploadData = JSON.parse(uploadText) as { id: string };
      attachedMedia.push({ media_fbid: uploadData.id });
    }

    const feedRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: input.caption,
          attached_media: attachedMedia,
          access_token: input.accessToken,
        }),
      },
    );
    const feedText = await feedRes.text();
    if (!feedRes.ok) extractApiError(feedRes.status, feedText, 'facebook');
    const feedData = JSON.parse(feedText) as { id: string };
    return {
      platformPostId: feedData.id,
      publishedUrl: `https://www.facebook.com/${feedData.id}`,
    };
  }

  // Video upload
  const form = new FormData();
  form.append('description', input.caption);
  form.append('access_token', input.accessToken);
  if (firstMedia.buffer) {
    form.append(
      'source',
      new Blob([new Uint8Array(firstMedia.buffer)], { type: firstMedia.mimeType }),
      firstMedia.name,
    );
  } else if (firstMedia.publicUrl) {
    form.append('file_url', firstMedia.publicUrl);
  }
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`, {
    method: 'POST',
    body: form,
  });
  const text = await res.text();
  if (!res.ok) extractApiError(res.status, text, 'facebook');
  const data = JSON.parse(text) as { id: string };
  return {
    platformPostId: data.id,
    publishedUrl: `https://www.facebook.com/${pageId}/videos/${data.id}`,
  };
}

async function publishToInstagram(input: PublishInput): Promise<PublishResult> {
  const igUserId = String(input.account.metadata?.ig_user_id || input.account.platform_account_id);
  const mediaWithUrls = input.media.filter((m) => Boolean(m.publicUrl?.trim()));
  if (mediaWithUrls.length === 0) {
    throw new Error(
      'Instagram Graph API requires a publicly accessible media URL (https://...). Raw local files cannot be uploaded directly to Instagram.',
    );
  }

  let creationId: string;

  if (mediaWithUrls.length === 1) {
    const item = mediaWithUrls[0];
    const params = new URLSearchParams({
      caption: input.caption,
      access_token: input.accessToken,
    });
    if (item.type === 'video') {
      params.set('media_type', 'REELS');
      params.set('video_url', item.publicUrl!);
    } else {
      params.set('image_url', item.publicUrl!);
    }

    const createRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      { method: 'POST', body: params },
    );
    const createText = await createRes.text();
    if (!createRes.ok) extractApiError(createRes.status, createText, 'instagram');
    creationId = (JSON.parse(createText) as { id: string }).id;
  } else {
    // Carousel
    const childIds: string[] = [];
    for (const item of mediaWithUrls) {
      const childParams = new URLSearchParams({
        is_carousel_item: 'true',
        access_token: input.accessToken,
      });
      if (item.type === 'video') {
        childParams.set('media_type', 'VIDEO');
        childParams.set('video_url', item.publicUrl!);
      } else {
        childParams.set('image_url', item.publicUrl!);
      }
      const childRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
        { method: 'POST', body: childParams },
      );
      const childText = await childRes.text();
      if (!childRes.ok) extractApiError(childRes.status, childText, 'instagram');
      childIds.push((JSON.parse(childText) as { id: string }).id);
    }

    const carouselParams = new URLSearchParams({
      media_type: 'CAROUSEL',
      children: childIds.join(','),
      caption: input.caption,
      access_token: input.accessToken,
    });
    const carouselRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      { method: 'POST', body: carouselParams },
    );
    const carouselText = await carouselRes.text();
    if (!carouselRes.ok) extractApiError(carouselRes.status, carouselText, 'instagram');
    creationId = (JSON.parse(carouselText) as { id: string }).id;
  }

  const publishParams = new URLSearchParams({
    creation_id: creationId,
    access_token: input.accessToken,
  });
  const pubRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
    { method: 'POST', body: publishParams },
  );
  const pubText = await pubRes.text();
  if (!pubRes.ok) extractApiError(pubRes.status, pubText, 'instagram');
  const pubData = JSON.parse(pubText) as { id: string };

  return {
    platformPostId: pubData.id,
    publishedUrl: input.account.account_username
      ? `https://www.instagram.com/${input.account.account_username}/`
      : null,
  };
}

async function publishToX(input: PublishInput): Promise<PublishResult> {
  const mediaIds: string[] = [];

  for (const item of input.media) {
    if (!item.buffer) {
      throw new Error('X media upload requires a local file buffer.');
    }
    const form = new FormData();
    form.append(
      'media',
      new Blob([new Uint8Array(item.buffer)], { type: item.mimeType }),
      item.name,
    );
    if (item.type === 'video') {
      form.append('media_category', 'tweet_video');
    }

    const uploadRes = await fetch('https://upload.twitter.com/1.1/media/upload.json', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
      },
      body: form,
    });
    const uploadText = await uploadRes.text();
    if (!uploadRes.ok) extractApiError(uploadRes.status, uploadText, 'x');
    const uploadData = JSON.parse(uploadText) as { media_id_string: string };
    mediaIds.push(uploadData.media_id_string);
  }

  const payload: Record<string, unknown> = { text: input.caption };
  if (mediaIds.length > 0) {
    payload.media = { media_ids: mediaIds };
  }

  const res = await fetch('https://api.twitter.com/2/tweets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) extractApiError(res.status, text, 'x');
  const data = JSON.parse(text) as { data: { id: string } };
  const username = input.account.account_username || 'i/web';
  return {
    platformPostId: data.data.id,
    publishedUrl: `https://x.com/${username}/status/${data.data.id}`,
  };
}

async function publishToLinkedIn(input: PublishInput): Promise<PublishResult> {
  const authorUrn = String(
    input.account.metadata?.author_urn || `urn:li:person:${input.account.platform_account_id}`,
  );

  const mediaAssets: Array<{ status: 'READY'; media: string }> = [];
  let mediaCategory: 'NONE' | 'IMAGE' | 'VIDEO' = 'NONE';

  if (input.media.length > 0) {
    const isVideo = input.media[0].type === 'video';
    mediaCategory = isVideo ? 'VIDEO' : 'IMAGE';
    const recipe = isVideo
      ? 'urn:li:digitalmediaRecipe:feedshare-video'
      : 'urn:li:digitalmediaRecipe:feedshare-image';

    for (const item of input.media) {
      if (!item.buffer) {
        throw new Error('LinkedIn media upload requires a local file buffer.');
      }
      const regRes = await fetch('https://api.linkedin.com/v2/assets?action=registerUpload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          registerUploadRequest: {
            recipes: [recipe],
            owner: authorUrn,
            serviceRelationships: [
              {
                relationshipType: 'OWNER',
                identifier: 'urn:li:userGeneratedContent',
              },
            ],
          },
        }),
      });
      const regText = await regRes.text();
      if (!regRes.ok) extractApiError(regRes.status, regText, 'linkedin');
      const regData = JSON.parse(regText) as {
        value: {
          asset: string;
          uploadMechanism: {
            'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest': {
              uploadUrl: string;
            };
          };
        };
      };

      const uploadUrl =
        regData.value.uploadMechanism[
          'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'
        ].uploadUrl;

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          'Content-Type': item.mimeType,
        },
        body: new Uint8Array(item.buffer),
      });
      if (!putRes.ok) {
        const putText = await putRes.text();
        extractApiError(putRes.status, putText, 'linkedin');
      }
      mediaAssets.push({ status: 'READY', media: regData.value.asset });
    }
  }

  const res = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author: authorUrn,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: { text: input.caption },
          shareMediaCategory: mediaCategory,
          ...(mediaAssets.length > 0 ? { media: mediaAssets } : {}),
        },
      },
      visibility: {
        'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC',
      },
    }),
  });
  const text = await res.text();
  if (!res.ok) extractApiError(res.status, text, 'linkedin');
  const data = JSON.parse(text) as { id: string };
  return {
    platformPostId: data.id,
    publishedUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(data.id)}/`,
  };
}

async function publishToTikTok(input: PublishInput): Promise<PublishResult> {
  const video = input.media.find((m) => m.type === 'video');
  if (!video || !video.buffer) {
    throw new Error('TikTok requires an MP4 video file uploaded from your device.');
  }

  const initRes = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      post_info: {
        title: input.caption.slice(0, 2200),
        privacy_level: 'SELF_ONLY', // Safe default for unaudited apps; configurable after TikTok App Audit
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false,
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: video.buffer.length,
        chunk_size: video.buffer.length,
        total_chunk_count: 1,
      },
    }),
  });
  const initText = await initRes.text();
  if (!initRes.ok) extractApiError(initRes.status, initText, 'tiktok');
  const initData = JSON.parse(initText) as {
    data: { publish_id: string; upload_url: string };
  };

  const uploadRes = await fetch(initData.data.upload_url, {
    method: 'PUT',
    headers: {
      'Content-Type': video.mimeType,
      'Content-Length': String(video.buffer.length),
      'Content-Range': `bytes 0-${video.buffer.length - 1}/${video.buffer.length}`,
    },
    body: new Uint8Array(video.buffer),
  });
  if (!uploadRes.ok) {
    const upText = await uploadRes.text();
    extractApiError(uploadRes.status, upText, 'tiktok');
  }

  return {
    platformPostId: initData.data.publish_id,
    publishedUrl: null,
  };
}

async function publishToYouTube(input: PublishInput): Promise<PublishResult> {
  const video = input.media.find((m) => m.type === 'video');
  if (!video || !video.buffer) {
    throw new Error('YouTube requires an MP4 video file.');
  }

  const boundary = `pba_yt_${input.idempotencyKey.replace(/[^a-zA-Z0-9]/g, '')}`;
  const metadata = JSON.stringify({
    snippet: {
      title: (input.title || input.caption.slice(0, 95) || 'Pan-African Bitcoin Academy Video').trim(),
      description: input.caption,
      categoryId: '27', // Education
    },
    status: {
      privacyStatus: 'public',
    },
  });

  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${video.mimeType}\r\n\r\n`,
    'utf8',
  );
  const closing = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([preamble, video.buffer, closing]);

  const res = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
      body,
    },
  );
  const text = await res.text();
  if (!res.ok) extractApiError(res.status, text, 'youtube');
  const data = JSON.parse(text) as { id: string };
  return {
    platformPostId: data.id,
    publishedUrl: `https://www.youtube.com/watch?v=${data.id}`,
  };
}

export async function publishToPlatform(input: PublishInput): Promise<PublishResult> {
  try {
    switch (input.account.platform) {
      case 'facebook':
        return await publishToFacebook(input);
      case 'instagram':
        return await publishToInstagram(input);
      case 'x':
        return await publishToX(input);
      case 'linkedin':
        return await publishToLinkedIn(input);
      case 'tiktok':
        return await publishToTikTok(input);
      case 'youtube':
        return await publishToYouTube(input);
    }
  } catch (error) {
    if (error instanceof SocialAuthError && error.markExpired) {
      await markAccountConnectionStatus(input.account.id, 'expired', error.message);
    }
    throw error;
  }
}
