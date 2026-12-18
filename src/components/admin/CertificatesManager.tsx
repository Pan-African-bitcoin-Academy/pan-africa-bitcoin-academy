'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Award, CheckCircle2, Clock3, ExternalLink, FileText, RefreshCw, Search, ShieldAlert, XCircle } from 'lucide-react';

type AdminCertificate = {
  id: string;
  certificateNumber: string;
  studentName: string;
  studentEmail: string | null;
  programmeName: string;
  cohortName: string | null;
  issuedAt: string;
  certificateHash: string;
  hashAlgorithm: string;
  verificationStatus: 'pending' | 'verified' | 'failed';
  blockchainTimestamp: string | null;
  status: 'valid' | 'revoked';
  revokedAt: string | null;
  revocationReason: string | null;
  timestampAttempts: number;
  timestampLastError: string | null;
  downloadUrl: string | null;
  proofUrl: string | null;
  verificationUrl: string;
};

const PAGE_SIZE = 25;

export function CertificatesManager() {
  const [certificates, setCertificates] = useState<AdminCertificate[]>([]);
  const [selectedCertificate, setSelectedCertificate] = useState<AdminCertificate | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'valid' | 'revoked'>('all');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showRevokeForm, setShowRevokeForm] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const loadCertificates = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      search,
      status: statusFilter,
      limit: String(PAGE_SIZE),
      offset: String(page * PAGE_SIZE),
    });

    try {
      const response = await fetch(`/api/admin/certificates?${params}`, {
        credentials: 'include',
        signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load certificates.');
      setCertificates(result.certificates);
      setTotal(result.total);
    } catch (requestError) {
      if (requestError instanceof Error && requestError.name === 'AbortError') return;
      setError(requestError instanceof Error ? requestError.message : 'Could not load certificates.');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => void loadCertificates(controller.signal), 250);
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [loadCertificates, refreshKey]);

  const handleRevoke = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCertificate) return;
    setRevoking(true);
    setRevokeError(null);

    try {
      const response = await fetch(`/api/admin/certificates/${selectedCertificate.id}/revoke`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: revokeReason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not revoke certificate.');

      const revokedAt = result.revokedAt || new Date().toISOString();
      const updatedCertificate = {
        ...selectedCertificate,
        status: 'revoked' as const,
        revokedAt,
        revocationReason: revokeReason.trim(),
        downloadUrl: null,
      };
      setSelectedCertificate(updatedCertificate);
      setCertificates((current) => current.map((certificate) =>
        certificate.id === updatedCertificate.id ? updatedCertificate : certificate
      ));
      setShowRevokeForm(false);
      setRevokeReason('');
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setRevokeError(requestError instanceof Error ? requestError.message : 'Could not revoke certificate.');
    } finally {
      setRevoking(false);
    }
  };

  const closeDetails = () => {
    setSelectedCertificate(null);
    setShowRevokeForm(false);
    setRevokeReason('');
    setRevokeError(null);
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-semibold text-zinc-50">
            <Award className="text-orange-300" aria-hidden="true" />
            Certificates
          </h2>
          <p className="mt-1 text-sm text-zinc-400">Search issued certificates, inspect their verification status, and revoke them when necessary.</p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshKey((current) => current + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 self-start rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search certificates by name or number</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder="Search by student name or certificate number"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2.5 pl-9 pr-3 text-sm text-zinc-100 outline-none focus:border-cyan-500"
          />
        </label>
        <label className="text-sm text-zinc-400">
          <span className="sr-only">Filter by certificate status</span>
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as 'all' | 'valid' | 'revoked');
              setPage(0);
            }}
            className="h-full min-h-10 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-zinc-100 outline-none focus:border-cyan-500"
          >
            <option value="all">All statuses</option>
            <option value="valid">Valid</option>
            <option value="revoked">Revoked</option>
          </select>
        </label>
      </div>

      {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200" role="alert">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/40">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3 text-sm text-zinc-400">
          <span>{loading ? 'Loading certificates…' : `${total} certificate${total === 1 ? '' : 's'}`}</span>
          <span>Page {page + 1}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-zinc-950/60 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th scope="col" className="px-4 py-3">Student</th>
                <th scope="col" className="px-4 py-3">Certificate number</th>
                <th scope="col" className="px-4 py-3">Issued</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Timestamp</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {certificates.map((certificate) => (
                <tr key={certificate.id} className="text-zinc-300">
                  <td className="px-4 py-3">
                    <p className="font-medium text-zinc-100">{certificate.studentName}</p>
                    {certificate.studentEmail && <p className="mt-0.5 text-xs text-zinc-500">{certificate.studentEmail}</p>}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{certificate.certificateNumber}</td>
                  <td className="px-4 py-3">{new Date(certificate.issuedAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${certificate.status === 'valid' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                      {certificate.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {certificate.verificationStatus === 'verified'
                      ? <span className="inline-flex items-center gap-1 text-emerald-300"><CheckCircle2 size={14} /> Verified</span>
                      : certificate.verificationStatus === 'failed'
                        ? <span className="inline-flex items-center gap-1 text-amber-300"><XCircle size={14} /> Failed</span>
                        : <span className="inline-flex items-center gap-1 text-zinc-400"><Clock3 size={14} /> Pending</span>}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSelectedCertificate(certificate)}
                      className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-cyan-500/60 hover:bg-zinc-800"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && certificates.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-zinc-500">
                    No certificates match this search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-3">
          <button
            type="button"
            disabled={page === 0 || loading}
            onClick={() => setPage((current) => Math.max(current - 1, 0))}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={loading || (page + 1) * PAGE_SIZE >= total}
            onClick={() => setPage((current) => current + 1)}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {selectedCertificate && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeDetails();
        }}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="certificate-details-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-950 p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="certificate-details-title" className="text-xl font-semibold text-zinc-50">Certificate details</h3>
                <p className="mt-1 break-all font-mono text-sm text-zinc-400">{selectedCertificate.certificateNumber}</p>
              </div>
              <button type="button" onClick={closeDetails} className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" aria-label="Close certificate details">
                ×
              </button>
            </div>

            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><dt className="text-xs uppercase text-zinc-500">Student</dt><dd className="mt-1 text-sm text-zinc-100">{selectedCertificate.studentName}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Email</dt><dd className="mt-1 break-all text-sm text-zinc-100">{selectedCertificate.studentEmail || '—'}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Programme</dt><dd className="mt-1 text-sm text-zinc-100">{selectedCertificate.programmeName}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Cohort</dt><dd className="mt-1 text-sm text-zinc-100">{selectedCertificate.cohortName || '—'}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Issued</dt><dd className="mt-1 text-sm text-zinc-100">{new Date(selectedCertificate.issuedAt).toLocaleString()}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Status</dt><dd className="mt-1 text-sm capitalize text-zinc-100">{selectedCertificate.status}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Timestamp status</dt><dd className="mt-1 text-sm capitalize text-zinc-100">{selectedCertificate.verificationStatus}</dd></div>
              <div><dt className="text-xs uppercase text-zinc-500">Timestamp attempts</dt><dd className="mt-1 text-sm text-zinc-100">{selectedCertificate.timestampAttempts}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs uppercase text-zinc-500">SHA-256</dt><dd className="mt-1 break-all font-mono text-xs text-zinc-300">{selectedCertificate.certificateHash}</dd></div>
              {selectedCertificate.blockchainTimestamp && <div><dt className="text-xs uppercase text-zinc-500">Bitcoin timestamp</dt><dd className="mt-1 text-sm text-zinc-100">{new Date(selectedCertificate.blockchainTimestamp).toLocaleString()}</dd></div>}
              {selectedCertificate.revokedAt && <div><dt className="text-xs uppercase text-zinc-500">Revoked</dt><dd className="mt-1 text-sm text-zinc-100">{new Date(selectedCertificate.revokedAt).toLocaleString()}</dd></div>}
              {selectedCertificate.revocationReason && <div className="sm:col-span-2"><dt className="text-xs uppercase text-zinc-500">Revocation reason</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-zinc-100">{selectedCertificate.revocationReason}</dd></div>}
              {selectedCertificate.timestampLastError && <div className="sm:col-span-2"><dt className="text-xs uppercase text-zinc-500">Last timestamp error</dt><dd className="mt-1 break-words text-sm text-amber-200">{selectedCertificate.timestampLastError}</dd></div>}
            </dl>

            <div className="mt-5 flex flex-wrap gap-2">
              {selectedCertificate.downloadUrl && (
                <a href={selectedCertificate.downloadUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-orange-400">
                  <FileText size={15} aria-hidden="true" /> Download PDF
                </a>
              )}
              <a href={selectedCertificate.verificationUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">
                <ExternalLink size={15} aria-hidden="true" /> Public verification
              </a>
              {selectedCertificate.proofUrl && (
                <a href={selectedCertificate.proofUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800">
                  Download timestamp proof
                </a>
              )}
            </div>

            {selectedCertificate.status === 'valid' && !showRevokeForm && (
              <div className="mt-6 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setShowRevokeForm(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-500/10"
                >
                  <ShieldAlert size={16} aria-hidden="true" /> Revoke certificate
                </button>
              </div>
            )}

            {selectedCertificate.status === 'valid' && showRevokeForm && (
              <form className="mt-6 space-y-3 border-t border-red-500/20 pt-4" onSubmit={handleRevoke}>
                <div>
                  <label htmlFor="certificate-revocation-reason" className="block text-sm font-medium text-red-200">Reason for revocation</label>
                  <textarea
                    id="certificate-revocation-reason"
                    value={revokeReason}
                    onChange={(event) => {
                      setRevokeReason(event.target.value);
                      setRevokeError(null);
                    }}
                    minLength={1}
                    maxLength={1000}
                    required
                    rows={3}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-red-400"
                  />
                </div>
                <p className="text-xs text-zinc-500">This will immediately mark the certificate as revoked on its public verification page.</p>
                {revokeError && <p className="text-sm text-red-300" role="alert">{revokeError}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={revoking || !revokeReason.trim()} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50">
                    {revoking ? 'Revoking…' : 'Confirm revocation'}
                  </button>
                  <button type="button" onClick={() => setShowRevokeForm(false)} disabled={revoking} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-50">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
