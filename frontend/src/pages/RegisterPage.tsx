import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '../api/client';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { useAuth } from '../context/AuthContext';
import { registerSchema } from '../../../shared/validators';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next');
  const safeNext =
    nextPath &&
    nextPath.startsWith('/') &&
    !nextPath.startsWith('//') &&
    !nextPath.startsWith('/\\')
      ? nextPath
      : '/flats';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to={safeNext} replace />;
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError('');
    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || '');
        if (key && !errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await register(parsed.data);
      navigate(safeNext, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Unable to create account right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto flex w-full max-w-[480px] flex-col justify-center px-4 py-12 sm:py-16">
        <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
            Create your account
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5B6677]">
            Create a tenant or landlord account to start a flat condition ledger or accept an invite
            link.
          </p>

          {submitError && (
            <div
              role="alert"
              className="mt-5 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#B3261E]"
            >
              {submitError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-sm font-medium text-[#1A2233]">
                Full name
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Mehta"
                aria-invalid={Boolean(fieldErrors.name)}
                className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] placeholder:text-[#5B6677]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs font-medium text-[#B3261E]">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-medium text-[#1A2233]">
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] placeholder:text-[#5B6677]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              />
              {fieldErrors.email && (
                <p className="mt-1 text-xs font-medium text-[#B3261E]">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-medium text-[#1A2233]">
                Password
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                aria-invalid={Boolean(fieldErrors.password)}
                className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] placeholder:text-[#5B6677]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              />
              {fieldErrors.password && (
                <p className="mt-1 text-xs font-medium text-[#B3261E]">{fieldErrors.password}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#173B5C] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] focus-visible:ring-offset-2"
            >
              {submitting ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="mt-6 border-t border-[#D8DEE8] pt-4 text-center text-sm text-[#5B6677]">
            Already have an account?{' '}
            <Link
              to={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login'}
              className="font-medium text-[#1F4E79] underline underline-offset-2 hover:text-[#173B5C]"
            >
              Sign in
            </Link>
          </p>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
