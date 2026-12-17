import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ApiClientError, apiFetch, type FlatDto } from '../api/client';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { createFlatSchema, type FlatMemberRole } from '../../../shared/validators';

export function CreateFlatPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [tenancyStartDate, setTenancyStartDate] = useState(
    () => new Date().toISOString().split('T')[0],
  );
  const [depositRupees, setDepositRupees] = useState('150000');
  const [creatorRole, setCreatorRole] = useState<FlatMemberRole>('tenant');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError('');

    const numericRupees = Number(depositRupees);
    const depositAmountPaise = Number.isFinite(numericRupees)
      ? Math.round(numericRupees * 100)
      : -1;

    const parsed = createFlatSchema.safeParse({
      title,
      address,
      tenancyStartDate,
      depositAmountPaise,
      creatorRole,
    });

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
      const res = await apiFetch<{ flat: FlatDto }>('/api/flats', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      await queryClient.invalidateQueries({ queryKey: ['flats'] });
      navigate(`/flats/${res.data.flat.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Unable to create flat right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-[680px] px-4 py-8 sm:px-6 sm:py-10">
        <Link
          to="/flats"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F4E79] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to flats</span>
        </Link>

        <div className="mt-4 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
            Create flat ledger
          </h1>
          <p className="mt-2 text-sm text-[#5B6677]">
            This appends the genesis entry (#1 FLAT_CREATED) and lets you generate a one-time
            invite link for your counterparty.
          </p>

          {submitError && (
            <div
              role="alert"
              className="mt-5 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#B3261E]"
            >
              {submitError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
            <div>
              <label htmlFor="flat-title" className="block text-sm font-medium text-[#1A2233]">
                Flat name or number
              </label>
              <input
                id="flat-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Flat 12B, Sea View Apartments"
                aria-invalid={Boolean(fieldErrors.title)}
                className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              />
              {fieldErrors.title && (
                <p className="mt-1 text-xs font-medium text-[#B3261E]">{fieldErrors.title}</p>
              )}
            </div>

            <div>
              <label htmlFor="flat-address" className="block text-sm font-medium text-[#1A2233]">
                Full address
              </label>
              <textarea
                id="flat-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Building, street, locality, city, PIN"
                aria-invalid={Boolean(fieldErrors.address)}
                className="mt-1.5 w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1A2233] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              />
              {fieldErrors.address && (
                <p className="mt-1 text-xs font-medium text-[#B3261E]">{fieldErrors.address}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="flat-start" className="block text-sm font-medium text-[#1A2233]">
                  Tenancy start date
                </label>
                <input
                  id="flat-start"
                  type="date"
                  value={tenancyStartDate}
                  onChange={(e) => setTenancyStartDate(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.tenancyStartDate)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
                />
                {fieldErrors.tenancyStartDate && (
                  <p className="mt-1 text-xs font-medium text-[#B3261E]">
                    {fieldErrors.tenancyStartDate}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="flat-deposit" className="block text-sm font-medium text-[#1A2233]">
                  Security deposit (₹)
                </label>
                <input
                  id="flat-deposit"
                  type="number"
                  min={0}
                  step="1"
                  value={depositRupees}
                  onChange={(e) => setDepositRupees(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.depositAmountPaise)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
                />
                {fieldErrors.depositAmountPaise && (
                  <p className="mt-1 text-xs font-medium text-[#B3261E]">
                    {fieldErrors.depositAmountPaise}
                  </p>
                )}
              </div>
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-[#1A2233]">Your role in this tenancy</legend>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['tenant', 'landlord'] as const).map((roleOption) => {
                  const selected = creatorRole === roleOption;
                  return (
                    <label
                      key={roleOption}
                      className={`flex min-h-[52px] cursor-pointer items-center justify-between rounded-[6px] border px-4 py-3 text-sm transition-colors ${
                        selected
                          ? 'border-[#1F4E79] bg-[#EEF4FA] font-semibold text-[#1F4E79]'
                          : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#1A2233] hover:bg-[#F5F7FA]'
                      }`}
                    >
                      <span className="capitalize">{roleOption}</span>
                      <input
                        type="radio"
                        name="creatorRole"
                        value={roleOption}
                        checked={selected}
                        onChange={() => setCreatorRole(roleOption)}
                        className="h-4 w-4 accent-[#1F4E79]"
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-[#D8DEE8]">
              <Link
                to="/flats"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA]"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#173B5C] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] focus-visible:ring-offset-2"
              >
                {submitting ? 'Creating ledger…' : 'Create flat ledger'}
              </button>
            </div>
          </form>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
