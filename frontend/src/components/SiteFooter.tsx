import { Link } from 'react-router-dom';

export function SiteFooter() {
  return (
    <footer className="border-t border-[#D8DEE8] bg-[#F5F7FA]">
      <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              to="/"
              className="text-base font-bold tracking-[-0.01em] text-[#1A2233] no-underline"
            >
              MoveIn<span className="text-[#1F4E79]">Saathi</span>
            </Link>
            <p className="mt-1.5 max-w-[54ch] text-xs leading-relaxed text-[#5B6677]">
              MoveInSaathi is an evidence aid for documenting rental flat condition. It is not a
              legal instrument, escrow service, or substitute for legal advice.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-[#5B6677]">
            <a href="/#how-it-works" className="hover:text-[#1A2233] whitespace-nowrap">
              How it works
            </a>
            <a href="/#integrity" className="hover:text-[#1A2233] whitespace-nowrap">
              Hash chain
            </a>
            <Link to="/verify/demo-12b" className="hover:text-[#1A2233] whitespace-nowrap">
              Sample verification
            </Link>
            <Link to="/login" className="hover:text-[#1A2233] whitespace-nowrap">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
