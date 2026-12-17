import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import {
  apiFetch,
  type FlatDto,
  type LedgerEntryDto,
  type VerificationDto,
} from '../api/client';
import { IntegrityBanner } from '../components/IntegrityBanner';
import { LedgerRow } from '../components/LedgerRow';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';

export function LedgerExplorerPage() {
  const { id = '' } = useParams();
  const [entries, setEntries] = useState<LedgerEntryDto[]>([]);
  const [afterSeq, setAfterSeq] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalEntries, setTotalEntries] = useState(0);
  const [loadingPage, setLoadingPage] = useState(true);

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

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoadingPage(true);
    apiFetch<{ entries: LedgerEntryDto[] }>(
      `/api/flats/${encodeURIComponent(id)}/ledger?limit=25&after=0`,
    )
      .then((res) => {
        if (!active) return;
        const list = res.data.entries;
        setEntries(list);
        setAfterSeq(list.length > 0 ? list[list.length - 1].seq : 0);
        setHasMore(Boolean(res.meta?.hasMore));
        setTotalEntries(Number(res.meta?.total ?? list.length));
      })
      .finally(() => {
        if (active) setLoadingPage(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const handleLoadMore = async () => {
    setLoadingPage(true);
    try {
      const res = await apiFetch<{ entries: LedgerEntryDto[] }>(
        `/api/flats/${encodeURIComponent(id)}/ledger?limit=25&after=${afterSeq}`,
      );
      const nextList = res.data.entries;
      setEntries((prev) => [...prev, ...nextList]);
      if (nextList.length > 0) {
        setAfterSeq(nextList[nextList.length - 1].seq);
      }
      setHasMore(Boolean(res.meta?.hasMore));
    } finally {
      setLoadingPage(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-[1040px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Link
          to={`/flats/${id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F4E79] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to flat overview</span>
        </Link>

        <div className="mt-4 space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
              {flatQuery.data ? `${flatQuery.data.title} — ` : ''}Hash-chained ledger
            </h1>
            <p className="mt-1 text-sm text-[#5B6677]">
              Chronological append-only record of every action and photo SHA-256 digest ({totalEntries}{' '}
              entries).
            </p>
          </div>

          <IntegrityBanner
            verification={verifyQuery.data}
            loading={verifyQuery.isFetching}
            onVerify={() => verifyQuery.refetch()}
          />

          <section className="space-y-3">
            {entries.length === 0 && loadingPage ? (
              <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 text-sm text-[#5B6677]">
                Loading ledger entries…
              </div>
            ) : entries.length === 0 ? (
              <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 text-sm text-[#5B6677]">
                No ledger entries found.
              </div>
            ) : (
              entries.map((entry) => <LedgerRow key={entry.id} entry={entry} />)
            )}

            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={loadingPage}
                  onClick={handleLoadMore}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-5 py-2 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA] disabled:opacity-60"
                >
                  {loadingPage ? 'Loading…' : 'Load next 25 entries'}
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
