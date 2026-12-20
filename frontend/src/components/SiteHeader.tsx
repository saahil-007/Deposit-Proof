import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const isLanding = pathname === '/';

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 18);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout(() => navigate('/login', { replace: true }));
  };

  const navLinks = [
    { label: 'How it works', href: isLanding ? '#how-it-works' : '/#how-it-works' },
    { label: 'Integrity', href: isLanding ? '#integrity' : '/#integrity' },
    { label: 'Sample reports', href: '/sample-reports' },
    { label: 'Verify', href: '/#verify' },
  ];

  const headerPositionClass = isLanding ? 'fixed top-0 inset-x-0' : 'sticky top-0';
  const headerSurfaceClass = isLanding
    ? scrolled || mobileOpen
      ? 'bg-[#FFFFFF]/80 backdrop-blur-xl border-b border-[#D8DEE8]/70'
      : 'bg-[#FFFFFF]/55 backdrop-blur-lg border-b border-transparent'
    : 'bg-[#FFFFFF]/88 backdrop-blur-xl border-b border-[#D8DEE8]/80';

  return (
    <header
      className={`${headerPositionClass} z-40 transition-colors duration-200 ${headerSurfaceClass}`}
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <Link
          to={user ? '/flats' : '/'}
          className="font-display text-lg font-semibold tracking-[-0.015em] text-[#1A2233] no-underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] focus-visible:ring-offset-2 rounded"
        >
          MoveIn<span className="text-[#1F4E79]">Saathi</span>
        </Link>

        {user ? (
          <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-7">
            <Link
              to="/flats"
              className={`text-sm font-medium no-underline transition-colors duration-150 whitespace-nowrap shrink-0 ${
                pathname === '/flats'
                  ? 'text-[#1F4E79] font-semibold'
                  : 'text-[#1A2233]/75 hover:text-[#1A2233]'
              }`}
            >
              My flats
            </Link>
            <Link
              to="/flats/new"
              className={`text-sm font-medium no-underline transition-colors duration-150 whitespace-nowrap shrink-0 ${
                pathname === '/flats/new'
                  ? 'text-[#1F4E79] font-semibold'
                  : 'text-[#1A2233]/75 hover:text-[#1A2233]'
              }`}
            >
              Create flat
            </Link>
            <Link
              to="/sample-reports"
              className={`text-sm font-medium no-underline transition-colors duration-150 whitespace-nowrap shrink-0 ${
                pathname.startsWith('/sample-reports')
                  ? 'text-[#1F4E79] font-semibold'
                  : 'text-[#1A2233]/75 hover:text-[#1A2233]'
              }`}
            >
              Sample reports
            </Link>
          </nav>
        ) : (
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            {navLinks.map((item) =>
              item.href.startsWith('/') && !item.href.includes('#') ? (
                <Link
                  key={item.label}
                  to={item.href}
                  className={`text-sm font-medium no-underline transition-colors duration-150 hover:text-[#1A2233] hover:underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] rounded ${
                    pathname.startsWith(item.href)
                      ? 'text-[#1F4E79] font-semibold'
                      : 'text-[#1A2233]/75'
                  }`}
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  className="text-sm font-medium text-[#1A2233]/75 transition-colors duration-150 hover:text-[#1A2233] hover:underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] rounded"
                >
                  {item.label}
                </a>
              ),
            )}
          </nav>
        )}

        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="hidden sm:flex items-center gap-3">
              <span className="text-sm font-medium text-[#5B6677] truncate max-w-[160px]">
                {user.name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF]/80 px-3 py-1.5 text-sm font-medium text-[#1A2233] transition-colors duration-150 hover:bg-[#F5F7FA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-3">
              <Link
                to="/login"
                className="text-sm font-medium text-[#1A2233]/80 no-underline transition-colors duration-150 hover:text-[#1A2233] whitespace-nowrap shrink-0 px-2 py-1"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center justify-center rounded-full bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] no-underline transition-colors duration-150 hover:bg-[#173B5C] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] focus-visible:ring-offset-2"
              >
                Start flat ledger
              </Link>
            </div>
          )}

          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[6px] border border-[#D8DEE8]/80 bg-[#FFFFFF]/70 text-[#1A2233] backdrop-blur-md md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label="Mobile navigation"
          className="border-t border-[#D8DEE8]/70 bg-[#FFFFFF]/95 backdrop-blur-xl px-4 py-4 md:hidden"
        >
          {user ? (
            <div className="flex flex-col gap-1">
              <div className="px-3 py-2 text-xs font-medium text-[#5B6677]">
                Signed in as {user.name}
              </div>
              <Link
                to="/flats"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-[6px] px-3 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
              >
                My flats
              </Link>
              <Link
                to="/flats/new"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-[6px] px-3 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
              >
                Create flat
              </Link>
              <Link
                to="/sample-reports"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-[6px] px-3 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
              >
                Sample reports
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-[#D8DEE8] px-4 py-2 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {navLinks.map((item) =>
                item.href.startsWith('/') && !item.href.includes('#') ? (
                  <Link
                    key={item.label}
                    to={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[44px] items-center rounded-[6px] px-3 text-sm font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
                  >
                    {item.label}
                  </Link>
                ) : (
                  <a
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[44px] items-center rounded-[6px] px-3 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
                  >
                    {item.label}
                  </a>
                ),
              )}
              <div className="mt-2 flex flex-col gap-2 pt-3 border-t border-[#D8DEE8]/70">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-[#D8DEE8] px-4 py-2 text-sm font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#1F4E79] px-4 py-2.5 text-sm font-medium text-[#FFFFFF] no-underline hover:bg-[#173B5C]"
                >
                  Start flat ledger
                </Link>
              </div>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}
