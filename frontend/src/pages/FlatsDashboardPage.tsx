import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, Plus } from 'lucide-react';
import { apiFetch, type FlatDto } from '../api/client';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { FlatStatusChip } from '../components/StatusChip';
import { formatPaiseToInr } from '../../../shared/diff';
import type { FlatStatus } from '../../../shared/validators';

const STATUS_FILTERS: Array<{ value: '' | FlatStatus; label: string }> = [
  { value: '', label: 'All flats' },
  { value: 'DRAFT', label: 'Awaiting counterparty' },
  { value: 'MOVE_IN_OPEN', label: 'Move-in open' },
  { value: 'MOVE_IN_LOCKED', label: 'Move-in locked' },
  { value: 'MOVE_OUT_OPEN', label: 'Move-out open' },
  { value: 'MOVE_OUT_LOCKED', label: 'Move-out locked' },
  { value: 'CLOSED', label: 'Report issued' },
];

export function FlatsDashboardPage() {
  const [statusFilter, setStatusFilter] = useState<'' | FlatStatus>('');

  const flatsQuery = useQuery({
    queryKey: ['flats', 'list', statusFilter],
    queryFn: async () => {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiFetch<{ flats: FlatDto[] }>(`/api/flats${qs}`);
      return res.data.flats;
    },
  });

  const flats = flatsQuery.data ?? [];

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233] sm:text-3xl">
              Your flat ledgers
            </h1>
            <p className="mt-1.5 text-sm text-[#5B6677]">
              Track condition records, counterparty attestations, and phase locks across your
              tenancies.
            </p>
          </div>

          <Link
            to="/flats/new"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-[#1F4E79] px-4 py-2.5 text-sm font-medium text-[#FFFFFF] no-underline transition-colors duration-150 hover:bg-[#173B5C] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Create flat</span>
          </Link>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <label htmlFor="flat-status-filter" className="text-xs font-medium text-[#5B6677]">
              Filter by stage
            </label>
            <select
              id="flat-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as '' | FlatStatus)}
              className="min-h-[40px] rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3 py-1.5 text-sm text-[#1A2233] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
            >
              {STATUS_FILTERS.map((opt) => (
                <option key={opt.label} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          {!flatsQuery.isLoading && (
            <div className="text-xs text-[#5B6677] tabular-nums">
              {flats.length} {flats.length === 1 ? 'flat' : 'flats'} shown
            </div>
          )}
        </div>

        {flatsQuery.isLoading ? (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-3"
              >
                <div className="h-5 w-48 rounded bg-[#D8DEE8]/70 animate-pulse" />
                <div className="h-4 w-full rounded bg-[#F5F7FA] animate-pulse" />
                <div className="h-4 w-32 rounded bg-[#F5F7FA] animate-pulse" />
              </div>
            ))}
          </div>
        ) : flatsQuery.isError ? (
          <div
            role="alert"
            className="mt-6 rounded-[8px] border border-[#B3261E]/30 bg-[#FDF2F2] p-6 text-sm text-[#B3261E]"
          >
            Unable to load your flats right now. Please refresh to try again.
          </div>
        ) : flats.length === 0 ? (
          <div className="mt-6 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-10 text-center">
            <Building2 className="mx-auto h-8 w-8 text-[#5B6677]" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold text-[#1A2233]">
              {statusFilter ? 'No flats in this stage' : 'No flat ledgers yet'}
            </h2>
            <p className="mt-1.5 mx-auto max-w-md text-sm text-[#5B6677]">
              {statusFilter
                ? 'Switch the stage filter or create a new flat condition ledger.'
                : 'Start by creating a flat record and sharing the one-time invite link with your tenant or landlord.'}
            </p>
            <div className="mt-6">
              <Link
                to="/flats/new"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
              >
                Create your first flat
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {flats.map((flat) => {
              const counterparty = flat.members.find((m) => m.role !== flat.myRole);
              return (
                <Link
                  key={flat.id}
                  to={`/flats/${flat.id}`}
                  className="group flex flex-col justify-between rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 no-underline transition-colors duration-150 hover:border-[#1F4E79]"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold text-[#1A2233] group-hover:text-[#1F4E79]">
                          {flat.title}
                        </h2>
                        <p className="mt-1 text-sm text-[#5B6677]">{flat.address}</p>
                      </div>
                      <FlatStatusChip status={flat.status} />
                    </div>

                    <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[#D8DEE8] pt-4 text-xs sm:grid-cols-3">
                      <div>
                        <dt className="text-[#5B6677]">Your role</dt>
                        <dd className="mt-0.5 font-medium capitalize text-[#1A2233]">
                          {flat.myRole}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B6677]">Deposit</dt>
                        <dd className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                          {formatPaiseToInr(flat.depositAmountPaise)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B6677]">Counterparty</dt>
                        <dd className="mt-0.5 font-medium text-[#1A2233]">
                          {counterparty ? counterparty.name : 'Not joined yet'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#D8DEE8] pt-3.5 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[#5B6677] tabular-nums">
                        Head #{flat.chainHead.seq}
                      </span>
                      {flat.pendingActionsCount > 0 ? (
                        <span className="font-medium text-[#B26A00] tabular-nums">
                          {flat.pendingActionsCount}{' '}
                          {flat.pendingActionsCount === 1 ? 'action needed' : 'actions needed'}
                        </span>
                      ) : (
                        <span className="text-[#5B6677]">No pending actions</span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-medium text-[#1F4E79]">
                      <span>Open</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
