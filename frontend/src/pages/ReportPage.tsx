import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  ApiClientError,
  apiFetch,
  type FlatDiffResponseDto,
  type FlatDto,
  type GeneratedReportDto,
  type SignedReceiptDto,
  type VerificationDto,
} from '../api/client';
import { AnalyticsConclusionPanel } from '../components/AnalyticsConclusionPanel';
import { DiffTable } from '../components/DiffTable';
import { IntegrityBanner } from '../components/IntegrityBanner';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { FlatStatusChip } from '../components/StatusChip';
import { formatPaiseToInr } from '../../../shared/diff';

export function ReportPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();

  const [generatedReport, setGeneratedReport] = useState<GeneratedReportDto | null>(null);
  const [generating, setGenerating] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionError, setActionError] = useState('');

  const flatQuery = useQuery({
    queryKey: ['flats', 'detail', id],
    queryFn: async () => {
      const res = await apiFetch<{ flat: FlatDto }>(`/api/flats/${encodeURIComponent(id)}`);
      return res.data.flat;
    },
    enabled: id.length > 0,
  });

  const verifyQuery = useQuery({
    queryKey: ['flats', 'verify', id],
    queryFn: async () => {
      const res = await apiFetch<{ verification: VerificationDto }>(
        `/api/flats/${encodeURIComponent(id)}/verify`,
      );
      return res.data.verification;
    },
    enabled: id.length > 0,
  });

  const diffQuery = useQuery({
    queryKey: ['flats', 'diff', id],
    queryFn: async () => {
      const res = await apiFetch<FlatDiffResponseDto>(`/api/flats/${encodeURIComponent(id)}/diff`);
      return res.data;
    },
    enabled: id.length > 0,
  });

  const flat = flatQuery.data;
  const verification = verifyQuery.data;
  const diff = diffQuery.data;
  const latestReport = generatedReport ?? diff?.latestReport ?? null;
  const isLockedForReport = flat?.status === 'MOVE_OUT_LOCKED' || flat?.status === 'CLOSED';
  const canGenerateReport = Boolean(isLockedForReport && verification?.valid);

  const sharePath = generatedReport ? `/verify/${generatedReport.shareToken}` : null;
  const fullShareUrl = sharePath ? `${window.location.origin}${sharePath}` : '';

  const handleGenerateReport = async () => {
    setActionError('');
    setCopiedLink(false);
    setGenerating(true);
    try {
      const res = await apiFetch<{ report: GeneratedReportDto }>(
        `/api/flats/${encodeURIComponent(id)}/report`,
        { method: 'POST' },
      );
      setGeneratedReport(res.data.report);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'diff', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'verify', id] }),
      ]);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Could not generate PDF report.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    setActionError('');
    setDownloadingPdf(true);
    try {
      const res = await fetch(`/api/flats/${encodeURIComponent(id)}/report/pdf`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const text = await res.text();
        let msg = 'Could not download report PDF.';
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          if (parsed.error?.message) msg = parsed.error.message;
        } catch {
          // fallback message
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `moveinsaathi-${id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not download report PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadReceipt = async () => {
    setActionError('');
    setDownloadingReceipt(true);
    try {
      const res = await apiFetch<{ receipt: SignedReceiptDto }>(
        `/api/flats/${encodeURIComponent(id)}/receipt`,
      );
      const blob = new Blob([JSON.stringify(res.data.receipt, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `moveinsaathi-receipt-${id.slice(0, 8)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Could not download signed receipt.',
      );
    } finally {
      setDownloadingReceipt(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!fullShareUrl) return;
    try {
      await navigator.clipboard.writeText(fullShareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-[1040px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/flats/${id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F4E79] no-underline hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to flat overview</span>
          </Link>

          <Link
            to={`/flats/${id}/ledger`}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
          >
            <ShieldCheck className="h-4 w-4 text-[#1F4E79]" aria-hidden="true" />
            <span>Ledger &amp; verify</span>
          </Link>
        </div>

        {flatQuery.isLoading || diffQuery.isLoading ? (
          <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-4">
            <div className="h-7 w-72 rounded bg-[#D8DEE8]/70 animate-pulse" />
            <div className="h-16 w-full rounded bg-[#F5F7FA] animate-pulse" />
            <div className="h-40 w-full rounded bg-[#F5F7FA] animate-pulse" />
          </div>
        ) : flatQuery.isError || !flat || diffQuery.isError || !diff ? (
          <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-8 text-center">
            <h1 className="text-xl font-semibold text-[#1A2233]">Report unavailable</h1>
            <p className="mt-2 text-sm text-[#5B6677]">
              This flat ledger could not be loaded or your account is not a member of it.
            </p>
          </div>
        ) : (
          <>
            <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
                    Condition Diff &amp; PDF Report
                  </h1>
                  <p className="mt-1 text-sm text-[#5B6677]">
                    {flat.title} · {flat.address} · Security deposit{' '}
                    {formatPaiseToInr(flat.depositAmountPaise)}
                  </p>
                </div>
                <FlatStatusChip status={flat.status} />
              </div>

              <div className="mt-5">
                <IntegrityBanner
                  verification={verification}
                  loading={verifyQuery.isFetching}
                  onVerify={() => verifyQuery.refetch()}
                />
              </div>

              {verification && !verification.valid && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-[6px] border border-[#B3261E]/35 bg-[#FDF2F2] px-4 py-3 text-sm text-[#B3261E]"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    PDF report generation is disabled because ledger integrity verification failed at
                    sequence #{verification.firstBrokenSeq ?? '?'}.
                  </span>
                </div>
              )}

              {!isLockedForReport && (
                <div className="mt-4 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] px-4 py-3 text-sm text-[#5B6677]">
                  Both tenant and landlord must lock the move-out inspection before generating an
                  official PDF report or public verification link.
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="mt-4 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-4 py-3 text-sm text-[#B3261E]"
                >
                  {actionError}
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGenerateReport}
                  disabled={!canGenerateReport || generating}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#173B5C] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {generating
                      ? 'Generating PDF & link…'
                      : latestReport
                        ? 'Regenerate PDF & share link'
                        : 'Generate PDF & share link'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={!latestReport || downloadingPdf}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#1A2233] transition-colors hover:bg-[#F5F7FA] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{downloadingPdf ? 'Downloading PDF…' : 'Download PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadReceipt}
                  disabled={downloadingReceipt}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#1A2233] transition-colors hover:bg-[#F5F7FA] disabled:opacity-50"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {downloadingReceipt ? 'Preparing receipt…' : 'Download signed receipt JSON'}
                  </span>
                </button>
              </div>

              {generatedReport && sharePath && (
                <div className="mt-5 rounded-[6px] border border-[#1B7F4C]/30 bg-[#EEF8F3]/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[#1A2233]">
                      Report &amp; public verification link ready
                    </div>
                    <span className="font-mono text-xs text-[#5B6677]">
                      PDF SHA-256: {generatedReport.pdfSha256.slice(0, 12)}…
                    </span>
                  </div>
                  <p className="text-xs text-[#5B6677]">
                    Share this read-only verification link with anyone checking deposit deductions.
                    Personal names and emails remain hidden on the public page.
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      readOnly
                      aria-label="Public verification URL"
                      value={fullShareUrl}
                      className="min-h-[42px] flex-1 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3 py-2 font-mono text-xs text-[#1A2233]"
                    />
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA] whitespace-nowrap shrink-0"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-4 w-4 text-[#1B7F4C]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" aria-hidden="true" />
                          <span>Copy link</span>
                        </>
                      )}
                    </button>
                    <Link
                      to={sharePath}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C] whitespace-nowrap shrink-0"
                    >
                      <span>Open verify page</span>
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}

              {!generatedReport && latestReport && (
                <div className="mt-4 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] px-4 py-3 text-xs text-[#5B6677] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Latest report generated{' '}
                    {new Date(latestReport.createdAt).toLocaleString('en-IN')} at ledger #
                    {latestReport.headSeq}.
                  </span>
                  <span className="font-mono">PDF SHA-256 {latestReport.pdfSha256.slice(0, 12)}…</span>
                </div>
              )}
            </section>

            {/* Cascading Scores & Handover Conclusion */}
            <AnalyticsConclusionPanel
              analytics={diff.analytics}
              depositAmountPaise={flat.depositAmountPaise}
              titlePrefix="Final diff result"
            />

            {/* Summary Strip */}
            <section aria-label="Condition diff summary" className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              {[
                { label: 'Total items', value: diff.summary.total, tone: 'text-[#1A2233]' },
                { label: 'Degraded', value: diff.summary.degraded, tone: 'text-[#B3261E]' },
                { label: 'Unchanged', value: diff.summary.unchanged, tone: 'text-[#1A2233]' },
                { label: 'Improved', value: diff.summary.improved, tone: 'text-[#1B7F4C]' },
                { label: 'Disputed', value: diff.summary.disputedCount, tone: 'text-[#B26A00]' },
                { label: 'Not assessed', value: diff.summary.notAssessed, tone: 'text-[#5B6677]' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-3.5"
                >
                  <div className="text-xs text-[#5B6677]">{stat.label}</div>
                  <div className={`mt-1 text-xl font-semibold tabular-nums ${stat.tone}`}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </section>

            {/* Side-by-side Condition Diff */}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[#1A2233]">
                Move-in vs. Move-out Condition Diff
              </h2>
              <DiffTable
                rows={diff.rows}
                flatId={flat.id}
                photosByItemId={diff.photosByItemId}
              />
            </section>

            <p className="rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-3 text-xs text-[#5B6677]">
              Evidence-aid notice: MoveInSaathi records tamper-evident condition evidence signed by
              both parties. It is not a legal instrument, escrow facility, or substitute for legal
              advice.
            </p>
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
