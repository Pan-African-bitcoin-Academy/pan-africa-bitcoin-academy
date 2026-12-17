import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, requireStudent } from '@/lib/session';
import { supabaseAdmin } from '@/lib/supabase';
import { applyRateLimit } from '@/lib/api-rate-limit';
import { sanitizeName } from '@/lib/validation';
import {
  createCertificateDownloadUrl,
  createOtsProofDownloadUrl,
  getCertificateVerificationUrl,
  issueCertificateIfEligible,
} from '@/lib/certificates';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const rateLimitResponse = applyRateLimit(req, {
    config: { maxRequests: 10, windowMs: 15 * 60 * 1000 },
  });
  if (rateLimitResponse) return rateLimitResponse;

  const session = requireStudent(req);
  if (!session || requireAdmin(req)) {
    return NextResponse.json({ error: 'Student authentication is required.' }, { status: 401 });
  }

  try {
    let requestBody: unknown;
    try {
      requestBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'A valid JSON request body is required.' }, { status: 400 });
    }
    if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
      return NextResponse.json({ error: 'A valid JSON request body is required.' }, { status: 400 });
    }
    const requestedName = (requestBody as Record<string, unknown>).studentName;
    if (requestedName !== undefined && typeof requestedName !== 'string') {
      return NextResponse.json({ error: 'Certificate name must be text.' }, { status: 400 });
    }
    const confirmedStudentName = typeof requestedName === 'string'
      ? sanitizeName(requestedName, 100)
      : undefined;
    if (requestedName !== undefined && !confirmedStudentName) {
      return NextResponse.json({ error: 'Enter a valid name for your certificate.' }, { status: 400 });
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, email, name')
      .eq('id', session.userId)
      .maybeSingle();
    if (profileError) throw new Error(`Could not verify student session: ${profileError.message}`);
    if (!profile || profile.email?.toLowerCase().trim() !== session.email.toLowerCase().trim()) {
      return NextResponse.json({ error: 'Student session does not match an academy profile.' }, { status: 403 });
    }

    const result = await issueCertificateIfEligible(profile.id, confirmedStudentName);
    const certificate = result.certificate;
    const urls = certificate
      ? {
          downloadUrl: await createCertificateDownloadUrl(certificate.pdf_path),
          proofUrl: certificate.ots_proof_path
            ? await createOtsProofDownloadUrl(certificate.ots_proof_path)
            : null,
          verificationUrl: getCertificateVerificationUrl(certificate.certificate_number),
        }
      : null;

    return NextResponse.json({
      success: true,
      eligibility: result.eligibility,
      profileName: profile.name?.trim() || null,
      nameConfirmationRequired: result.eligibility.eligible && !certificate,
      certificate: certificate
        ? {
            certificateNumber: certificate.certificate_number,
            studentName: certificate.student_name,
            programmeName: certificate.programme_name,
            cohortName: certificate.cohort_name,
            issuedAt: certificate.issued_at,
            certificateHash: certificate.certificate_hash,
            hashAlgorithm: certificate.hash_algorithm,
            status: certificate.status,
            verificationStatus: certificate.verification_status,
            blockchainTimestamp: certificate.blockchain_timestamp,
            ...urls,
          }
        : null,
    });
  } catch (error) {
    console.error('[certificates/me] Certificate status/issuance failed:', error);
    return NextResponse.json(
      { error: 'Certificate status could not be checked. Please try again later.' },
      { status: 500 }
    );
  }
}
