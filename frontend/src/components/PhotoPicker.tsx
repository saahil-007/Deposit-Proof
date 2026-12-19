import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, Image as ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { ApiClientError, apiFetch, type UploadedPhotoDto } from '../api/client';
import {
  EVIDENCE_FIXTURES,
  EVIDENCE_POOL,
  MOVE_IN_POOL,
  MOVE_OUT_POOL,
  matchFixtureKey,
  type EvidencePoolImage,
  type FixtureKey,
} from '../../../shared/evidencePool';

const MAX_PHOTOS = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function PhotoPicker({
  flatId,
  photos,
  onChange,
  disabled = false,
  phase = 'MOVE_IN',
  room = '',
  label = '',
  autoApplySample = true,
  onToggleAutoApply,
  onSelectSample,
}: {
  flatId: string;
  photos: UploadedPhotoDto[];
  onChange: (next: UploadedPhotoDto[]) => void;
  disabled?: boolean;
  phase?: 'MOVE_IN' | 'MOVE_OUT';
  room?: string;
  label?: string;
  autoApplySample?: boolean;
  onToggleAutoApply?: (next: boolean) => void;
  onSelectSample?: (sample: EvidencePoolImage) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadingPoolId, setUploadingPoolId] = useState<string | null>(null);
  const [attachedSampleIds, setAttachedSampleIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  const matchedFixture = useMemo(() => matchFixtureKey(room, label), [room, label]);
  const [poolDrawerOpen, setPoolDrawerOpen] = useState(true);
  const [poolMode, setPoolMode] = useState<'MOVE_IN' | 'MOVE_OUT' | 'ALL'>(
    phase === 'MOVE_OUT' ? 'MOVE_OUT' : 'MOVE_IN',
  );
  const [fixtureFilter, setFixtureFilter] = useState<FixtureKey | 'ALL'>(
    phase === 'MOVE_OUT' && matchedFixture ? matchedFixture : 'ALL',
  );

  const visiblePoolImages = useMemo(() => {
    const base =
      poolMode === 'MOVE_IN'
        ? MOVE_IN_POOL
        : poolMode === 'MOVE_OUT'
          ? MOVE_OUT_POOL
          : EVIDENCE_POOL;

    if (fixtureFilter === 'ALL') return base;
    return base.filter((img) => img.fixtureKey === fixtureFilter);
  }, [poolMode, fixtureFilter]);

  const handleSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setError('');

    if (photos.length + files.length > MAX_PHOTOS) {
      setError(`You can attach up to ${MAX_PHOTOS} photos per entry.`);
      return;
    }

    for (const file of files) {
      if (!ALLOWED_TYPES.has(file.type)) {
        setError('Only JPEG, PNG, and WebP photos are supported.');
        return;
      }
      if (file.size > MAX_BYTES) {
        setError(`${file.name} exceeds the 5 MB limit.`);
        return;
      }
    }

    setUploading(true);
    try {
      const uploaded: UploadedPhotoDto[] = [];
      for (const file of files) {
        const form = new FormData();
        form.append('photo', file, file.name);
        const res = await apiFetch<UploadedPhotoDto>(`/api/flats/${encodeURIComponent(flatId)}/photos`, {
          method: 'POST',
          body: form,
        });
        uploaded.push(res.data);
      }
      onChange([...photos, ...uploaded]);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Photo upload failed. Please try again.');
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePickSample = async (sample: EvidencePoolImage) => {
    setError('');
    if (disabled || uploading || uploadingPoolId) return;
    if (photos.length >= MAX_PHOTOS) {
      setError(`You can attach up to ${MAX_PHOTOS} photos per entry.`);
      return;
    }

    setUploadingPoolId(sample.id);
    try {
      const assetRes = await fetch(sample.imageUrl);
      if (!assetRes.ok) {
        throw new Error('Could not load sample image bytes.');
      }
      const blob = await assetRes.blob();
      const file = new File([blob], `${sample.id}.jpg`, { type: 'image/jpeg' });

      const form = new FormData();
      form.append('photo', file, file.name);
      const res = await apiFetch<UploadedPhotoDto>(`/api/flats/${encodeURIComponent(flatId)}/photos`, {
        method: 'POST',
        body: form,
      });

      onChange([...photos, res.data]);
      setAttachedSampleIds((prev) => (prev.includes(sample.id) ? prev : [...prev, sample.id]));
      onSelectSample?.(sample);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to attach selected pool image. Please try again.');
      }
    } finally {
      setUploadingPoolId(null);
    }
  };

  const handleRemove = (uploadId: string) => {
    onChange(photos.filter((p) => p.uploadId !== uploadId));
  };

  const activeFixtureMeta =
    fixtureFilter !== 'ALL' ? EVIDENCE_FIXTURES.find((f) => f.key === fixtureFilter) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-[#1A2233]">
          Photos ({photos.length}/{MAX_PHOTOS})
        </span>
        <span className="text-xs text-[#5B6677]">
          SHA-256 hashed on upload · JPEG, PNG, WebP · max 5 MB
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        multiple
        disabled={disabled || uploading || Boolean(uploadingPoolId) || photos.length >= MAX_PHOTOS}
        onChange={handleSelect}
        className="sr-only"
        id={`photo-picker-${flatId}`}
      />

      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, idx) => (
            <div
              key={photo.uploadId}
              className="group relative overflow-hidden rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA]"
            >
              <img
                src={`/api/flats/${encodeURIComponent(flatId)}/photos/${encodeURIComponent(photo.uploadId)}`}
                alt={`Uploaded evidence ${idx + 1}`}
                referrerPolicy="no-referrer"
                className="h-28 w-full object-cover"
              />
              <div className="flex items-center justify-between gap-1 border-t border-[#D8DEE8] bg-[#FFFFFF] px-2 py-1.5 text-[11px]">
                <span className="truncate font-mono text-[#5B6677]">
                  {photo.sha256.slice(0, 10)}…
                </span>
                <button
                  type="button"
                  onClick={() => handleRemove(photo.uploadId)}
                  disabled={disabled}
                  aria-label={`Remove photo ${idx + 1}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-[#5B6677] hover:bg-[#FDF2F2] hover:text-[#B3261E]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {photos.length < MAX_PHOTOS && (
          <label
            htmlFor={`photo-picker-${flatId}`}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[6px] border border-dashed border-[#1F4E79]/50 bg-[#F5F7FA] px-4 py-2 text-sm font-medium text-[#1F4E79] transition-colors hover:bg-[#EEF4FA] whitespace-nowrap shrink-0 ${
              disabled || uploading || Boolean(uploadingPoolId) ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Hashing &amp; uploading…</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>{photos.length === 0 ? 'Upload custom photo' : 'Upload another photo'}</span>
              </>
            )}
          </label>
        )}

        <button
          type="button"
          onClick={() => setPoolDrawerOpen((prev) => !prev)}
          aria-expanded={poolDrawerOpen}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] transition-colors hover:bg-[#F5F7FA] whitespace-nowrap shrink-0"
        >
          <ImageIcon className="h-4 w-4 text-[#1F4E79]" aria-hidden="true" />
          <span>
            {poolDrawerOpen
              ? 'Hide flat image pool'
              : `Browse flat image pool (${EVIDENCE_POOL.length} real photos)`}
          </span>
        </button>
      </div>

      {poolDrawerOpen && (
        <div
          data-testid="evidence-pool-browser"
          className="rounded-[8px] border border-[#D8DEE8] bg-[#F5F7FA] p-4 space-y-3.5"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1A2233]">
                Real Flat Inspection Pool ({EVIDENCE_POOL.length} photos · 30 move-in + 7 after states per fixture)
              </h3>
              <p className="text-xs text-[#5B6677]">
                Click any photo to hash &amp; attach real JPEG evidence directly into this flat ledger.
              </p>
            </div>

            {onToggleAutoApply && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1A2233] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoApplySample}
                  onChange={(e) => onToggleAutoApply(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D8DEE8] accent-[#1F4E79]"
                />
                <span>Sync condition &amp; notes on click</span>
              </label>
            )}
          </div>

          {/* Phase Pool Mode Tabs */}
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Evidence pool phase">
            {(
              [
                { id: 'MOVE_IN', text: `Move-in baselines (${MOVE_IN_POOL.length})` },
                { id: 'MOVE_OUT', text: `Move-out after states (${MOVE_OUT_POOL.length})` },
                { id: 'ALL', text: `All photos (${EVIDENCE_POOL.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={poolMode === tab.id}
                onClick={() => setPoolMode(tab.id)}
                className={`min-h-[36px] rounded-[6px] border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  poolMode === tab.id
                    ? 'border-[#1F4E79] bg-[#1F4E79] text-[#FFFFFF]'
                    : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:text-[#1A2233]'
                }`}
              >
                {tab.text}
              </button>
            ))}
          </div>

          {/* Fixture Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFixtureFilter('ALL')}
              className={`min-h-[32px] rounded-[6px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                fixtureFilter === 'ALL'
                  ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79]'
                  : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:text-[#1A2233]'
              }`}
            >
              All fixtures
            </button>
            {EVIDENCE_FIXTURES.map((fix) => {
              const isMatched = matchedFixture === fix.key;
              return (
                <button
                  key={fix.key}
                  type="button"
                  onClick={() => setFixtureFilter(fix.key)}
                  className={`min-h-[32px] rounded-[6px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                    fixtureFilter === fix.key
                      ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79]'
                      : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:text-[#1A2233]'
                  }`}
                >
                  {fix.shortTitle}
                  {isMatched ? ' · matched' : ''}
                </button>
              );
            })}
          </div>

          {activeFixtureMeta && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6677]">
              <span>
                Showing {visiblePoolImages.length} {poolMode === 'MOVE_OUT' ? 'after' : poolMode === 'MOVE_IN' ? 'move-in' : 'total'} photos for{' '}
                <strong className="font-medium text-[#1A2233]">
                  {activeFixtureMeta.room} — {activeFixtureMeta.defaultLabel}
                </strong>
              </span>
              {poolMode === 'MOVE_IN' && (
                <button
                  type="button"
                  onClick={() => setPoolMode('MOVE_OUT')}
                  className="font-medium text-[#1F4E79] hover:underline whitespace-nowrap"
                >
                  Switch to 7 after variants →
                </button>
              )}
            </div>
          )}

          {/* Visual Grid */}
          <div className="grid max-h-[420px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
            {visiblePoolImages.map((sample) => {
              const isAttaching = uploadingPoolId === sample.id;
              const isAttached = attachedSampleIds.includes(sample.id);
              const scoreTone =
                sample.suggestedCondition >= 4
                  ? 'text-[#1B7F4C]'
                  : sample.suggestedCondition === 3
                    ? 'text-[#B26A00]'
                    : 'text-[#B3261E]';

              return (
                <button
                  key={sample.id}
                  type="button"
                  disabled={disabled || uploading || Boolean(uploadingPoolId) || photos.length >= MAX_PHOTOS}
                  onClick={() => handlePickSample(sample)}
                  aria-label={`Select ${sample.title} (${sample.suggestedCondition}/5)`}
                  className={`group flex flex-col overflow-hidden rounded-[6px] border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79] disabled:opacity-60 ${
                    isAttached
                      ? 'border-[#1B7F4C] bg-[#EEF8F3]/60'
                      : 'border-[#D8DEE8] bg-[#FFFFFF] hover:border-[#1F4E79]'
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#E9EEF5]">
                    <img
                      src={sample.imageUrl}
                      alt={sample.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                    {isAttaching && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#1A2233]/65 text-xs font-medium text-[#FFFFFF]">
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Hashing…</span>
                      </div>
                    )}
                    {!isAttaching && isAttached && (
                      <div className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-[4px] bg-[#1B7F4C] px-1.5 py-0.5 text-[10px] font-medium text-[#FFFFFF]">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Added</span>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-1 p-2.5">
                    <div className="line-clamp-2 text-xs font-medium text-[#1A2233]">
                      {sample.title}
                    </div>
                    <div className="flex items-center justify-between gap-1 text-[11px] tabular-nums">
                      <span className="truncate text-[#5B6677]">{sample.scenarioTag}</span>
                      <span className={`font-semibold shrink-0 ${scoreTone}`}>
                        {sample.suggestedCondition}/5
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B3261E]">
          {error}
        </p>
      )}
    </div>
  );
}
