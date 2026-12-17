import { useEffect } from 'react';
import { Lock } from 'lucide-react';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A2233]/50 px-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 shadow-lg">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-[#EEF4FA] text-[#1F4E79]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="confirm-dialog-title" className="text-lg font-semibold text-[#1A2233]">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5B6677]">{description}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="inline-flex min-h-[42px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C] disabled:opacity-60"
          >
            {loading ? 'Approving…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
