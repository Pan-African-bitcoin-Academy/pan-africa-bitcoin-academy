import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { assertCertificateServerConfig } from '@/lib/certificates';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ certificateId: string }> }
) {
  const admin = requireAdmin(req);
  if (!admin) return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });

  try {
    assertCertificateServerConfig();
    const { certificateId } = await params;
    const body = await req.json();
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > 1000) {
      return NextResponse.json({ error: 'A revocation reason of 1–1000 characters is required.' }, { status: 400 });
    }

    const { data: certificate, error: lookupError } = await supabaseAdmin
      .from('certificates')
      .select('id, status')
      .eq('id', certificateId)
      .maybeSingle();
    if (lookupError) throw new Error(`Could not load certificate: ${lookupError.message}`);
    if (!certificate) return NextResponse.json({ error: 'Certificate not found.' }, { status: 404 });
    if (certificate.status === 'revoked') {
      return NextResponse.json({ error: 'Certificate is already revoked.' }, { status: 409 });
    }

    const { data: revokedCertificate, error: updateError } = await supabaseAdmin
      .from('certificates')
      .update({
        status: 'revoked',
        revoked_at: new Date().toISOString(),
        revocation_reason: reason,
        revoked_by: admin.adminId,
      })
      .eq('id', certificate.id)
      .eq('status', 'valid')
      .select('id, certificate_number, revoked_at')
      .maybeSingle();
    if (updateError) throw new Error(`Could not revoke certificate: ${updateError.message}`);
    if (!revokedCertificate) return NextResponse.json({ error: 'Certificate status changed; reload and try again.' }, { status: 409 });

    return NextResponse.json({
      success: true,
      certificateNumber: revokedCertificate.certificate_number,
      revokedAt: revokedCertificate.revoked_at,
    });
  } catch (error) {
    console.error('[admin/certificates/revoke] Revocation failed:', error);
    return NextResponse.json({ error: 'Certificate revocation failed.' }, { status: 500 });
  }
}
