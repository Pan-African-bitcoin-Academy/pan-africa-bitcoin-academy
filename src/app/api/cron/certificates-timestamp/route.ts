import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_RESILIENCE, OpenTimestampsClient } from '@otskit/client';
import { supabaseAdmin } from '@/lib/supabase';
import { assertCertificateServerConfig, certificateConstants } from '@/lib/certificates';

export const runtime = 'nodejs';
export const maxDuration = 60;

type PendingCertificate = {
  id: string;
  certificate_number: string;
  certificate_hash: string;
  ots_proof_path: string | null;
  timestamp_attempts: number;
};

function isAuthorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = req.headers.get('authorization') || '';
  const expected = `Bearer ${secret || ''}`;
  if (!secret || authorization.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(authorization), Buffer.from(expected));
}

async function storeProof(path: string, proof: Uint8Array) {
  const { error } = await supabaseAdmin.storage
    .from(certificateConstants.bucket)
    .upload(path, Buffer.from(proof), {
      contentType: 'application/octet-stream',
      upsert: true,
    });
  if (error) throw new Error(`Could not store OpenTimestamps proof: ${error.message}`);
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  try {
    assertCertificateServerConfig();
  } catch (error) {
    console.error('[cron/certificates-timestamp] Server configuration is incomplete:', error);
    return NextResponse.json({ error: 'Timestamp worker is not configured.' }, { status: 503 });
  }

  const { data: certificates, error } = await supabaseAdmin
    .from('certificates')
    .select('id, certificate_number, certificate_hash, ots_proof_path, timestamp_attempts')
    .eq('status', 'valid')
    .in('verification_status', ['pending', 'failed'])
    .order('timestamp_last_attempt_at', { ascending: true, nullsFirst: true })
    .limit(2);
  if (error) {
    console.error('[cron/certificates-timestamp] Could not load timestamp queue:', error);
    return NextResponse.json({ error: 'Could not load timestamp queue.' }, { status: 500 });
  }

  const client = new OpenTimestampsClient({
    logger: console,
    resilience: {
      ...DEFAULT_RESILIENCE,
      totalTimeoutMs: 15_000,
      connectTimeoutMs: 5_000,
      retries: {
        ...DEFAULT_RESILIENCE.retries,
        enabled: true,
        maxAttempts: 2,
        backoff: {
          strategy: 'exponential',
          initialDelayMs: 200,
          maxDelayMs: 1_000,
          jitter: 'full',
        },
      },
    },
  });
  const results: Array<{ certificateNumber: string; status: string }> = [];
  for (const certificate of (certificates || []) as PendingCertificate[]) {
    const now = new Date().toISOString();
    try {
      const digest = Buffer.from(certificate.certificate_hash, 'hex');
      let proof: Buffer;
      if (certificate.ots_proof_path) {
        const { data: storedProof, error: downloadError } = await supabaseAdmin.storage
          .from(certificateConstants.bucket)
          .download(certificate.ots_proof_path);
        if (downloadError || !storedProof) {
          throw new Error(`Could not read existing proof: ${downloadError?.message || 'proof missing'}`);
        }
        proof = Buffer.from(await storedProof.arrayBuffer());
        try {
          proof = await client.upgrade(proof);
        } catch (upgradeError) {
          if (!(upgradeError instanceof Error && upgradeError.name === 'UpgradeError')) {
            throw upgradeError;
          }
        }
      } else {
        proof = await client.stamp(digest);
      }

      const proofPath = certificate.ots_proof_path || `proofs/${certificate.certificate_number}.pdf.ots`;
      await storeProof(proofPath, proof);
      const verification = await client.verify(proof, digest);
      if (verification.status === 'network_error') {
        throw new Error(`OpenTimestamps proof verification is unavailable: ${verification.reason}`);
      }
      if (verification.status === 'invalid') {
        throw new Error(`OpenTimestamps proof failed integrity verification: ${verification.reason}`);
      }
      const verified = verification.status === 'verified';
      const bitcoinTimestamp = verified ? verification.blockTime : null;
      const { error: updateError } = await supabaseAdmin
        .from('certificates')
        .update({
          ots_proof_path: proofPath,
          verification_status: verified ? 'verified' : 'pending',
          blockchain_timestamp: bitcoinTimestamp ? new Date(bitcoinTimestamp * 1000).toISOString() : null,
          timestamp_attempts: certificate.timestamp_attempts + 1,
          timestamp_last_attempt_at: now,
          timestamp_last_error: verification.status === 'pending' ? verification.reason.slice(0, 1000) : null,
        })
        .eq('id', certificate.id)
        .eq('status', 'valid');
      if (updateError) throw new Error(`Could not update timestamp status: ${updateError.message}`);
      results.push({ certificateNumber: certificate.certificate_number, status: verified ? 'verified' : 'pending' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[cron/certificates-timestamp] ${certificate.certificate_number} timestamp attempt failed:`, message);
      const { error: updateError } = await supabaseAdmin
        .from('certificates')
        .update({
          verification_status: 'failed',
          timestamp_attempts: certificate.timestamp_attempts + 1,
          timestamp_last_attempt_at: now,
          timestamp_last_error: message.slice(0, 1000),
        })
        .eq('id', certificate.id)
        .eq('status', 'valid');
      if (updateError) console.error('[cron/certificates-timestamp] Could not record timestamp failure:', updateError);
      results.push({ certificateNumber: certificate.certificate_number, status: 'failed' });
    }
  }

  return NextResponse.json({ processed: results.length, results });
}
