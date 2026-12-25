import { NextRequest, NextResponse } from 'next/server';
import { attachRefresh, requireAdmin } from '@/lib/adminSession';
import { supabaseAdmin } from '@/lib/supabase';
import { executePostPublishing } from '@/lib/social/publishingService';
import { UploadedMediaPayload } from '@/lib/social/publishers';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = requireAdmin(req);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;

  const { data: post, error: postError } = await supabaseAdmin
    .from('social_posts')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (postError || !post) {
    return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
  }

  const mediaPayloads: UploadedMediaPayload[] = [];
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    for (const entry of formData.getAll('files')) {
      if (entry instanceof File && entry.size > 0) {
        const buffer = Buffer.from(await entry.arrayBuffer());
        const isVideo = entry.type.startsWith('video/');
        mediaPayloads.push({
          name: entry.name,
          mimeType: entry.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
          sizeBytes: entry.size,
          type: isVideo ? 'video' : 'image',
          buffer,
        });
      }
    }
  }

  const outcome = await executePostPublishing(id, mediaPayloads, { onlyFailed: true });

  const res = NextResponse.json({
    postId: id,
    status: outcome.postStatus,
    results: outcome.results,
  });
  attachRefresh(res, session);
  return res;
}
