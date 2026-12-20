import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, HelpCircle, Minus, X } from 'lucide-react';
import { CONDITION_LABELS, type DiffStatus, type ItemDiffRow } from '../../../shared/diff';
import type { PhotoReference } from '../../../shared/itemState';
import { StatusIndicator } from './StatusIndicator';

function ChangeLabel({ status, delta }: { status: DiffStatus; delta: number | null }) {
  switch (status) {
    case 'DEGRADED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#B3261E] tabular-nums whitespace-nowrap">
          <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Degraded ({delta})</span>
        </span>
      );
    case 'IMPROVED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#1B7F4C] tabular-nums whitespace-nowrap">
          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Improved (+{delta})</span>
        </span>
      );
    case 'UNCHANGED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#5B6677] tabular-nums whitespace-nowrap">
          <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Unchanged</span>
        </span>
      );
    case 'NOT_ASSESSED':
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[#B26A00] whitespace-nowrap">
          <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Not assessed</span>
        </span>
      );
  }
}

function PhotoThumbnails({
  flatId,
  photos,
  fallbackCount,
  labelPrefix,
  onPreview,
}: {
  flatId?: string;
  photos?: PhotoReference[];
  fallbackCount?: number;
  labelPrefix: string;
  onPreview: (url: string, meta?: string) => void;
}) {
  const renderable =
    photos?.filter((p) => Boolean(p.imageUrl || flatId)) ?? [];

  if (renderable.length > 0) {
    return (
      <div className="mt-2 space-y-1">
        <div className="flex flex-wrap gap-1.5">
          {renderable.slice(0, 3).map((p, idx) => {
            const src =
              p.imageUrl ||
              `/api/flats/${encodeURIComponent(flatId || '')}/photos/${encodeURIComponent(p.uploadId)}`;
            const shaMeta = `SHA-256: ${p.sha256.slice(0, 16)}… (${(p.bytes / 1024).toFixed(1)} KB)`;
            return (
              <button
                key={p.uploadId}
                type="button"
                onClick={() => onPreview(src, shaMeta)}
                aria-label={`Preview ${labelPrefix} photo ${idx + 1}`}
                className="overflow-hidden rounded-[4px] border border-[#D8DEE8] bg-[#F5F7FA] hover:border-[#1F4E79]"
              >
                <img
                  src={src}
                  alt={`${labelPrefix} evidence ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="h-11 w-14 object-cover"
                />
              </button>
            );
          })}
          {renderable.length > 3 && (
            <span className="self-center text-[11px] text-[#5B6677] tabular-nums">
              +{renderable.length - 3} more
            </span>
          )}
        </div>
        <div className="font-mono text-[10px] text-[#5B6677] tabular-nums">
          SHA-256 {renderable[0].sha256.slice(0, 12)}…
        </div>
      </div>
    );
  }

  if (typeof fallbackCount === 'number' && fallbackCount > 0) {
    return (
      <div className="mt-1 text-[11px] text-[#5B6677] tabular-nums">
        {fallbackCount} SHA-256 photo{fallbackCount === 1 ? '' : 's'} verified
      </div>
    );
  }

  return null;
}

export function DiffTable({
  rows,
  flatId,
  photosByItemId,
}: {
  rows: ItemDiffRow[];
  flatId?: string;
  photosByItemId?: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }>;
}) {
  const [lightbox, setLightbox] = useState<{ url: string; meta?: string } | null>(null);
  const handlePreview = (url: string, meta?: string) => setLightbox({ url, meta });

  if (rows.length === 0) {
    return (
      <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-8 text-center text-sm text-[#5B6677]">
        No inspection items recorded yet.
      </div>
    );
  }

  return (
    <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] overflow-hidden">
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#D8DEE8] bg-[#F5F7FA] text-xs font-semibold text-[#5B6677]">
              <th className="px-5 py-3.5">Room &amp; Item</th>
              <th className="px-5 py-3.5">Move-in condition</th>
              <th className="px-5 py-3.5">Move-out condition</th>
              <th className="px-5 py-3.5">Change</th>
              <th className="px-5 py-3.5">Attestation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8DEE8]">
            {rows.map((row) => {
              const itemPhotos = photosByItemId?.[row.itemId];
              return (
                <tr key={row.itemId} className="align-top">
                  <td className="px-5 py-4">
                    <div className="font-medium text-[#1A2233]">{row.label}</div>
                    <div className="mt-0.5 text-xs text-[#5B6677]">{row.room}</div>
                  </td>
                  <td className="px-5 py-4 tabular-nums">
                    <div className="font-medium text-[#1A2233]">
                      {CONDITION_LABELS[row.moveIn.condition]} ({row.moveIn.condition}/5)
                    </div>
                    {row.moveIn.notes && (
                      <div className="mt-0.5 text-xs text-[#5B6677] max-w-[28ch]">
                        {row.moveIn.notes}
                      </div>
                    )}
                    <PhotoThumbnails
                      flatId={flatId}
                      photos={itemPhotos?.moveIn}
                      fallbackCount={row.moveIn.photosCount}
                      labelPrefix={`${row.label} move-in`}
                      onPreview={handlePreview}
                    />
                  </td>
                  <td className="px-5 py-4 tabular-nums">
                    {row.moveOut ? (
                      <>
                        <div className="font-medium text-[#1A2233]">
                          {CONDITION_LABELS[row.moveOut.condition]} ({row.moveOut.condition}/5)
                        </div>
                        {row.moveOut.notes && (
                          <div className="mt-0.5 text-xs text-[#5B6677] max-w-[28ch]">
                            {row.moveOut.notes}
                          </div>
                        )}
                        <PhotoThumbnails
                          flatId={flatId}
                          photos={itemPhotos?.moveOut}
                          fallbackCount={row.moveOut.photosCount}
                          labelPrefix={`${row.label} move-out`}
                          onPreview={handlePreview}
                        />
                      </>
                    ) : (
                      <span className="text-[#5B6677]">Not assessed</span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <ChangeLabel status={row.status} delta={row.delta} />
                  </td>
                  <td className="px-5 py-4">
                    {row.hasDispute ? (
                      <div className="space-y-1">
                        <StatusIndicator variant="disputed" />
                        {row.moveIn.disputeComment && (
                          <p className="text-xs text-[#B3261E] max-w-[26ch]">
                            Move-in: {row.moveIn.disputeComment}
                          </p>
                        )}
                        {row.moveOut?.disputeComment && (
                          <p className="text-xs text-[#B3261E] max-w-[26ch]">
                            Move-out: {row.moveOut.disputeComment}
                          </p>
                        )}
                      </div>
                    ) : row.moveOut ? (
                      <StatusIndicator variant="attested" />
                    ) : (
                      <StatusIndicator variant="pending" label="Awaiting move-out" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-[#D8DEE8] md:hidden" aria-label="Move-in to move-out condition diff">
        {rows.map((row) => {
          const itemPhotos = photosByItemId?.[row.itemId];
          return (
            <li key={row.itemId} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#1A2233]">{row.label}</div>
                  <div className="text-xs text-[#5B6677]">{row.room}</div>
                </div>
                <ChangeLabel status={row.status} delta={row.delta} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div>
                  <div className="text-[#5B6677]">Move-in</div>
                  <div className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                    {CONDITION_LABELS[row.moveIn.condition]} ({row.moveIn.condition}/5)
                  </div>
                  {row.moveIn.notes && <p className="mt-1 text-[#5B6677]">{row.moveIn.notes}</p>}
                  <PhotoThumbnails
                    flatId={flatId}
                    photos={itemPhotos?.moveIn}
                    fallbackCount={row.moveIn.photosCount}
                    labelPrefix={`${row.label} move-in`}
                    onPreview={handlePreview}
                  />
                </div>
                <div>
                  <div className="text-[#5B6677]">Move-out</div>
                  <div className="mt-0.5 font-medium text-[#1A2233] tabular-nums">
                    {row.moveOut
                      ? `${CONDITION_LABELS[row.moveOut.condition]} (${row.moveOut.condition}/5)`
                      : 'Not assessed'}
                  </div>
                  {row.moveOut?.notes && <p className="mt-1 text-[#5B6677]">{row.moveOut.notes}</p>}
                  {row.moveOut && (
                    <PhotoThumbnails
                      flatId={flatId}
                      photos={itemPhotos?.moveOut}
                      fallbackCount={row.moveOut.photosCount}
                      labelPrefix={`${row.label} move-out`}
                      onPreview={handlePreview}
                    />
                  )}
                </div>
              </div>

              <div className="pt-1 space-y-1">
                {row.hasDispute ? (
                  <>
                    <StatusIndicator variant="disputed" />
                    {row.moveIn.disputeComment && (
                      <p className="text-xs text-[#B3261E]">Move-in: {row.moveIn.disputeComment}</p>
                    )}
                    {row.moveOut?.disputeComment && (
                      <p className="text-xs text-[#B3261E]">Move-out: {row.moveOut.disputeComment}</p>
                    )}
                  </>
                ) : row.moveOut ? (
                  <StatusIndicator variant="attested" />
                ) : (
                  <StatusIndicator variant="pending" label="Awaiting move-out" />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Evidence photo preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A2233]/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-[8px] bg-[#FFFFFF] p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Close photo preview"
              className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#1A2233]/80 text-[#FFFFFF] hover:bg-[#1A2233]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <img
              src={lightbox.url}
              alt="Inspection evidence"
              referrerPolicy="no-referrer"
              className="max-h-[78vh] w-auto rounded-[6px] object-contain"
            />
            {lightbox.meta && (
              <div className="px-2 pt-2 pb-1 font-mono text-xs text-[#5B6677]">
                {lightbox.meta}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
