import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import {
  assertCertificateServerConfig,
  createCertificateDownloadUrl,
  createOtsProofDownloadUrl,
} from '@/lib/certificates';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ certificateNumber: string }> }
) {
  try {
    assertCertificateServerConfig();
    const { certificateNumber } = await params;
    if (!/^PBA-\d{4}-[A-F0-9]{32}$/.test(certificateNumber)) {
      return NextResponse.json({ error: 'Certificate not found.' }, { status: 404 });
    }

    const { data: certificate, error } = await supabaseAdmin
      .from('certificates')
      .select('certificate_number, student_name, programme_name, cohort_name, issued_at, pdf_path, certificate_hash, hash_algorithm, ots_proof_path, nostr_event_id, blockchain_timestamp, verification_status, status')
      .eq('certificate_number', certificateNumber)
      .maybeSingle();
    if (error) throw new Error(`Could not load certificate record: ${error.message}`);
    if (!certificate) return NextResponse.json({ error: 'Certificate not found.' }, { status: 404 });

    const downloadUrl = certificate.status === 'valid'
      ? await createCertificateDownloadUrl(certificate.pdf_path)
      : null;
    const proofUrl = certificate.ots_proof_path
      ? await createOtsProofDownloadUrl(certificate.ots_proof_path)
      : null;

    return NextResponse.json({
      certificate: {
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
        downloadUrl,
        proofUrl,
        nostrEventId: certificate.nostr_event_id,
      },
    });
  } catch (error) {
    console.error('[certificates/verify] Certificate verification lookup failed:', error);
    return NextResponse.json({ error: 'Certificate verification is temporarily unavailable.' }, { status: 500 });
  }
}
