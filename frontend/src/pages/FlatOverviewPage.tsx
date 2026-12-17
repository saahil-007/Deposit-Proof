import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Link2, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  ApiClientError,
  apiFetch,
  type FlatDto,
  type InviteCreatedDto,
} from '../api/client';
import { ProgressStepper } from '../components/ProgressStepper';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { FlatStatusChip } from '../components/StatusChip';
import { formatPaiseToInr } from '../../../shared/diff';

export function FlatOverviewPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();

  const [generatedInvite, setGeneratedInvite] = useState<InviteCreatedDto | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [copied, setCopied] = useState(false);

  const flatQuery = useQuery({
    queryKey: ['flats', 'detail', id],
    queryFn: async () => {
      const res = await apiFetch<{ flat: FlatDto }>(`/api/flats/${encodeURIComponent(id)}`);
      return res.data.flat;
    },
    enabled: id.length > 0,
  });

  const handleGenerateInvite = async () => {
    setInviteError('');
    setCopied(false);
    setInviteLoading(true);
    try {
      const res = await apiFetch<{ invite: InviteCreatedDto }>(
        `/api/flats/${encodeURIComponent(id)}/invite`,
        { method: 'POST' },
      );
      setGeneratedInvite(res.data.invite);
      await queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setInviteError(err.message);
      } else {
        setInviteError('Could not generate invite link.');
      }
    } finally {
      setInviteLoading(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!generatedInvite) return;
    const shareUrl = `${window.location.origin}/join/${generatedInvite.token}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const flat = flatQuery.data;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-[1040px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Link
          to="/flats"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F4E79] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to flats</span>
        </Link>

        {flatQuery.isLoading ? (
          <div className="mt-4 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-4">
            <div className="h-7 w-64 rounded bg-[#D8DEE8]/70 animate-pulse" />
            <div className="h-4 w-full rounded bg-[#F5F7FA] animate-pulse" />
            <div className="h-16 w-full rounded bg-[#F5F7FA] animate-pulse" />
          </div>
        ) : flatQuery.isError || !flat ? (
          <div className="mt-4 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-8 text-center">
            <h1 className="text-xl font-semibold text-[#1A2233]">Flat not found</h1>
            <p className="mt-2 text-sm text-[#5B6677]">
              This flat ledger does not exist or your account is not a member of it.
            </p>
            <div className="mt-5">
              <Link
                to="/flats"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
              >
                Return to my flats
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-6">
            {/* Header & Progress Stepper */}
            <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
                    {flat.title}
                  </h1>
                  <p className="mt-1 text-sm text-[#5B6677]">{flat.address}</p>
                </div>
                <FlatStatusChip status={flat.status} />
              </div>

              <div className="mt-6 border-t border-[#D8DEE8] pt-5">
                <ProgressStepper status={flat.status} />
              </div>

              <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[#D8DEE8] pt-5 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-[#5B6677]">Tenancy start</dt>
                  <dd className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                    {new Date(flat.tenancyStartDate).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5B6677]">Security deposit</dt>
                  <dd className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                    {formatPaiseToInr(flat.depositAmountPaise)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5B6677]">Your role</dt>
                  <dd className="mt-0.5 font-medium capitalize text-[#1A2233]">{flat.myRole}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5B6677]">Ledger head</dt>
                  <dd className="mt-0.5 font-mono text-xs font-medium text-[#1A2233] tabular-nums">
                    #{flat.chainHead.seq} · {flat.chainHead.hash.slice(0, 8)}…
                    {flat.chainHead.hash.slice(-6)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Draft Invite Card */}
            {flat.status === 'DRAFT' && (
              <section className="rounded-[8px] border border-[#1F4E79]/30 bg-[#FFFFFF] p-6">
                <h2 className="text-lg font-semibold text-[#1A2233]">
                  Invite your {flat.myRole === 'tenant' ? 'landlord' : 'tenant'}
                </h2>
                <p className="mt-1.5 text-sm text-[#5B6677]">
                  Move-in inspection opens automatically once your counterparty accepts this one-time
                  invite link. Generating a new link invalidates any previous link.
                </p>

                {inviteError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#B3261E]"
                  >
                    {inviteError}
                  </div>
                )}

                {generatedInvite ? (
                  <div className="mt-4 space-y-3 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-4">
                    <div className="text-xs font-medium text-[#5B6677]">
                      One-time invite link (copy and share now — hidden after you leave this page)
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        readOnly
                        aria-label="Generated invite link"
                        value={`${window.location.origin}/join/${generatedInvite.token}`}
                        className="min-h-[42px] flex-1 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3 py-2 font-mono text-xs text-[#1A2233]"
                      />
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C] whitespace-nowrap shrink-0"
                      >
                        {copied ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" aria-hidden="true" />
                            <span>Copy link</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6677]">
                      <span>
                        Expires{' '}
                        {new Date(generatedInvite.expiresAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={handleGenerateInvite}
                        disabled={inviteLoading}
                        className="inline-flex items-center gap-1 font-medium text-[#1F4E79] hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Regenerate invite</span>
                      </button>
                    </div>
                  </div>
                ) : flat.isCreator ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleGenerateInvite}
                      disabled={inviteLoading}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C] disabled:opacity-60"
                    >
                      <Link2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {inviteLoading
                          ? 'Generating…'
                          : flat.invite?.hasActiveInvite
                            ? 'Regenerate invite link'
                            : 'Generate invite link'}
                      </span>
                    </button>
                    {flat.invite?.hasActiveInvite && (
                      <span className="text-xs text-[#5B6677]">
                        An active invite already exists (regenerating replaces it).
                      </span>
                    )}
                  </div>
                ) : null}
              </section>
            )}

            {/* Members + Primary Actions */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6">
                <h2 className="text-base font-semibold text-[#1A2233]">Parties on this ledger</h2>
                <ul className="mt-4 space-y-3">
                  {(['tenant', 'landlord'] as const).map((role) => {
                    const member = flat.members.find((m) => m.role === role);
                    return (
                      <li
                        key={role}
                        className="flex items-center justify-between rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="text-xs font-medium uppercase tracking-wider text-[#5B6677]">
                            {role}
                          </div>
                          <div className="mt-0.5 font-medium text-[#1A2233]">
                            {member ? member.name : 'Pending invite acceptance'}
                          </div>
                        </div>
                        {member ? (
                          <span className="text-xs font-medium text-[#1B7F4C]">Joined</span>
                        ) : (
                          <span className="text-xs font-medium text-[#B26A00]">Waiting</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 flex flex-col justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#1A2233]">Next step & inspection</h2>
                  <p className="mt-1.5 text-sm text-[#5B6677]">
                    {flat.status === 'DRAFT'
                      ? 'Waiting for counterparty to accept the invite before move-in inspection opens.'
                      : flat.status === 'MOVE_IN_OPEN'
                        ? 'Document rooms and attest counterparty entries before locking move-in.'
                        : flat.status === 'MOVE_IN_LOCKED'
                          ? 'Move-in is locked. Start move-out inspection when the tenancy ends.'
                          : flat.status === 'MOVE_OUT_OPEN'
                            ? 'Re-assess move-in items and attest before locking move-out.'
                            : 'Move-out is locked. Generate or verify the final diff report.'}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap gap-3">
                  {flat.status === 'MOVE_IN_LOCKED' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/flats/${encodeURIComponent(flat.id)}/phases/move-out/start`, {
                          method: 'POST',
                        });
                        await queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] });
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C]"
                    >
                      Start move-out inspection
                    </button>
                  )}

                  {flat.status !== 'DRAFT' && (
                    <Link
                      to={
                        flat.status === 'MOVE_OUT_OPEN' ||
                        flat.status === 'MOVE_OUT_LOCKED' ||
                        flat.status === 'CLOSED'
                          ? `/flats/${flat.id}/inspection/move-out`
                          : `/flats/${flat.id}/inspection/move-in`
                      }
                      className={`inline-flex min-h-[44px] items-center justify-center rounded-[6px] px-4 py-2 text-sm font-medium no-underline ${
                        flat.status === 'MOVE_IN_LOCKED'
                          ? 'border border-[#D8DEE8] bg-[#FFFFFF] text-[#1A2233] hover:bg-[#F5F7FA]'
                          : 'bg-[#1F4E79] text-[#FFFFFF] hover:bg-[#173B5C]'
                      }`}
                    >
                      {flat.status === 'MOVE_IN_OPEN'
                        ? 'Open move-in inspection'
                        : flat.status === 'MOVE_OUT_OPEN'
                          ? 'Open move-out inspection'
                          : 'View inspection'}
                    </Link>
                  )}

                  {(flat.status === 'MOVE_OUT_LOCKED' || flat.status === 'CLOSED') && (
                    <Link
                      to={`/flats/${flat.id}/report`}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-[#1F4E79]/40 bg-[#EEF4FA] px-4 py-2 text-sm font-medium text-[#1F4E79] no-underline hover:bg-[#E1ECF7]"
                    >
                      Diff & PDF report
                    </Link>
                  )}

                  <Link
                    to={`/flats/${flat.id}/ledger`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#1F4E79]" aria-hidden="true" />
                    <span>Ledger & verify</span>
                  </Link>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
