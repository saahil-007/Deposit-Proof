import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  ApiClientError,
  apiFetch,
  type SampleReportDetailDto,
  type SampleReportsListDto,
} from '../api/client';
import { AnalyticsConclusionPanel } from '../components/AnalyticsConclusionPanel';
import { DiffTable } from '../components/DiffTable';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { StatusIndicator } from '../components/StatusIndicator';
import { FlatStatusChip } from '../components/StatusChip';
import { formatPaiseToInr } from '../../../shared/diff';

const DEFAULT_SAMPLE_TOKEN = 'demo-12b';

export function SampleReportsPage() {
  const { token: paramToken } = useParams<{ token?: string }>();
  const [searchParams] = useSearchParams();
  const activeToken =
    (paramToken || searchParams.get('report') || DEFAULT_SAMPLE_TOKEN).trim() ||
    DEFAULT_SAMPLE_TOKEN;

  const [trailOpen, setTrailOpen] = useState(false);

  const listQuery = useQuery({
    queryKey: ['public', 'sample-reports'],
    queryFn: async () => {
      const res = await apiFetch<SampleReportsListDto>('/api/public/sample-reports');
      return res.data.scenarios;
    },
    staleTime: Infinity,
  });

  const detailQuery = useQuery({
    queryKey: ['public', 'sample-reports', activeToken],
    queryFn: async () => {
      const res = await apiFetch<SampleReportDetailDto>(
        `/api/public/sample-reports/${encodeURIComponent(activeToken)}`,
      );
      return res.data;
    },
    enabled: activeToken.length > 0,
    retry: false,
  });

  const scenarios = detailQuery.data?.scenarios ?? listQuery.data ?? [];
  const report = detailQuery.data;
  const errorMessage =
    detailQuery.error instanceof ApiClientError
      ? detailQuery.error.message
      : 'Sample report could not be loaded.';

  const pdfDownloadUrl = `/api/public/sample-reports/${encodeURIComponent(activeToken)}/pdf`;
  const receiptDownloadUrl = `/api/public/sample-reports/${encodeURIComponent(activeToken)}/receipt`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 py-10 sm:py-12">
        <div className="mx-auto max-w-[1120px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F4E79] no-underline hover:underline underline-offset-4"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to home</span>
            </Link>

            {report && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={pdfDownloadUrl}
                  download={report.pdfFilename}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[6px] bg-[#1F4E79] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download PDF report</span>
                </a>
                <a
                  href={receiptDownloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#1F4E79]" aria-hidden="true" />
                  <span>Signed receipt JSON</span>
                </a>
              </div>
            )}
          </div>

          <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-5 sm:p-6">
            <div className="max-w-3xl">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1F4E79]">
                Generated Sample Archive · 5 Scenarios
              </div>
              <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#1A2233] sm:text-3xl">
                Sample &amp; Scenario Condition Reports
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#5B6677]">
                Inspect five complete SHA-256 hash-chained move-in/move-out scenarios generated with
                verified 72-pool room photos, exact scoring analytics, deposit refund/holdback
                breakdowns, downloadable A4 PDFs, and tamper detection alerts.
              </p>
            </div>

            {scenarios.length > 0 && (
              <nav aria-label="Sample scenario reports" className="mt-5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {scenarios.map((sc) => {
                    const active = sc.shareToken === activeToken;
                    return (
                      <Link
                        key={sc.shareToken}
                        to={`/sample-reports?report=${encodeURIComponent(sc.shareToken)}`}
                        aria-current={active ? 'page' : undefined}
                        className={`flex flex-col justify-between rounded-[8px] border p-3.5 text-left no-underline transition-colors ${
                          active
                            ? 'border-[#1F4E79] bg-[#1F4E79] text-[#FFFFFF]'
                            : sc.valid
                              ? 'border-[#D8DEE8] bg-[#F5F7FA] text-[#1A2233] hover:border-[#1F4E79]/60 hover:bg-[#FFFFFF]'
                              : 'border-[#B3261E]/35 bg-[#FDF2F2]/70 text-[#1A2233] hover:border-[#B3261E]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold leading-snug">
                              {sc.shortLabel}
                            </span>
                            {!sc.valid && (
                              <ShieldAlert
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  active ? 'text-[#FFDAD6]' : 'text-[#B3261E]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <div
                            className={`mt-1 text-[11px] font-medium truncate ${
                              active ? 'text-[#E3ECF5]' : 'text-[#5B6677]'
                            }`}
                          >
                            {sc.flatTitle}
                          </div>
                        </div>

                        <div
                          className={`mt-3 pt-2 border-t flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] tabular-nums ${
                            active
                              ? 'border-[#FFFFFF]/20 text-[#E3ECF5]'
                              : 'border-[#D8DEE8] text-[#5B6677]'
                          }`}
                        >
                          <span className="whitespace-nowrap font-medium">
                            {sc.overallScorePct}% score
                          </span>
                          <span className="font-mono font-medium whitespace-nowrap">
                            {sc.valid
                              ? `${formatPaiseToInr(sc.estimatedHoldbackPaise)} held`
                              : `Broken #${sc.firstBrokenSeq ?? '?'}`}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </nav>
            )}
          </section>

          {detailQuery.isLoading ? (
            <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-4">
              <div className="h-6 w-56 rounded bg-[#D8DEE8]/70 animate-pulse" />
              <div className="h-8 w-80 rounded bg-[#F5F7FA] animate-pulse" />
              <div className="h-44 w-full rounded bg-[#F5F7FA] animate-pulse" />
            </div>
          ) : detailQuery.isError || !report ? (
            <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 sm:p-8">
              <StatusIndicator variant="broken" label="Sample report not found" />
              <h2 className="mt-3 text-xl font-semibold text-[#1A2233]">
                No sample scenario matches “{activeToken}”
              </h2>
              <p className="mt-2 text-sm text-[#5B6677]">{errorMessage}</p>
              <div className="mt-5">
                <Link
                  to="/sample-reports"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
                >
                  Open Flagship Sample (demo-12b)
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusIndicator
                        variant={report.verification.valid ? 'valid' : 'broken'}
                        label={
                          report.verification.valid
                            ? `Integrity valid · ${report.verification.checkedEntries} entries & ${report.verification.checkedPhotos} photos verified`
                            : `Integrity failed at #${report.verification.firstBrokenSeq ?? '?'}`
                        }
                      />
                      <FlatStatusChip status={report.status} />
                      <span className="rounded-[4px] border border-[#1F4E79]/25 bg-[#EEF4FA] px-2.5 py-0.5 text-xs font-medium text-[#1F4E79]">
                        {report.scenarioBadge}
                      </span>
                    </div>

                    <h2 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
                      {report.flatTitle}
                    </h2>
                    <p className="mt-1 text-sm text-[#5B6677]">
                      {report.locality} · {report.tenancyPeriod} · Deposit{' '}
                      {formatPaiseToInr(report.depositAmountPaise)} · Generated{' '}
                      {new Date(report.generatedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#1F4E79]">
                      {report.scenarioDescription}
                    </p>
                  </div>

                  <div className="rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] px-4 py-3 text-xs shrink-0 space-y-1.5">
                    <div>
                      <span className="text-[#5B6677]">Chain head: </span>
                      <span className="font-mono font-medium text-[#1A2233] tabular-nums">
                        #{report.verification.headSeq} · {report.verification.headHash.slice(0, 12)}
                        …
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck
                        className={`h-3.5 w-3.5 ${
                          report.receiptValid ? 'text-[#1B7F4C]' : 'text-[#B3261E]'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={
                          report.receiptValid
                            ? 'font-medium text-[#1B7F4C]'
                            : 'font-medium text-[#B3261E]'
                        }
                      >
                        {report.receiptValid
                          ? 'Cryptographic receipt verified'
                          : 'Receipt signature mismatch'}
                      </span>
                    </div>
                  </div>
                </div>

                {!report.verification.valid && report.verification.reason && (
                  <div
                    role="alert"
                    className="mt-4 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-4 py-3 text-sm text-[#B3261E]"
                  >
                    Tamper warning: {report.verification.reason}
                  </div>
                )}

                <div className="mt-4 border-t border-[#D8DEE8] pt-3 text-xs text-[#5B6677] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    PDF artifact: <span className="font-mono text-[#1A2233]">{report.pdfFilename}</span>
                  </span>
                  <span className="font-mono">
                    Sig: {report.receiptSignature.slice(0, 16)}…
                  </span>
                </div>
              </section>

              <AnalyticsConclusionPanel
                analytics={report.analytics}
                depositAmountPaise={report.depositAmountPaise}
                titlePrefix="Scenario analytics conclusion"
              />

              <section aria-label="Condition diff summary" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: 'Total items', value: report.summary.total, tone: 'text-[#1A2233]' },
                  { label: 'Degraded', value: report.summary.degraded, tone: 'text-[#B3261E]' },
                  { label: 'Unchanged', value: report.summary.unchanged, tone: 'text-[#1A2233]' },
                  { label: 'Improved', value: report.summary.improved, tone: 'text-[#1B7F4C]' },
                  { label: 'Disputed', value: report.summary.disputedCount, tone: 'text-[#B26A00]' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-3"
                  >
                    <div className="text-xs text-[#5B6677]">{stat.label}</div>
                    <div className={`mt-0.5 text-lg font-semibold tabular-nums ${stat.tone}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </section>

              <DiffTable rows={report.diff} photosByItemId={report.photosByItemId} />

              <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-5">
                <button
                  type="button"
                  onClick={() => setTrailOpen((prev) => !prev)}
                  aria-expanded={trailOpen}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#1A2233]">
                      Cryptographic Hash-Chained Ledger Audit Trail ({report.ledgerTrail.length} entries)
                    </div>
                    <div className="mt-0.5 text-xs text-[#5B6677]">
                      Inspect every sequential SHA-256 link from genesis #1 to head #
                      {report.verification.headSeq}.
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1F4E79]">
                    <span>{trailOpen ? 'Hide trail' : 'Show trail'}</span>
                    {trailOpen ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {trailOpen && (
                  <div className="mt-4 overflow-x-auto rounded-[6px] border border-[#D8DEE8]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#D8DEE8] bg-[#F5F7FA] text-[#5B6677]">
                          <th className="px-3 py-2.5">Seq</th>
                          <th className="px-3 py-2.5">Type &amp; Phase</th>
                          <th className="px-3 py-2.5">Actor</th>
                          <th className="px-3 py-2.5">Action Summary</th>
                          <th className="px-3 py-2.5">PrevHash → Hash</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8DEE8]">
                        {report.ledgerTrail.map((entry) => {
                          const isBroken =
                            !report.verification.valid &&
                            report.verification.firstBrokenSeq === entry.seq;
                          return (
                            <tr
                              key={entry.seq}
                              className={isBroken ? 'bg-[#FDF2F2]' : 'bg-[#FFFFFF]'}
                            >
                              <td className="px-3 py-2 font-mono font-semibold tabular-nums text-[#1F4E79]">
                                #{entry.seq}
                                {isBroken && (
                                  <span className="ml-1.5 text-[10px] font-bold text-[#B3261E]">
                                    BROKEN
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className="font-medium text-[#1A2233]">{entry.type}</span>
                                {entry.phase && (
                                  <span className="ml-1.5 text-[11px] text-[#5B6677]">
                                    ({entry.phase})
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 capitalize text-[#5B6677]">
                                {entry.actorRole}
                              </td>
                              <td className="px-3 py-2 text-[#1A2233]">{entry.summary}</td>
                              <td className="px-3 py-2 font-mono text-[11px] text-[#5B6677] whitespace-nowrap tabular-nums">
                                {entry.prevHash.slice(0, 8)}… → {entry.hash.slice(0, 10)}…
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <p className="rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-3 text-xs text-[#5B6677]">
                Disclaimer: MoveInSaathi is an evidence aid for documenting rental flat condition.
                It is not a legal instrument, escrow service, or substitute for legal advice.
              </p>
            </div>
          )}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
