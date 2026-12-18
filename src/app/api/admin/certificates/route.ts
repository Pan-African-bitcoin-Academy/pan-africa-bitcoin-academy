import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import {
  assertCertificateServerConfig,
  createCertificateDownloadUrl,
  createOtsProofDownloadUrl,
  getCertificateVerificationUrl,
} from '@/lib/certificates';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) {
    return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
  }

  try {
    assertCertificateServerConfig();
    const rawSearch = req.nextUrl.searchParams.get('search')?.trim() || '';
    const search = rawSearch
      .slice(0, 100)
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    const status = req.nextUrl.searchParams.get('status') || 'all';
    if (!['all', 'valid', 'revoked'].includes(status)) {
      return NextResponse.json({ error: 'Invalid certificate status filter.' }, { status: 400 });
    }

    const requestedLimit = Number(req.nextUrl.searchParams.get('limit') || 25);
    const requestedOffset = Number(req.nextUrl.searchParams.get('offset') || 0);
    const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 50) : 25;
    const offset = Number.isInteger(requestedOffset) ? Math.min(Math.max(requestedOffset, 0), 10000) : 0;
    let query = supabaseAdmin
      .from('certificates')
      .select(
        'id, user_id, certificate_number, student_name, programme_name, cohort_name, issued_at, certificate_hash, hash_algorithm, ots_proof_path, blockchain_timestamp, verification_status, status, revoked_at, revocation_reason, timestamp_attempts, timestamp_last_error, pdf_path',
        { count: 'exact' }
      )
      .order('issued_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (status !== 'all') query = query.eq('status', status);
    if (search) query = query.or(`student_name.ilike.%${search}%,certificate_number.ilike.%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) throw new Error(`Could not list certificates: ${error.message}`);

    const userIds = [...new Set((rows || []).map((row) => row.user_id))];
    const profilesById = new Map<string, { email: string | null }>();
    if (userIds.length) {
      const { data: profiles, error: profilesError } = await supabaseAdmin
        .from('profiles')
        .select('id, email')
        .in('id', userIds);
      if (profilesError) throw new Error(`Could not load certificate owners: ${profilesError.message}`);
      for (const profile of profiles || []) profilesById.set(profile.id, { email: profile.email });
    }

    const certificates = await Promise.all((rows || []).map(async (certificate) => ({
      id: certificate.id,
      certificateNumber: certificate.certificate_number,
      studentName: certificate.student_name,
      studentEmail: profilesById.get(certificate.user_id)?.email || null,
      programmeName: certificate.programme_name,
      cohortName: certificate.cohort_name,
      issuedAt: certificate.issued_at,
      certificateHash: certificate.certificate_hash,
      hashAlgorithm: certificate.hash_algorithm,
      verificationStatus: certificate.verification_status,
      blockchainTimestamp: certificate.blockchain_timestamp,
      status: certificate.status,
      revokedAt: certificate.revoked_at,
      revocationReason: certificate.revocation_reason,
      timestampAttempts: certificate.timestamp_attempts,
      timestampLastError: certificate.timestamp_last_error,
      downloadUrl: await createCertificateDownloadUrl(certificate.pdf_path),
      proofUrl: certificate.ots_proof_path
        ? await createOtsProofDownloadUrl(certificate.ots_proof_path)
        : null,
      verificationUrl: getCertificateVerificationUrl(certificate.certificate_number),
    })));

    return NextResponse.json({
      certificates,
      total: count || 0,
      limit,
      offset,
    });
  } catch (error) {
    console.error('[admin/certificates] Certificate list failed:', error);
    return NextResponse.json({ error: 'Could not load certificates.' }, { status: 500 });
  }
}
