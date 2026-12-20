import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, FileText, ShieldCheck } from 'lucide-react';
import { ApiClientError, apiFetch, type PublicVerifyResponseDto } from '../api/client';
import { AnalyticsConclusionPanel } from '../components/AnalyticsConclusionPanel';
import { DiffTable } from '../components/DiffTable';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { StatusIndicator } from '../components/StatusIndicator';
import { FlatStatusChip } from '../components/StatusChip';
import { formatPaiseToInr } from '../../../shared/diff';

export function PublicVerifyPage() {
  const { shareToken = '' } = useParams<{ shareToken: string }>();

  const verifyQuery = useQuery({
    queryKey: ['public', 'verify', shareToken],
    queryFn: async () => {
      const res = await apiFetch<PublicVerifyResponseDto>(
        `/api/public/verify/${encodeURIComponent(shareToken)}`,
      );
      return res.data;
    },
    enabled: shareToken.length > 0,
    retry: false,
  });

  const errorStatus =
    verifyQuery.error instanceof ApiClientError ? verifyQuery.error.status : undefined;
  const errorMessage =
    verifyQuery.error instanceof Error
      ? verifyQuery.error.message
      : 'Verification link could not be loaded.';
  const report = verifyQuery.data;

  const pdfDownloadUrl = `/api/public/verify/${encodeURIComponent(shareToken)}/pdf`;
  const receiptDownloadUrl = `/api/public/verify/${encodeURIComponent(shareToken)}/receipt`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 py-10 sm:py-14">
        <div className="mx-auto max-w-[1040px] px-4 sm:px-6 lg:px-8">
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
                  download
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

          {verifyQuery.isLoading ? (
            <div className="mt-6 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-4">
              <div className="h-6 w-56 rounded bg-[#D8DEE8]/70 animate-pulse" />
              <div className="h-8 w-80 rounded bg-[#F5F7FA] animate-pulse" />
              <div className="h-44 w-full rounded bg-[#F5F7FA] animate-pulse" />
            </div>
          ) : verifyQuery.isError || !report ? (
            <div className="mt-6 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 sm:p-8">
              <StatusIndicator
                variant="broken"
                label={errorStatus === 410 ? 'Verification link expired' : 'Share token not found'}
              />
              <h1 className="mt-3 text-xl font-semibold text-[#1A2233]">
                {errorStatus === 410
                  ? 'This verification link has expired'
                  : `No report matches “${shareToken}”`}
              </h1>
              <p className="mt-2 text-sm text-[#5B6677]">{errorMessage}</p>
              <div className="mt-6">
                <Link
                  to="/"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
                >
                  Back to home
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-6 space-y-6">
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
                    </div>

                    <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
                      {report.flatTitle}
                    </h1>
                    <p className="mt-1 text-sm text-[#5B6677]">
                      Deposit {formatPaiseToInr(report.depositAmountPaise)} · Report generated{' '}
                      {new Date(report.generatedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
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
                    Privacy notice: Tenant and landlord names, emails, and contact details are
                    withheld from public verification links.
                  </span>
                  <span className="font-mono">
                    Sig: {report.receiptSignature.slice(0, 16)}… · PDF:{' '}
                    {report.pdfSha256.slice(0, 10)}…
                  </span>
                </div>
              </section>

              <AnalyticsConclusionPanel
                analytics={report.analytics}
                depositAmountPaise={report.depositAmountPaise}
                titlePrefix="Verified public conclusion"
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

              <DiffTable rows={report.diff} />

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
