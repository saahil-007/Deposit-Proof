import { Link } from 'react-router-dom';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';

export function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto flex w-full max-w-[540px] flex-col justify-center px-4 py-16">
        <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-8 text-center">
          <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#5B6677]">
            404 · Not found
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
            This page or flat ledger could not be found
          </h1>
          <p className="mt-2 text-sm text-[#5B6677]">
            Check the link or sign in with the account that is a member of this flat.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/flats"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
            >
              Go to my flats
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-5 py-2.5 text-sm font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
            >
              Back home
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
