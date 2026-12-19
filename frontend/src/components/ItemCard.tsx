import { useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Edit3, X } from 'lucide-react';
import { CONDITION_LABELS } from '../../../shared/diff';
import type { DerivedItemState } from '../../../shared/itemState';
import { StatusChip } from './StatusChip';

export function ItemCard({
  flatId,
  item,
  currentUserId,
  phaseOpen,
  attestingSeq,
  onAttest,
  onDispute,
  onCorrect,
}: {
  flatId: string;
  item: DerivedItemState;
  currentUserId: string;
  phaseOpen: boolean;
  attestingSeq: number | null;
  onAttest: (item: DerivedItemState) => void;
  onDispute: (item: DerivedItemState, comment: string) => Promise<void>;
  onCorrect: (item: DerivedItemState) => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeComment, setDisputeComment] = useState('');
  const [disputeError, setDisputeError] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const isAuthor = item.authorId === currentUserId;
  const canReview = phaseOpen && !isAuthor && item.attestation === 'PENDING';
  const canCorrect = phaseOpen && isAuthor && item.attestation === 'DISPUTED';
  const isBusy = attestingSeq === item.seq;
  const isAnyAttesting = attestingSeq !== null;

  const handleDisputeSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = disputeComment.trim();
    if (!trimmed) {
      setDisputeError('Describe what differs or needs correction.');
      return;
    }
    setDisputeError('');
    await onDispute(item, trimmed);
    setDisputeOpen(false);
    setDisputeComment('');
  };

  return (
    <article className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-[#5B6677]">
            {item.room}
          </div>
          <h3 className="mt-0.5 text-base font-semibold text-[#1A2233]">{item.label}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] px-2.5 py-1 text-xs font-semibold text-[#1A2233] tabular-nums">
            {CONDITION_LABELS[item.condition]} ({item.condition}/5)
          </span>
          <StatusChip variant={item.attestation} />
        </div>
      </div>

      {item.notes && <p className="mt-3 text-sm leading-relaxed text-[#1A2233]">{item.notes}</p>}

      {item.photos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2.5">
          {item.photos.map((photo, idx) => {
            const src = `/api/flats/${encodeURIComponent(flatId)}/photos/${encodeURIComponent(photo.uploadId)}`;
            return (
              <button
                key={photo.uploadId}
                type="button"
                onClick={() => setLightboxUrl(src)}
                aria-label={`Inspect photo ${idx + 1} for ${item.label}`}
                className="overflow-hidden rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
              >
                <img
                  src={src}
                  alt={`${item.label} photo ${idx + 1}`}
                  className="h-20 w-24 object-cover"
                />
              </button>
            );
          })}
        </div>
      )}

      {item.attestation === 'DISPUTED' && item.disputeComment && (
        <div className="mt-3 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#B3261E]">
          <span className="font-semibold">Dispute note: </span>
          <span>{item.disputeComment}</span>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#D8DEE8] pt-3 text-xs text-[#5B6677]">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Recorded by{' '}
            <strong className="font-medium text-[#1A2233]">
              {isAuthor ? 'You' : item.authorRole}
            </strong>
          </span>
          {item.revisionCount > 1 && (
            <span className="font-mono text-[11px] text-[#5B6677]">
              · Rev {item.revisionCount}
            </span>
          )}
          <button
            type="button"
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#1F4E79] hover:underline"
          >
            <span>#{item.seq}</span>
            {detailsOpen ? (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReview && !disputeOpen && (
            <>
              <button
                type="button"
                aria-label={`Attest ${item.label}`}
                disabled={isAnyAttesting}
                onClick={() => onAttest(item)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-[6px] bg-[#1B7F4C] px-3.5 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#15653C] disabled:opacity-60"
              >
                {isBusy ? 'Saving…' : 'Attest'}
              </button>
              <button
                type="button"
                aria-label={`Dispute ${item.label}`}
                disabled={isAnyAttesting}
                onClick={() => setDisputeOpen(true)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-[6px] border border-[#B3261E]/40 bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#B3261E] hover:bg-[#FDF2F2] disabled:opacity-60"
              >
                Dispute…
              </button>
            </>
          )}

          {canCorrect && (
            <button
              type="button"
              aria-label={`Append correction for ${item.label}`}
              onClick={() => onCorrect(item)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[6px] bg-[#1F4E79] px-3.5 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#173B5C]"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Append correction</span>
            </button>
          )}
        </div>
      </div>

      {detailsOpen && (
        <div className="mt-3 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-3 font-mono text-[11px] text-[#5B6677] space-y-1">
          <div>
            Entry #{item.seq} · {new Date(item.createdAt).toLocaleString('en-IN')}
          </div>
          <div className="break-all">SHA-256: {item.hash}</div>
          {item.supersedesSeq !== null && <div>Supersedes entry #{item.supersedesSeq}</div>}
          {item.photos.map((p, i) => (
            <div key={p.uploadId} className="break-all">
              Photo {i + 1} SHA-256: {p.sha256}
            </div>
          ))}
        </div>
      )}

      {disputeOpen && (
        <form
          onSubmit={handleDisputeSubmit}
          className="mt-3 space-y-2.5 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-3.5"
        >
          <label
            htmlFor={`dispute-note-${item.seq}`}
            className="block text-xs font-medium text-[#1A2233]"
          >
            Reason for dispute (required)
          </label>
          <textarea
            id={`dispute-note-${item.seq}`}
            rows={2}
            value={disputeComment}
            onChange={(e) => {
              setDisputeComment(e.target.value);
              if (disputeError) setDisputeError('');
            }}
            placeholder="Explain what differs from your inspection…"
            className="w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3 py-2 text-xs text-[#1A2233] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E79]"
          />
          {disputeError && <p className="text-xs font-medium text-[#B3261E]">{disputeError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDisputeOpen(false);
                setDisputeError('');
              }}
              className="inline-flex min-h-[36px] items-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex min-h-[36px] items-center rounded-[6px] bg-[#B3261E] px-3.5 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#931E18] disabled:opacity-60"
            >
              {isBusy ? 'Submitting…' : 'Submit dispute'}
            </button>
          </div>
        </form>
      )}

      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photo preview for ${item.label}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A2233]/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-[8px] bg-[#FFFFFF] p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close photo preview"
              className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#1A2233]/80 text-[#FFFFFF] hover:bg-[#1A2233]"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxUrl}
              alt={item.label}
              className="max-h-[82vh] w-auto rounded-[6px] object-contain"
            />
          </div>
        </div>
      )}
    </article>
  );
}
