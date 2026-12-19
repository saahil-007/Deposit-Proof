import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Lock, Plus, ShieldCheck } from 'lucide-react';
import {
  ApiClientError,
  apiFetch,
  type FlatDiffResponseDto,
  type FlatDto,
  type PhaseItemsResponseDto,
  type UploadedPhotoDto,
} from '../api/client';
import { AnalyticsConclusionPanel } from '../components/AnalyticsConclusionPanel';
import { ConditionRating } from '../components/ConditionRating';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ItemCard } from '../components/ItemCard';
import { PhotoPicker } from '../components/PhotoPicker';
import { SiteFooter } from '../components/SiteFooter';
import { SiteHeader } from '../components/SiteHeader';
import { FlatStatusChip } from '../components/StatusChip';
import { useAuth } from '../context/AuthContext';
import {
  CONDITION_LABELS,
  computeInspectionAnalytics,
  diffPhases,
  type ConditionScore,
} from '../../../shared/diff';
import { EVIDENCE_FIXTURES, type EvidencePoolImage } from '../../../shared/evidencePool';
import { phaseFromParam, type DerivedItemState } from '../../../shared/itemState';

const ROOM_PRESETS = ['Living Room', 'Kitchen', 'Bedroom', 'Bathroom', 'Balcony', 'Entry & Doors'];

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function InspectionPage() {
  const { id = '', phase: rawPhase = 'move-in' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const phaseEnum = phaseFromParam(rawPhase) ?? 'MOVE_IN';
  const phaseSlug = phaseEnum === 'MOVE_IN' ? 'move-in' : 'move-out';

  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'DISPUTED' | 'ATTESTED'>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    itemId?: string;
    supersedesSeq?: number;
    moveInBaseline?: DerivedItemState;
  } | null>(null);

  const [room, setRoom] = useState('Living Room');
  const [label, setLabel] = useState('');
  const [condition, setCondition] = useState<ConditionScore>(4);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<UploadedPhotoDto[]>([]);
  const [autoApplySample, setAutoApplySample] = useState(true);
  const [draftIdempotencyKey, setDraftIdempotencyKey] = useState(() => makeUuid());
  const [formError, setFormError] = useState('');
  const [submittingForm, setSubmittingForm] = useState(false);

  const [attestingSeq, setAttestingSeq] = useState<number | null>(null);
  const [actionError, setActionError] = useState('');
  const [lockDialogOpen, setLockDialogOpen] = useState(false);
  const [locking, setLocking] = useState(false);
  const [startingMoveOut, setStartingMoveOut] = useState(false);

  const flatQuery = useQuery({
    queryKey: ['flats', 'detail', id],
    queryFn: async () => {
      const res = await apiFetch<{ flat: FlatDto }>(`/api/flats/${encodeURIComponent(id)}`);
      return res.data.flat;
    },
    enabled: id.length > 0,
  });

  const itemsQuery = useQuery({
    queryKey: ['flats', 'items', id, phaseSlug],
    queryFn: async () => {
      const res = await apiFetch<PhaseItemsResponseDto>(
        `/api/flats/${encodeURIComponent(id)}/items?phase=${phaseSlug}`,
      );
      return res.data;
    },
    enabled: id.length > 0,
  });

  const diffQuery = useQuery({
    queryKey: ['flats', 'diff', id],
    queryFn: async () => {
      const res = await apiFetch<FlatDiffResponseDto>(`/api/flats/${encodeURIComponent(id)}/diff`);
      return res.data;
    },
    enabled: id.length > 0 && phaseEnum === 'MOVE_OUT',
  });

  const flat = flatQuery.data;
  const phaseData = itemsQuery.data;
  const items = phaseData?.items ?? [];
  const unassessedMoveInItems = phaseData?.unassessedMoveInItems ?? [];

  const liveAnalytics = useMemo(() => {
    if (!flat) return null;
    if (phaseEnum === 'MOVE_IN') {
      return computeInspectionAnalytics(diffPhases(items, []), flat.depositAmountPaise, {
        mode: 'MOVE_IN_PREVIEW',
      });
    }
    return diffQuery.data?.analytics ?? null;
  }, [flat, phaseEnum, items, diffQuery.data]);

  const phaseOpen =
    (phaseEnum === 'MOVE_IN' && flat?.status === 'MOVE_IN_OPEN') ||
    (phaseEnum === 'MOVE_OUT' && flat?.status === 'MOVE_OUT_OPEN');

  const phaseLocked =
    (phaseEnum === 'MOVE_IN' &&
      (flat?.status === 'MOVE_IN_LOCKED' ||
        flat?.status === 'MOVE_OUT_OPEN' ||
        flat?.status === 'MOVE_OUT_LOCKED' ||
        flat?.status === 'CLOSED')) ||
    (phaseEnum === 'MOVE_OUT' &&
      (flat?.status === 'MOVE_OUT_LOCKED' || flat?.status === 'CLOSED'));

  const reviewedCount = (phaseData?.attested ?? 0) + (phaseData?.disputed ?? 0);
  const totalCount = phaseData?.total ?? 0;
  const progressPct = totalCount > 0 ? Math.round((reviewedCount / totalCount) * 100) : 0;

  const myUserId = user?.id ?? '';
  const approvals =
    phaseEnum === 'MOVE_IN' ? flat?.lockApprovals.moveIn ?? [] : flat?.lockApprovals.moveOut ?? [];
  const iApprovedLock = approvals.includes(myUserId);

  const filteredItems = items.filter((item) =>
    filterStatus === 'ALL' ? true : item.attestation === filterStatus,
  );

  const openNewMoveInForm = () => {
    setEditingTarget(null);
    setRoom('Living Room');
    setLabel('');
    setCondition(4);
    setNotes('');
    setPhotos([]);
    setAutoApplySample(true);
    setDraftIdempotencyKey(makeUuid());
    setFormError('');
    setFormOpen(true);
  };

  const openCorrectionForm = (item: DerivedItemState) => {
    setEditingTarget({ itemId: item.itemId, supersedesSeq: item.seq });
    setRoom(item.room);
    setLabel(item.label);
    setCondition(item.condition);
    setNotes(item.notes);
    setPhotos(item.photos);
    setAutoApplySample(true);
    setDraftIdempotencyKey(makeUuid());
    setFormError('');
    setFormOpen(true);
    window.scrollTo({ top: 0 });
  };

  const openReassessMoveOutForm = (moveInItem: DerivedItemState) => {
    setEditingTarget({ itemId: moveInItem.itemId, moveInBaseline: moveInItem });
    setRoom(moveInItem.room);
    setLabel(moveInItem.label);
    setCondition(moveInItem.condition);
    setNotes('');
    setPhotos([]);
    setAutoApplySample(true);
    setDraftIdempotencyKey(makeUuid());
    setFormError('');
    setFormOpen(true);
    window.scrollTo({ top: 0 });
  };

  const handleSelectPoolSample = (sample: EvidencePoolImage) => {
    if (!autoApplySample) return;
    if (phaseEnum === 'MOVE_IN' && !editingTarget?.itemId) {
      if (!label.trim() || EVIDENCE_FIXTURES.some((f) => f.defaultLabel === label.trim())) {
        setRoom(sample.room);
        setLabel(sample.defaultLabel);
      }
    }
    setCondition(sample.suggestedCondition);
    setNotes(sample.suggestedNotes);
  };

  const handleItemSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError('');

    const cleanRoom = room.trim();
    const cleanLabel = label.trim();
    if (!cleanRoom || !cleanLabel) {
      setFormError('Room and item name are required.');
      return;
    }

    setSubmittingForm(true);
    try {
      await apiFetch(`/api/flats/${encodeURIComponent(id)}/entries`, {
        method: 'POST',
        idempotencyKey: draftIdempotencyKey,
        body: JSON.stringify({
          type: 'ITEM_RECORDED',
          phase: phaseEnum,
          ...(editingTarget?.itemId ? { itemId: editingTarget.itemId } : {}),
          ...(editingTarget?.supersedesSeq ? { supersedesSeq: editingTarget.supersedesSeq } : {}),
          room: cleanRoom,
          label: cleanLabel,
          condition,
          notes: notes.trim(),
          photos,
        }),
      });

      const submittedItemId = editingTarget?.itemId;
      if (phaseEnum === 'MOVE_OUT' && submittedItemId) {
        const cacheKey = ['flats', 'items', id, phaseSlug] as const;
        const previous = queryClient.getQueryData<PhaseItemsResponseDto>(cacheKey);
        if (previous) {
          queryClient.setQueryData<PhaseItemsResponseDto>(cacheKey, {
            ...previous,
            unassessedMoveInItems: (previous.unassessedMoveInItems ?? []).filter(
              (m) => m.itemId !== submittedItemId,
            ),
          });
        }
      }

      setFormOpen(false);
      setEditingTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['flats', 'items', id, phaseSlug] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'diff', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'list'] }),
      ]);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Failed to append item entry.');
      }
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleAttest = async (item: DerivedItemState) => {
    setActionError('');
    setAttestingSeq(item.seq);
    const cacheKey = ['flats', 'items', id, phaseSlug] as const;
    const previous = queryClient.getQueryData<PhaseItemsResponseDto>(cacheKey);

    if (previous) {
      const updatedItems = previous.items.map((it) =>
        it.seq === item.seq ? { ...it, attestation: 'ATTESTED' as const } : it,
      );
      queryClient.setQueryData<PhaseItemsResponseDto>(cacheKey, {
        ...previous,
        items: updatedItems,
        pending: Math.max(0, previous.pending - 1),
        attested: previous.attested + 1,
        pendingItems: previous.pendingItems.filter((p) => p.seq !== item.seq),
      });
    }

    try {
      await apiFetch(`/api/flats/${encodeURIComponent(id)}/entries`, {
        method: 'POST',
        idempotencyKey: makeUuid(),
        body: JSON.stringify({
          type: 'ATTESTATION',
          phase: phaseEnum,
          targetSeq: item.seq,
          decision: 'ATTESTED',
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cacheKey }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'diff', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] }),
      ]);
    } catch (err) {
      if (previous) {
        queryClient.setQueryData(cacheKey, previous);
      }
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to attest entry.');
    } finally {
      setAttestingSeq(null);
    }
  };

  const handleDispute = async (item: DerivedItemState, comment: string) => {
    setActionError('');
    setAttestingSeq(item.seq);
    try {
      await apiFetch(`/api/flats/${encodeURIComponent(id)}/entries`, {
        method: 'POST',
        idempotencyKey: makeUuid(),
        body: JSON.stringify({
          type: 'ATTESTATION',
          phase: phaseEnum,
          targetSeq: item.seq,
          decision: 'DISPUTED',
          comment,
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['flats', 'items', id, phaseSlug] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'diff', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] }),
      ]);
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to submit dispute.');
    } finally {
      setAttestingSeq(null);
    }
  };

  const handleApproveLock = async () => {
    setActionError('');
    setLocking(true);
    try {
      await apiFetch(`/api/flats/${encodeURIComponent(id)}/phases/${phaseSlug}/approve-lock`, {
        method: 'POST',
      });
      setLockDialogOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'items', id, phaseSlug] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'diff', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'list'] }),
      ]);
    } catch (err) {
      setLockDialogOpen(false);
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to approve lock.');
    } finally {
      setLocking(false);
    }
  };

  const handleStartMoveOut = async () => {
    setActionError('');
    setStartingMoveOut(true);
    try {
      await apiFetch(`/api/flats/${encodeURIComponent(id)}/phases/move-out/start`, {
        method: 'POST',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['flats', 'detail', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'diff', id] }),
        queryClient.invalidateQueries({ queryKey: ['flats', 'list'] }),
      ]);
      navigate(`/flats/${id}/inspection/move-out`);
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to start move-out.');
    } finally {
      setStartingMoveOut(false);
    }
  };

  const baselineDelta = editingTarget?.moveInBaseline
    ? condition - editingTarget.moveInBaseline.condition
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1A2233]">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-[1040px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/flats/${id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1F4E79] no-underline hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to flat overview</span>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to={`/flats/${id}/inspection/move-in`}
              className={`rounded-[6px] border px-3 py-1.5 text-xs font-medium no-underline whitespace-nowrap shrink-0 ${
                phaseEnum === 'MOVE_IN'
                  ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79]'
                  : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:text-[#1A2233]'
              }`}
            >
              Move-in
            </Link>
            <Link
              to={`/flats/${id}/inspection/move-out`}
              className={`rounded-[6px] border px-3 py-1.5 text-xs font-medium no-underline whitespace-nowrap shrink-0 ${
                phaseEnum === 'MOVE_OUT'
                  ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79]'
                  : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:text-[#1A2233]'
              }`}
            >
              Move-out
            </Link>
            <Link
              to={`/flats/${id}/ledger`}
              className="inline-flex items-center gap-1 rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1A2233] no-underline hover:bg-[#F5F7FA] whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#1F4E79]" aria-hidden="true" />
              <span>Ledger</span>
            </Link>
          </div>
        </div>

        {flatQuery.isLoading || itemsQuery.isLoading ? (
          <div className="mt-4 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6 space-y-4">
            <div className="h-6 w-56 rounded bg-[#D8DEE8]/70 animate-pulse" />
            <div className="h-4 w-full rounded bg-[#F5F7FA] animate-pulse" />
          </div>
        ) : !flat ? (
          <div className="mt-4 rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-8 text-center">
            <h1 className="text-xl font-semibold text-[#1A2233]">Flat not found</h1>
          </div>
        ) : (
          <div className="mt-4 space-y-6">
            {/* Phase Header + Review Progress */}
            <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#1A2233]">
                    {flat.title} — {phaseEnum === 'MOVE_IN' ? 'Move-in' : 'Move-out'} inspection
                  </h1>
                  <p className="mt-1 text-sm text-[#5B6677]">
                    {phaseEnum === 'MOVE_IN'
                      ? 'Record each room fixture with photos from the 72-image pool or camera. Every rating & photo updates your live baseline.'
                      : 'Re-assess move-in fixtures with matching after photos. Every change cascades into the live diff score & settlement conclusion.'}
                  </p>
                </div>
                <FlatStatusChip status={flat.status} />
              </div>

              <div className="mt-5">
                <div className="flex items-center justify-between text-xs font-medium text-[#5B6677] tabular-nums">
                  <span>
                    Review progress: {reviewedCount} / {totalCount} items reviewed
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full border border-[#D8DEE8] bg-[#F5F7FA]">
                  <div
                    className="h-full bg-[#1B7F4C] transition-[width] duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {phaseOpen && phaseEnum === 'MOVE_IN' && !formOpen && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#D8DEE8] pt-4">
                  <button
                    type="button"
                    onClick={openNewMoveInForm}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add room item</span>
                  </button>
                  <span className="text-xs text-[#5B6677]">
                    Pick any of the 30+ real room photos or 7 after-variants to test scenarios.
                  </span>
                </div>
              )}

              {phaseEnum === 'MOVE_IN' && flat.status === 'MOVE_IN_LOCKED' && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#1B7F4C]/30 bg-[#EEF8F3] p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#1B7F4C]">
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Move-in inspection is locked by both parties.</span>
                  </div>
                  <button
                    type="button"
                    disabled={startingMoveOut}
                    onClick={handleStartMoveOut}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C] disabled:opacity-60"
                  >
                    {startingMoveOut ? 'Starting move-out…' : 'Start move-out inspection'}
                  </button>
                </div>
              )}

              {phaseLocked && flat.status !== 'MOVE_IN_LOCKED' && (
                <div className="mt-5 flex items-center gap-2 rounded-[6px] border border-[#1B7F4C]/30 bg-[#EEF8F3] p-4 text-sm font-medium text-[#1B7F4C]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    This {phaseEnum === 'MOVE_IN' ? 'move-in' : 'move-out'} phase is permanently
                    locked.
                  </span>
                </div>
              )}
            </section>

            {/* Live Cascading Score, Impact & Conclusion Panel */}
            {liveAnalytics && (
              <AnalyticsConclusionPanel
                analytics={liveAnalytics}
                depositAmountPaise={flat.depositAmountPaise}
                titlePrefix={phaseEnum === 'MOVE_IN' ? 'Live baseline score' : 'Live handover projection'}
              />
            )}

            {actionError && (
              <div
                role="alert"
                className="rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-4 py-3 text-sm text-[#B3261E]"
              >
                {actionError}
              </div>
            )}

            {/* Add / Re-assess / Supersede Form */}
            {formOpen && phaseOpen && (
              <section className="rounded-[8px] border border-[#1F4E79]/40 bg-[#FFFFFF] p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-[#1A2233]">
                    {editingTarget?.supersedesSeq
                      ? `Append correction (supersedes #${editingTarget.supersedesSeq})`
                      : editingTarget?.moveInBaseline
                        ? `Re-assess: ${editingTarget.moveInBaseline.label}`
                        : 'Record move-in item'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="text-xs font-medium text-[#5B6677] hover:text-[#1A2233]"
                  >
                    Cancel
                  </button>
                </div>

                {editingTarget?.moveInBaseline && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-3 text-xs text-[#5B6677]">
                    <div>
                      <span className="font-semibold text-[#1A2233]">Move-in baseline: </span>
                      {CONDITION_LABELS[editingTarget.moveInBaseline.condition]} (
                      {editingTarget.moveInBaseline.condition}/5)
                      {editingTarget.moveInBaseline.notes
                        ? ` — "${editingTarget.moveInBaseline.notes}"`
                        : ''}
                    </div>
                    {baselineDelta !== null && (
                      <span
                        className={`font-semibold tabular-nums ${
                          baselineDelta < 0
                            ? 'text-[#B3261E]'
                            : baselineDelta > 0
                              ? 'text-[#1B7F4C]'
                              : 'text-[#1A2233]'
                        }`}
                      >
                        Selected delta: {baselineDelta > 0 ? `+${baselineDelta}` : baselineDelta} (
                        {baselineDelta < 0
                          ? 'Degraded'
                          : baselineDelta > 0
                            ? 'Improved'
                            : 'Unchanged'}
                        )
                      </span>
                    )}
                  </div>
                )}

                {formError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-[6px] border border-[#B3261E]/30 bg-[#FDF2F2] px-3.5 py-2.5 text-sm text-[#B3261E]"
                  >
                    {formError}
                  </div>
                )}

                <form onSubmit={handleItemSubmit} className="mt-5 space-y-5">
                  {phaseEnum === 'MOVE_IN' && !editingTarget?.itemId && (
                    <div>
                      <div className="mb-2 text-xs font-medium text-[#5B6677]">
                        Quick fixture preset (optional)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {EVIDENCE_FIXTURES.map((fix) => (
                          <button
                            key={fix.key}
                            type="button"
                            onClick={() => {
                              setRoom(fix.room);
                              setLabel(fix.defaultLabel);
                            }}
                            className={`min-h-[32px] rounded-[6px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                              room === fix.room && label === fix.defaultLabel
                                ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79]'
                                : 'border-[#D8DEE8] bg-[#F5F7FA] text-[#1A2233] hover:border-[#1F4E79]'
                            }`}
                          >
                            {fix.room}: {fix.shortTitle}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="item-room" className="block text-sm font-medium text-[#1A2233]">
                        Room
                      </label>
                      <input
                        id="item-room"
                        type="text"
                        list="room-presets"
                        value={room}
                        readOnly={Boolean(editingTarget?.moveInBaseline)}
                        onChange={(e) => setRoom(e.target.value)}
                        className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] read-only:bg-[#F5F7FA]"
                      />
                      <datalist id="room-presets">
                        {ROOM_PRESETS.map((preset) => (
                          <option key={preset} value={preset} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label
                        htmlFor="item-label"
                        className="block text-sm font-medium text-[#1A2233]"
                      >
                        Item or fixture
                      </label>
                      <input
                        id="item-label"
                        type="text"
                        value={label}
                        readOnly={Boolean(editingTarget?.moveInBaseline)}
                        onChange={(e) => setLabel(e.target.value)}
                        placeholder="e.g. Wall paint, Ceiling fan, Geyser"
                        className="mt-1.5 min-h-[44px] w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#1A2233] read-only:bg-[#F5F7FA]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-sm font-medium text-[#1A2233]">Condition rating</div>
                    <ConditionRating value={condition} onChange={setCondition} />
                  </div>

                  <div>
                    <label htmlFor="item-notes" className="block text-sm font-medium text-[#1A2233]">
                      Condition notes
                    </label>
                    <textarea
                      id="item-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Describe scratches, working status, paint finish, or fixtures…"
                      className="mt-1.5 w-full rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#1A2233]"
                    />
                  </div>

                  <PhotoPicker
                    key={`${phaseEnum}-${editingTarget?.itemId ?? 'new'}-${editingTarget?.supersedesSeq ?? 0}`}
                    flatId={id}
                    photos={photos}
                    onChange={setPhotos}
                    phase={phaseEnum}
                    room={room}
                    label={label}
                    autoApplySample={autoApplySample}
                    onToggleAutoApply={setAutoApplySample}
                    onSelectSample={handleSelectPoolSample}
                  />

                  <div className="flex justify-end gap-3 border-t border-[#D8DEE8] pt-4">
                    <button
                      type="button"
                      onClick={() => setFormOpen(false)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-[#D8DEE8] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1A2233] hover:bg-[#F5F7FA]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingForm}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-5 py-2 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C] disabled:opacity-60"
                    >
                      {submittingForm ? 'Recording entry…' : 'Record entry'}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* Move-out: Unassessed move-in items checklist */}
            {phaseEnum === 'MOVE_OUT' && phaseOpen && unassessedMoveInItems.length > 0 && (
              <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6">
                <h2 className="text-base font-semibold text-[#1A2233]">
                  Move-in items awaiting move-out assessment ({unassessedMoveInItems.length})
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {unassessedMoveInItems.map((mItem) => (
                    <div
                      key={mItem.itemId}
                      className="flex items-center justify-between gap-3 rounded-[6px] border border-[#D8DEE8] bg-[#F5F7FA] p-3.5"
                    >
                      <div>
                        <div className="text-[11px] font-medium uppercase tracking-wider text-[#5B6677]">
                          {mItem.room}
                        </div>
                        <div className="text-sm font-semibold text-[#1A2233]">{mItem.label}</div>
                        <div className="text-xs text-[#5B6677] tabular-nums">
                          Move-in: {CONDITION_LABELS[mItem.condition]} ({mItem.condition}/5) ·{' '}
                          {mItem.photos.length} photo{mItem.photos.length === 1 ? '' : 's'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={submittingForm}
                        aria-label={`Re-assess ${mItem.label}`}
                        onClick={() => openReassessMoveOutForm(mItem)}
                        className="inline-flex min-h-[38px] items-center justify-center rounded-[6px] bg-[#1F4E79] px-3.5 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#173B5C] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Re-assess
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Recorded Items List + Filter */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#1A2233]">
                  Recorded items ({filteredItems.length})
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {(['ALL', 'PENDING', 'DISPUTED', 'ATTESTED'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFilterStatus(tab)}
                      className={`min-h-[34px] rounded-[6px] border px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                        filterStatus === tab
                          ? 'border-[#1F4E79] bg-[#EEF4FA] text-[#1F4E79]'
                          : 'border-[#D8DEE8] bg-[#FFFFFF] text-[#5B6677] hover:text-[#1A2233]'
                      }`}
                    >
                      {tab === 'ALL'
                        ? `All (${items.length})`
                        : tab === 'PENDING'
                          ? `Pending (${phaseData?.pending ?? 0})`
                          : tab === 'DISPUTED'
                            ? `Disputed (${phaseData?.disputed ?? 0})`
                            : `Attested (${phaseData?.attested ?? 0})`}
                    </button>
                  ))}
                </div>
              </div>

              {filteredItems.length === 0 ? (
                <div className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-8 text-center">
                  <p className="text-sm text-[#5B6677]">
                    {items.length === 0
                      ? phaseEnum === 'MOVE_IN'
                        ? 'No move-in items recorded yet. Start by adding the first room fixture.'
                        : 'No move-out assessments recorded yet. Select an item above to re-assess.'
                      : 'No items match the selected filter.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredItems.map((item) => (
                    <ItemCard
                      key={`${item.itemId}-${item.seq}`}
                      flatId={id}
                      item={item}
                      currentUserId={myUserId}
                      phaseOpen={phaseOpen}
                      attestingSeq={attestingSeq}
                      onAttest={handleAttest}
                      onDispute={handleDispute}
                      onCorrect={openCorrectionForm}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Dual Phase Lock Bar */}
            {phaseOpen && (
              <section className="rounded-[8px] border border-[#D8DEE8] bg-[#FFFFFF] p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-[#1A2233]">
                      {phaseEnum === 'MOVE_IN' ? 'Approve move-in lock' : 'Approve move-out lock'}
                    </h2>
                    <p className="mt-1 text-sm text-[#5B6677]">
                      {totalCount === 0
                        ? 'Record and review at least one item before locking this phase.'
                        : (phaseData?.pending ?? 0) > 0
                          ? `${phaseData?.pending} item(s) still awaiting counterparty attestation or dispute.`
                          : iApprovedLock
                            ? 'You approved the lock. Waiting for your counterparty to approve.'
                            : 'All items have been reviewed. Both parties must approve to permanently lock this phase.'}
                    </p>
                    {(phaseData?.pendingItems?.length ?? 0) > 0 && (
                      <ul className="mt-2 list-disc pl-5 text-xs text-[#B26A00]">
                        {phaseData!.pendingItems.slice(0, 5).map((p) => (
                          <li key={p.seq}>
                            {p.room} — {p.label} (#{p.seq})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={
                      totalCount === 0 ||
                      (phaseData?.pending ?? 0) > 0 ||
                      iApprovedLock ||
                      attestingSeq !== null
                    }
                    onClick={() => setLockDialogOpen(true)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[6px] bg-[#1F4E79] px-5 py-2.5 text-sm font-medium text-[#FFFFFF] hover:bg-[#173B5C] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {iApprovedLock
                        ? 'Approved · awaiting counterparty'
                        : `Approve ${phaseSlug} lock`}
                    </span>
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <ConfirmDialog
        open={lockDialogOpen}
        title={`Approve ${phaseSlug} lock?`}
        description="Once both parties approve, no further items, photos, or attestations can be recorded for this phase. Disputed items remain recorded as unresolved."
        confirmLabel={`Confirm ${phaseSlug} lock`}
        loading={locking}
        onConfirm={handleApproveLock}
        onCancel={() => setLockDialogOpen(false)}
      />

      <SiteFooter />
    </div>
  );
}
