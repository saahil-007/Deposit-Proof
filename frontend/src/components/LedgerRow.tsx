import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import type { LedgerEntryDto } from '../api/client';

export function LedgerRow({ entry }: { entry: LedgerEntryDto }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(entry.hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-3.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-semibold text-[#1F4E79] tabular-nums">#{entry.seq}</span>
          <span className="font-mono font-semibold text-[#1A2233]">{entry.type}</span>
          {entry.phase && (
            <span className="rounded border border-[#D8DEE8] bg-[#F5F7FA] px-1.5 py-0.5 font-mono text-[11px] text-[#5B6677]">
              {entry.phase}
            </span>
          )}
          <span className="text-[#5B6677]">
            by <span className="capitalize font-medium text-[#1A2233]">{entry.actorRole}</span>
          </span>
          <span className="text-[#5B6677] tabular-nums">
            · {new Date(entry.createdAt).toLocaleString('en-IN')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-[#5B6677]">
            {entry.hash.slice(0, 10)}…{entry.hash.slice(-6)}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy hash for entry #${entry.seq}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:bg-[#F5F7FA] hover:text-[#1A2233]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#1B7F4C]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#1F4E79] hover:bg-[#F5F7FA]"
          >
            <span>Payload</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-3 font-mono text-[11px] text-[#1A2233] space-y-1.5">
          <div className="text-[#5B6677] break-all">prevHash: {entry.prevHash}</div>
          <div className="text-[#5B6677] break-all">hash: {entry.hash}</div>
          <pre className="overflow-x-auto whitespace-pre-wrap text-[#1A2233]">
            {JSON.stringify(entry.payload, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
