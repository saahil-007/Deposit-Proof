import type { ActorRole, InspectionPhase, LedgerEntryType } from '../../../shared/hashchain';
import type { DerivedItemState, PhotoReference } from '../../../shared/itemState';
import type { FlatMemberRole, FlatStatus } from '../../../shared/validators';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {},
): Promise<ApiEnvelope<T>> {
  const { idempotencyKey, headers, body, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const finalHeaders: Record<string, string> = {
    ...(!isFormData && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    ...((headers as Record<string, string>) || {}),
  };

  const res = await fetch(path, {
    credentials: 'include',
    headers: finalHeaders,
    body,
    ...rest,
  });

  const text = await res.text();
  let parsed: Record<string, any> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, any>;
    } catch {
      throw new ApiClientError(res.status, 'PARSE_ERROR', 'Unexpected response from server.');
    }
  }

  if (!res.ok) {
    const err = parsed.error || {};
    throw new ApiClientError(
      res.status,
      String(err.code || 'REQUEST_FAILED'),
      String(err.message || 'Request failed.'),
      err.details,
    );
  }

  return parsed as ApiEnvelope<T>;
}

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface FlatMemberDto {
  userId: string;
  name: string;
  role: FlatMemberRole;
}

export interface FlatDto {
  id: string;
  title: string;
  address: string;
  tenancyStartDate: string;
  depositAmountPaise: number;
  status: FlatStatus;
  myRole: FlatMemberRole | null;
  isCreator: boolean;
  members: FlatMemberDto[];
  invite: {
    hasActiveInvite: boolean;
    role: FlatMemberRole;
    expiresAt: string;
    usedAt: string | null;
  } | null;
  lockApprovals: {
    moveIn: string[];
    moveOut: string[];
  };
  chainHead: {
    seq: number;
    hash: string;
  };
  pendingActionsCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InviteCreatedDto {
  token: string;
  inviteUrl: string;
  role: FlatMemberRole;
  expiresAt: string;
}

export interface InvitePreviewDto {
  flatId: string;
  title: string;
  address: string;
  tenancyStartDate: string;
  depositAmountPaise: number;
  inviteRole: FlatMemberRole;
  expiresAt: string;
  creatorName: string;
}

export interface LedgerEntryDto {
  id: string;
  flatId: string;
  seq: number;
  type: LedgerEntryType;
  phase: InspectionPhase;
  itemId: string | null;
  actorId: string | null;
  actorRole: ActorRole;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
  idempotencyKey: string | null;
  createdAt: string;
}

export interface PhaseItemsResponseDto {
  phase: 'MOVE_IN' | 'MOVE_OUT';
  items: DerivedItemState[];
  total: number;
  pending: number;
  attested: number;
  disputed: number;
  pendingItems: Array<{ itemId: string; room: string; label: string; seq: number }>;
  unassessedMoveInItems?: DerivedItemState[];
}

export interface VerificationDto {
  valid: boolean;
  checkedEntries: number;
  checkedPhotos: number;
  firstBrokenSeq: number | null;
  reason: string | null;
  headSeq: number;
  headHash: string;
  statusConsistent: boolean;
}

export type UploadedPhotoDto = PhotoReference;

export interface DiffSummaryDto {
  total: number;
  degraded: number;
  unchanged: number;
  improved: number;
  notAssessed: number;
  disputedCount: number;
}

export interface LatestReportMetaDto {
  id: string;
  flatId: string;
  headSeq: number;
  headHash: string;
  pdfSha256: string;
  shareExpiresAt: string;
  receiptSignature: string;
  createdAt: string;
}

export interface FlatDiffResponseDto {
  flatId: string;
  status: FlatStatus;
  rows: import('../../../shared/diff').ItemDiffRow[];
  summary: DiffSummaryDto;
  analytics: import('../../../shared/diff').InspectionAnalytics;
  photosByItemId?: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }>;
  latestReport: LatestReportMetaDto | null;
}

export interface GeneratedReportDto {
  id: string;
  flatId: string;
  headSeq: number;
  headHash: string;
  pdfSha256: string;
  shareToken: string;
  verifyUrl: string;
  shareExpiresAt: string;
  receiptSignature: string;
  createdAt: string;
}

export interface SignedReceiptDto {
  flatId: string;
  headSeq: number;
  headHash: string;
  generatedAt: string;
  status: FlatStatus;
  algorithm: string;
  signature: string;
}

export interface PublicVerifyResponseDto {
  flatTitle: string;
  depositAmountPaise: number;
  status: FlatStatus;
  generatedAt: string;
  shareExpiresAt: string;
  pdfSha256: string;
  receiptSignature: string;
  verification: VerificationDto;
  receiptValid: boolean;
  summary: DiffSummaryDto;
  analytics: import('../../../shared/diff').InspectionAnalytics;
  diff: import('../../../shared/diff').ItemDiffRow[];
}

export interface SampleReportsListDto {
  scenarios: import('../../../shared/scenarioReports').ScenarioLinkSummary[];
}

export interface SampleReportDetailDto {
  shareToken: string;
  scenarioBadge: string;
  scenarioDescription: string;
  pdfFilename: string;
  scenarios: import('../../../shared/scenarioReports').ScenarioLinkSummary[];
  flatTitle: string;
  locality: string;
  tenancyPeriod: string;
  depositAmountPaise: number;
  status: FlatStatus;
  generatedAt: string;
  receiptSignature: string;
  verification: VerificationDto;
  receiptValid: boolean;
  summary: DiffSummaryDto;
  analytics: import('../../../shared/diff').InspectionAnalytics;
  diff: import('../../../shared/diff').ItemDiffRow[];
  photosByItemId: Record<string, { moveIn: PhotoReference[]; moveOut: PhotoReference[] }>;
  ledgerTrail: import('../../../shared/scenarioReports').PublicLedgerTrailRow[];
}

