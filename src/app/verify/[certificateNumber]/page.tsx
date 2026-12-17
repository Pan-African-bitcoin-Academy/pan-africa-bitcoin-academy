'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, Clock3, Download, ShieldAlert, XCircle } from 'lucide-react';

type VerifiedCertificate = {
  certificateNumber: string;
  studentName: string;
  programmeName: string;
  cohortName: string | null;
  issuedAt: string;
  certificateHash: string;
  hashAlgorithm: string;
  status: 'valid' | 'revoked';
  verificationStatus: 'pending' | 'verified' | 'failed';
  blockchainTimestamp: string | null;
  downloadUrl: string | null;
  proofUrl: string | null;
  nostrEventId: string | null;
};

export default function CertificateVerificationPage() {
  const params = useParams<{ certificateNumber: string }>();
  const certificateNumber = params.certificateNumber;
  const [certificate, setCertificate] = useState<VerifiedCertificate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`/api/certificates/verify/${encodeURIComponent(certificateNumber)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Certificate could not be found.');
        return data.certificate as VerifiedCertificate;
      })
      .then((data) => {
        if (active) setCertificate(data);
      })
      .catch((fetchError: unknown) => {
        if (active) setError(fetchError instanceof Error ? fetchError.message : 'Certificate could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [certificateNumber]);

  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-12 text-zinc-100 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm font-semibold text-orange-400 hover:text-orange-300">
          Pan-African Bitcoin Academy
        </Link>
        <h1 className="mt-6 text-3xl font-bold">Certificate verification</h1>
        {loading ? (
          <p className="mt-8 text-zinc-400">Loading certificate record…</p>
        ) : error ? (
          <div className="mt-8 rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-red-200" role="alert">
            <XCircle className="mb-3" aria-hidden="true" />
            {error}
          </div>
        ) : certificate ? (
          <section className="mt-8 space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 sm:p-8">
            <div className={`flex items-center gap-3 text-lg font-semibold ${certificate.status === 'valid' ? 'text-emerald-300' : 'text-red-300'}`}>
              {certificate.status === 'valid'
                ? <CheckCircle2 aria-hidden="true" />
                : <ShieldAlert aria-hidden="true" />}
              {certificate.status === 'valid' ? 'Certificate issued by PBA — valid' : 'Certificate revoked'}
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div><dt className="text-sm text-zinc-400">Student</dt><dd className="mt-1 font-medium">{certificate.studentName}</dd></div>
              <div><dt className="text-sm text-zinc-400">Certificate number</dt><dd className="mt-1 font-mono">{certificate.certificateNumber}</dd></div>
              <div><dt className="text-sm text-zinc-400">Programme</dt><dd className="mt-1">{certificate.programmeName}</dd></div>
              <div><dt className="text-sm text-zinc-400">Cohort</dt><dd className="mt-1">{certificate.cohortName || 'Not recorded'}</dd></div>
              <div><dt className="text-sm text-zinc-400">Issued (UTC)</dt><dd className="mt-1">{new Date(certificate.issuedAt).toLocaleString(undefined, { timeZone: 'UTC' })}</dd></div>
            </dl>

            <div className="rounded-lg border border-zinc-700 bg-zinc-950/70 p-4">
              <h2 className="font-semibold">Document integrity</h2>
              <p className="mt-2 text-sm text-zinc-300">SHA-256 hash recorded for the exact issued PDF:</p>
              <code className="mt-2 block break-all text-xs text-cyan-200">{certificate.certificateHash}</code>
            </div>

            <div className="rounded-lg border border-zinc-700 bg-zinc-950/70 p-4">
              <h2 className="font-semibold">Bitcoin timestamp</h2>
              <p className="mt-2 flex items-center gap-2 text-sm text-zinc-300">
                {certificate.verificationStatus === 'verified'
                  ? <><CheckCircle2 size={16} className="text-emerald-300" /> OpenTimestamps proof independently verified against Bitcoin.</>
                  : certificate.verificationStatus === 'failed'
                    ? <><XCircle size={16} className="text-amber-300" /> Timestamp submission or verification needs retry; no Bitcoin timestamp is claimed.</>
                    : <><Clock3 size={16} className="text-amber-300" /> Timestamp proof is pending Bitcoin confirmation; it is not yet verified.</>}
              </p>
              {certificate.blockchainTimestamp && certificate.verificationStatus === 'verified' && (
                <p className="mt-2 text-sm text-emerald-200">
                  Bitcoin block timestamp: {new Date(certificate.blockchainTimestamp).toLocaleString()}
                </p>
              )}
              {certificate.proofUrl && (
                <div className="mt-3 space-y-2 text-sm">
                  <a className="text-cyan-300 underline" href={certificate.proofUrl} download={`${certificate.certificateNumber}.pdf.ots`}>
                    Download OpenTimestamps proof
                  </a>
                  <p className="text-zinc-400">
                    Independently check it with the OpenTimestamps client after downloading the certificate PDF and proof:
                    <code className="ml-1 text-zinc-300">ots verify {certificate.certificateNumber}.pdf.ots</code>
                  </p>
                </div>
              )}
              <p className="mt-3 text-sm text-zinc-400">
                For an additional integrity check, calculate the SHA-256 hash of the downloaded PDF and compare it with the hash above.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              {certificate.status === 'valid' && certificate.downloadUrl && (
                <a href={certificate.downloadUrl} className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 font-semibold text-zinc-950 hover:bg-orange-400">
                  <Download size={16} aria-hidden="true" /> Download certificate
                </a>
              )}
              {certificate.nostrEventId && (
                <a
                  href={`https://njump.me/${encodeURIComponent(certificate.nostrEventId)}`}
                  rel="noreferrer"
                  target="_blank"
                  className="rounded-lg border border-zinc-700 px-4 py-2.5 text-sm text-zinc-200 hover:bg-zinc-800"
                >
                  View Nostr issuance record
                </a>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
