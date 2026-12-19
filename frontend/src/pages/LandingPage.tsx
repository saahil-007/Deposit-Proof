import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck, FileCheck2, Fingerprint } from 'lucide-react';
import EdgeBlurMarqueeHero, {
  type EdgeBlurMarqueeImage,
} from '../components/ui/edge-blur-marquee-hero';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { LedgerTamperPreview } from '../components/LedgerTamperPreview';
import { SampleDiffPreview } from '../components/SampleDiffPreview';
import { SAMPLE_MOVE_IN_ITEMS, SAMPLE_MOVE_OUT_ITEMS } from '../../../shared/sampleDemo';
import livingPaintImg from '../assets/images/living_room_wall_paint_1797499517378.jpg';
import kitchenCounterImg from '../assets/images/kitchen_countertop_inspection_1797499514996.jpg';
import bedroomWardrobeImg from '../assets/images/bedroom_wardrobe_flooring_1797499518860.jpg';
import bathroomFixturesImg from '../assets/images/bathroom_fixtures_tiles_1797499519782.jpg';
import balconyDoorsImg from '../assets/images/balcony_sliding_doors_1797499519575.jpg';
import ceilingFanImg from '../assets/images/ceiling_fan_electrical_1797499519924.jpg';
import flatLivingSofaImg from '../assets/images/flat_living_room_sofa_1797499693654.jpg';
import flatKitchenCounterImg from '../assets/images/flat_kitchen_counter_1797499689409.jpg';
import flatBedroomWardrobeImg from '../assets/images/flat_bedroom_wardrobe_1797499688489.jpg';
import flatBathroomFixturesImg from '../assets/images/flat_bathroom_fixtures_1797499690890.jpg';
import flatBalconyGrilleImg from '../assets/images/flat_balcony_grille_1797499690598.jpg';
import flatWallDetailImg from '../assets/images/flat_wall_detail_1797499689070.jpg';

