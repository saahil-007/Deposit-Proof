import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { ApiClientError, apiFetch, type UploadedPhotoDto } from '../api/client';

const MAX_PHOTOS = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function PhotoPicker({
  flatId,
  photos,
  onChange,
  disabled = false,
}: {
  flatId: string;
  photos: UploadedPhotoDto[];
  onChange: (next: UploadedPhotoDto[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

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

  const handleRemove = (uploadId: string) => {
    onChange(photos.filter((p) => p.uploadId !== uploadId));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-[#1A2233]">
          Photos ({photos.length}/{MAX_PHOTOS})
        </span>
        <span className="text-xs text-[#5B6677]">JPEG, PNG, WebP · max 5 MB each</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        multiple
        disabled={disabled || uploading || photos.length >= MAX_PHOTOS}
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
                className="h-28 w-full object-cover"
              />
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px] bg-[#FFFFFF] border-t border-[#D8DEE8]">
                <span className="font-mono text-[#5B6677] truncate">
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

      {photos.length < MAX_PHOTOS && (
        <label
          htmlFor={`photo-picker-${flatId}`}
          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[6px] border border-dashed border-[#1F4E79]/50 bg-[#F5F7FA] px-4 py-2 text-sm font-medium text-[#1F4E79] transition-colors hover:bg-[#EEF4FA] ${
            disabled || uploading ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Hashing & uploading…</span>
            </>
          ) : (
            <>
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{photos.length === 0 ? 'Add photo evidence' : 'Add another photo'}</span>
            </>
          )}
        </label>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B3261E]">
          {error}
        </p>
      )}
    </div>
  );
}
