import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ApiClientError, apiFetch, type FlatDto, type InvitePreviewDto } from '../api/client';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { useAuth } from '../context/AuthContext';
import { formatPaiseToInr } from '../../../shared/diff';

export function JoinInvitePage() {
  const { token: rawToken = '' } = useParams();
  const token = rawToken.trim();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const [accepting, setAccepting] = useState(false);
  const acceptingRef = useRef(false);
  const [acceptError, setAcceptError] = useState('');

  const previewQuery = useQuery({
    queryKey: ['invites', token],
    queryFn: async () => {
      const res = await apiFetch<{ invite: InvitePreviewDto }>(
        `/api/invites/${encodeURIComponent(token)}`,
      );
      return res.data.invite;
    },
    enabled: token.length > 0,
    retry: false,
  });

  const handleAccept = async () => {
    if (acceptingRef.current || !token) return;
    acceptingRef.current = true;
    setAcceptError('');
    setAccepting(true);
    try {
      const res = await apiFetch<{ flat: FlatDto }>(
        `/api/invites/${encodeURIComponent(token)}/accept`,
        { method: 'POST' },
      );
      await queryClient.invalidateQueries({ queryKey: ['flats'] });
      navigate(`/flats/${res.data.flat.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setAcceptError(err.message);
      } else {
        setAcceptError('Unable to accept this invite right now.');
      }
    } finally {
      acceptingRef.current = false;
      setAccepting(false);
    }
  };

  const nextUrl = encodeURIComponent(`/join/${token}`);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto flex w-full max-w-[560px] flex-col justify-center px-4 py-12">
        <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 sm:p-8">
          {previewQuery.isLoading || authLoading ? (
            <div className="space-y-3">
              <div className="h-5 w-48 rounded bg-[#D8DEE8]/70 animate-pulse" />
              <div className="h-4 w-full rounded bg-[#F5F7FA] animate-pulse" />
              <div className="h-4 w-2/3 rounded bg-[#F5F7FA] animate-pulse" />
            </div>
          ) : previewQuery.isError ? (
            <div className="text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-[#B3261E]" aria-hidden="true" />
              <h1 className="mt-3 text-xl font-semibold text-[#1A2233]">Invite unavailable</h1>
              <p className="mt-2 text-sm text-[#5B6677]">
                {previewQuery.error instanceof ApiClientError
                  ? previewQuery.error.message
                  : 'This invite link is invalid, already used, or has expired.'}
              </p>
              <p className="mt-2 text-xs text-[#5B6677]">
                Ask the flat creator to generate a fresh invite link from their flat overview page.
              </p>
              <div className="mt-6">
                <Link
                  to={user ? '/flats' : '/'}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
                >
                  {user ? 'Go to my flats' : 'Back home'}
                </Link>
              </div>
            </div>
          ) : previewQuery.data ? (
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1F4E79]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Counterparty invite</span>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
                Join {previewQuery.data.title}
              </h1>
              <p className="mt-2 text-sm text-[#5B6677]">
                <span className="font-medium text-[#1A2233]">{previewQuery.data.creatorName}</span>{' '}
                invited you to join this flat condition ledger as{' '}
                <span className="font-semibold capitalize text-[#1A2233]">
                  {previewQuery.data.inviteRole}
                </span>
                .
              </p>

              <dl className="mt-6 space-y-3 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5B6677]">Address</dt>
                  <dd className="text-right font-medium text-[#1A2233]">
                    {previewQuery.data.address}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5B6677]">Tenancy start</dt>
                  <dd className="font-medium text-[#1A2233] tabular-nums">
                    {new Date(previewQuery.data.tenancyStartDate).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5B6677]">Security deposit</dt>
                  <dd className="font-medium text-[#1A2233] tabular-nums">
                    {formatPaiseToInr(previewQuery.data.depositAmountPaise)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5B6677]">Role assigned</dt>
                  <dd className="font-semibold capitalize text-[#1F4E79]">
                    {previewQuery.data.inviteRole}
                  </dd>
                </div>
              </dl>

              {acceptError && (
                <div
                  role="alert"
                  className="mt-4 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#B3261E]"
                >
                  {acceptError}
                </div>
              )}

              {user ? (
                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    onClick={handleAccept}
                    disabled={accepting}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#173B5C] disabled:opacity-60"
                  >
                    {accepting
                      ? 'Joining ledger…'
                      : `Accept as ${previewQuery.data.inviteRole} & open move-in`}
                  </button>
                  <p className="text-center text-xs text-[#5B6677]">
                    Signed in as {user.name} ({user.email})
                  </p>
                </div>
              ) : (
                <div className="mt-6 space-y-3 border-t border-[#D8DEE8] pt-5">
                  <p className="text-sm text-[#5B6677]">
                    Sign in or create an account to accept this invite and record your counterparty
                    entry.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Link
                      to={`/register?next=${nextUrl}`}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
                    >
                      Create account
                    </Link>
                    <Link
                      to={`/login?next=${nextUrl}`}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
                    >
                      Sign in
                    </Link>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