const HERO_ROW_IMAGES: EdgeBlurMarqueeImage[][] = [
  [
    { src: livingPaintImg, alt: 'Living room wall paint condition baseline' },
    { src: kitchenCounterImg, alt: 'Kitchen granite countertop and sink sealant inspection' },
    { src: bedroomWardrobeImg, alt: 'Bedroom wardrobe doors and flooring check' },
    { src: bathroomFixturesImg, alt: 'Bathroom tiles and geyser wall fixture inspection' },
  ],
  [
    { src: balconyDoorsImg, alt: 'Balcony sliding glass doors and track check' },
    { src: flatLivingSofaImg, alt: 'Furnished living room handover photo' },
    { src: flatKitchenCounterImg, alt: 'Modular kitchen cabinets and counter check' },
    { src: ceilingFanImg, alt: 'Ceiling fan and electrical switchboard check' },
  ],
  [
    { src: flatBedroomWardrobeImg, alt: 'Master bedroom closet and window framing' },
    { src: flatBathroomFixturesImg, alt: 'Bathroom plumbing and wall mirror inspection' },
    { src: flatBalconyGrilleImg, alt: 'Balcony safety grille and exterior facade' },
    { src: flatWallDetailImg, alt: 'Close-up wall corner finish documentation' },
  ],
];

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Joint flat setup',
    body: 'Record flat address, tenancy start date, and security deposit in ₹, then share a one-time invite link with the tenant or landlord.',
  },
  {
    number: '02',
    title: 'Room-by-room record',
    body: 'Log each room and fixture with a 1–5 condition rating, notes, and up to 6 photos whose SHA-256 hashes are computed on upload.',
  },
  {
    number: '03',
    title: 'Counterparty review',
    body: 'Every item entry must be attested or disputed by the other party. Corrections append a superseding entry without erasing history.',
  },
  {
    number: '04',
    title: 'Dual lock & diff PDF',
    body: 'Both parties lock move-in, re-assess the same items at move-out, and generate a side-by-side diff report with a public verification link.',
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [tokenInput, setTokenInput] = useState('');
  const [tokenError, setTokenError] = useState('');
  const [isMobileHero, setIsMobileHero] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileHero(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const handleVerifySubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) {
      setTokenError('Enter a share token (for example, demo-12b) to verify a report.');
      return;
    }
    setTokenError('');
    navigate(`/verify/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero Section: Native integration of EdgeBlurMarqueeHero */}
        <section aria-label="Introduction" className="relative border-b border-[#D8DEE8] bg-[#FFFFFF]">
          <div className="h-[600px] sm:h-[680px] lg:h-[740px] w-full">
            <EdgeBlurMarqueeHero
              rowImages={HERO_ROW_IMAGES}
              rows={3}
              directions={['ltr', 'rtl', 'ltr']}
              speed={32}
              draggable={true}
              dragMode="row"
              hoverPause={false}
              cardWidth={360}
              cardHeight={270}
              phoneCardWidth={170}
              phoneCardHeight={130}
              cardGap={28}
              rowGap={28}
              radius={22}
              sharp={52}
              curve={90}
              depth={70}
              blur={18}
              stretch={140}
              smear={55}
              rainbow={75}
              wobble={20}
              sideFade={4}
              edgeFade={6}
              backdrop={true}
              backdropShape="rect"
              backdropWidth={isMobileHero ? 90 : 58}
              backdropHeight={isMobileHero ? 62 : 68}
              backdropSoftness={isMobileHero ? 16 : 20}
              backdropOpacity={isMobileHero ? 94 : 92}
              backdropBlur={12}
              headline="Deposit records both sides trust"
              subheadline="Document every room with photos, require counterparty attestation, and lock an immutable ledger from move-in to move-out."
              contentWidth={640}
              background="#FFFFFF"
              backdropColor="#FFFFFF"
              headlineColor="#0E0F12"
              subheadlineColor="#4A4D55"
            >
              <div className="mx-auto flex max-w-[600px] flex-col items-center gap-4 pt-8 text-center sm:pt-6">
                <h1 className="m-0 font-display text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.025em] text-[#0E0F12] text-balance sm:text-[3.125rem] lg:text-[3.75rem]">
                  Deposit records both sides trust
                </h1>
                <p className="m-0 max-w-[34ch] text-[15px] leading-[1.6] text-[#4A4D55] sm:max-w-[48ch] sm:text-[17px] text-pretty">
                  Document every room with photos, require counterparty attestation, and lock a
                  tamper-evident ledger from move-in to move-out.
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-4">
                  <Link
                    to="/register"
                    className="pointer-events-auto inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#1F4E79] px-6 py-3 text-sm font-medium text-[#FFFFFF] no-underline transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-[#173B5C] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] focus-visible:ring-offset-2 sm:text-base"
                  >
                    Start flat ledger
                  </Link>

                  <a
                    href="#verify"
                    className="pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-[#1F4E79] no-underline transition-colors duration-150 hover:underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] sm:text-base"
                  >
                    <span>Verify a report</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </EdgeBlurMarqueeHero>
          </div>
        </section>

        {/* Section 1: How it works */}
        <section id="how-it-works" className="border-b border-[#D8DEE8] bg-[#F5F7FA] py-16 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233] sm:text-3xl text-balance">
                One shared workflow from handover to final deposit return
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#5B6677]">
                No more scattered chat screenshots or unverified edits. Both parties inspect the same
                list of items before either phase locks.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((step) => (
                <div
                  key={step.number}
                  className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6"
                >
                  <div className="font-mono text-xs font-semibold text-[#1F4E79] tabular-nums">
                    {step.number}.
                  </div>
                  <h3 className="mt-2.5 text-base font-semibold text-[#1A2233]">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5B6677]">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: Tamper-evident hash chain */}
        <section id="integrity" className="border-b border-[#D8DEE8] bg-[#FFFFFF] py-16 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start lg:gap-12">
              <div className="lg:col-span-5">
                <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233] sm:text-3xl text-balance">
                  Tamper-evident by design, verifiable down to the exact entry
                </h2>
                <p className="mt-4 text-base leading-relaxed text-[#5B6677]">
                  Every action appends a new entry linking its canonical JSON payload and photo
                  SHA-256 digests to the previous entry&apos;s hash. Editing even one rating breaks
                  the chain at that exact sequence number.
                </p>

                <dl className="mt-8 space-y-5 border-t border-[#D8DEE8] pt-6">
                  <div className="flex items-start gap-3">
                    <Fingerprint
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#1F4E79]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-sm font-semibold text-[#1A2233]">
                        Canonical SHA-256 chaining
                      </dt>
                      <dd className="mt-1 text-sm text-[#5B6677]">
                        Sorted keys and ISO timestamps guarantee identical digests across clients,
                        servers, and verification checks.
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <FileCheck2
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#1F4E79]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-sm font-semibold text-[#1A2233]">
                        Server-hashed photo evidence
                      </dt>
                      <dd className="mt-1 text-sm text-[#5B6677]">
                        Photos are validated by magic bytes and hashed on upload so substituted
                        images fail verification.
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <ShieldCheck
                      className="mt-0.5 h-5 w-5 shrink-0 text-[#1F4E79]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-sm font-semibold text-[#1A2233]">
                        Signed phase-lock receipts
                      </dt>
                      <dd className="mt-1 text-sm text-[#5B6677]">
                        Both parties can download an HMAC-signed head hash receipt when a phase
                        locks.
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-7">
                <LedgerTamperPreview />
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Side-by-side Move-out Diff */}
        <section id="evidence" className="border-b border-[#D8DEE8] bg-[#F5F7FA] py-16 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233] sm:text-3xl text-balance">
                  Clear side-by-side move-out diffs without ambiguity
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#5B6677]">
                  At move-out, only existing move-in items are re-assessed. Changes are classified
                  deterministically as improved, unchanged, degraded, or not assessed, with disputed
                  items flagged clearly.
                </p>
              </div>
              <div className="text-xs font-medium text-[#5B6677] tabular-nums">
                Sample flat · Deposit ₹1,50,000
              </div>
            </div>

            <div className="mt-8">
              <SampleDiffPreview
                moveInItems={SAMPLE_MOVE_IN_ITEMS}
                moveOutItems={SAMPLE_MOVE_OUT_ITEMS}
              />
            </div>
          </div>
        </section>

        {/* Section 4: Public Report Verification */}
        <section id="verify" className="bg-[#FFFFFF] py-16 sm:py-20 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="rounded-[8px] border border-[#D8DEE8] bg-[#F5F7FA] p-6 sm:p-10">
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-6">
                  <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233] text-balance">
                    Verify a generated condition report
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#5B6677] sm:text-base">
                    Anyone with a report share token can verify the ledger&apos;s chain integrity
                    and review the anonymized condition diff without creating an account.
                  </p>
                </div>

                <div className="lg:col-span-6">
                  <form onSubmit={handleVerifySubmit} noValidate className="space-y-3">
                    <label
                      htmlFor="share-token-input"
                      className="block text-sm font-medium text-[#1A2233]"
                    >
                      Report share token
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <input
                        id="share-token-input"
                        type="text"
                        value={tokenInput}
                        onChange={(e) => {
                          setTokenInput(e.target.value);
                          if (tokenError) setTokenError('');
                        }}
                        placeholder="e.g. demo-12b"
                        aria-invalid={tokenError ? 'true' : 'false'}
                        aria-describedby="share-token-help"
                        className="min-h-[44px] flex-1 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] placeholder:text-[#5B6677]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
                      />
                      <button
                        type="submit"
                        className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] transition-colors duration-150 hover:bg-[#173B5C] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] focus-visible:ring-offset-2"
                      >
                        Verify integrity
                      </button>
                    </div>
                    {tokenError && (
                      <p role="alert" className="text-xs font-medium text-[#B3261E]">
                        {tokenError}
                      </p>
                    )}
                    <p id="share-token-help" className="text-xs text-[#5B6677]">
                      Try the sample report:{' '}
                      <Link
                        to="/verify/demo-12b"
                        className="font-medium text-[#1F4E79] underline underline-offset-2 hover:text-[#173B5C]"
                      >
                        Open demo-12b verification
                      </Link>
                    </p>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
