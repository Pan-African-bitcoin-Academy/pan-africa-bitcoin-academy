'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock3, Download, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';

type CertificateState = {
  certificateNumber: string;
  studentName: string;
  programmeName: string;
  cohortName: string | null;
  issuedAt: string;
  certificateHash: string;
  status: 'valid' | 'revoked';
  verificationStatus: 'pending' | 'verified' | 'failed';
  blockchainTimestamp: string | null;
  downloadUrl: string;
  proofUrl: string | null;
  verificationUrl: string;
};

type CertificateResponse = {
  profileName: string | null;
  nameConfirmationRequired: boolean;
  eligibility: {
    eligible: boolean;
    progress: {
      completedChapters: number;
      totalChapters: number;
      completedAssignments: number;
      totalAssignments: number;
      examPassed: boolean;
      attendancePercent: number;
      satsEarned: number;
      cohortName: string | null;
    };
    missingRequirements: string[];
  };
  certificate: CertificateState | null;
};

export function CertificatesPanel({ canTakeExam = false }: { canTakeExam?: boolean }) {
  const [data, setData] = useState<CertificateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [certificateName, setCertificateName] = useState<string | null>(null);
  const [confirmingName, setConfirmingName] = useState(false);
  const [issuanceError, setIssuanceError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch('/api/certificates/me', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load certificate status.');
      setData(result);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load certificate status.');
    } finally {
      setLoading(false);
    }
  }, []);

  const confirmCertificateName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = (certificateName ?? data?.profileName ?? '').trim();
    if (!name) {
      setIssuanceError('Enter the name you want printed on your certificate.');
      return;
    }

    setConfirmingName(true);
    setIssuanceError(null);
    try {
      const response = await fetch('/api/certificates/me', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentName: name }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not create your certificate.');
      setData(result);
    } catch (requestError) {
      setIssuanceError(requestError instanceof Error ? requestError.message : 'Could not create your certificate.');
    } finally {
      setConfirmingName(false);
    }
  };

  useEffect(() => {
    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 5 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [refresh]);

  const certificate = data?.certificate;
  const progress = data?.eligibility.progress;

  return (
    <section className="rounded-xl border border-cyan-500/25 bg-zinc-950/80 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-xl font-semibold text-zinc-50">Certificates</h3>
          <p className="mt-1 text-sm text-zinc-400">
            Once you complete the programme requirements, confirm the name to print before your certificate is created.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 self-start rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw size={15} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {loading && !data ? (
        <p className="mt-5 text-sm text-zinc-400">Checking your completion and certificate status…</p>
      ) : error ? (
        <p className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200" role="alert">
          {error}
        </p>
      ) : certificate ? (
        <div className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-emerald-200">Certificate of Completion issued</p>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div><dt className="text-zinc-400">Certificate number</dt><dd className="font-mono text-zinc-100">{certificate.certificateNumber}</dd></div>
                <div><dt className="text-zinc-400">Issued</dt><dd className="text-zinc-100">{new Date(certificate.issuedAt).toLocaleDateString()}</dd></div>
                <div><dt className="text-zinc-400">Programme</dt><dd className="text-zinc-100">{certificate.programmeName}</dd></div>
                {certificate.cohortName && <div><dt className="text-zinc-400">Cohort</dt><dd className="text-zinc-100">{certificate.cohortName}</dd></div>}
              </dl>
              <p className="mt-4 flex items-center gap-2 text-sm">
                {certificate.verificationStatus === 'verified'
                  ? <><CheckCircle2 size={16} className="text-emerald-300" /> Bitcoin timestamp verified{certificate.blockchainTimestamp ? `: ${new Date(certificate.blockchainTimestamp).toLocaleString()}` : ''}</>
                  : certificate.verificationStatus === 'failed'
                    ? <><XCircle size={16} className="text-amber-300" /> Timestamp submission failed temporarily; retry is scheduled.</>
                    : <><Clock3 size={16} className="text-amber-300" /> Bitcoin timestamp pending. The certificate is issued and valid.</>}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a
                  href={certificate.downloadUrl}
                  className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-orange-400"
                >
                  <Download size={15} aria-hidden="true" /> Download certificate
                </a>
                <a
                  href={certificate.verificationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-100 hover:bg-zinc-800"
                >
                  Verify certificate
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.8fr)]">
          <div className="rounded-lg border border-zinc-800 bg-black/30 p-4">
            <p className="font-medium text-zinc-200">
              {data?.eligibility.eligible ? 'You are eligible for a certificate.' : 'Certificate eligibility'}
            </p>
            {progress && (
              <p className="mt-2 text-sm text-zinc-400">
                Chapters: {progress.completedChapters}/{progress.totalChapters} · Assignments: {progress.completedAssignments}/{progress.totalAssignments} · Attendance: {progress.attendancePercent}% · Sats: {progress.satsEarned}/500 · Final exam: {progress.examPassed ? 'Passed' : 'Not passed'} · Cohort: {progress.cohortName || 'Not enrolled'}
              </p>
            )}
          </div>
          <div className="rounded-lg border border-zinc-800 bg-black/30 p-4">
            <h4 className="flex items-center gap-2 font-medium text-zinc-200">
              {data?.eligibility.eligible
                ? <CheckCircle2 size={16} className="text-emerald-300" />
                : <ShieldAlert size={16} className="text-orange-300" />}
              {data?.eligibility.eligible ? 'Eligible' : 'Remaining requirements'}
            </h4>
            {data?.eligibility.missingRequirements.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-400">
                {data.eligibility.missingRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}
              </ul>
            ) : data?.nameConfirmationRequired ? (
              <form className="mt-3 space-y-3" onSubmit={confirmCertificateName}>
                <div>
                  <p className="text-sm text-zinc-400">
                    Profile name: <span className="font-medium text-zinc-200">{data.profileName || 'No name saved'}</span>
                  </p>
                  <label htmlFor="certificate-name" className="mt-3 block text-sm font-medium text-zinc-200">
                    Name to print on your certificate
                  </label>
                  <input
                    id="certificate-name"
                    type="text"
                    required
                    maxLength={100}
                    value={certificateName ?? data.profileName ?? ''}
                    onChange={(event) => {
                      setCertificateName(event.target.value);
                      setIssuanceError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-orange-400"
                  />
                  <p className="mt-1 text-xs text-zinc-500">This name is saved on the certificate only; your profile will not change.</p>
                </div>
                {issuanceError && <p className="text-sm text-red-300" role="alert">{issuanceError}</p>}
                <button
                  type="submit"
                  disabled={confirmingName || !(certificateName ?? data.profileName ?? '').trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {confirmingName ? 'Creating certificate…' : 'Confirm name and create certificate'}
                </button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-zinc-400">Progress is checked securely against the academy records.</p>
            )}
            {progress && !progress.examPassed && canTakeExam && (
              <a
                href="/exam"
                className="mt-4 inline-flex rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-orange-400"
              >
                Take final exam
              </a>
            )}
          </div>
        </div>
      )}
      {!data && !error && !loading && (
        <p className="mt-4 text-sm text-zinc-400">Certificate status is currently unavailable.</p>
      )}
    </section>
  );
}
