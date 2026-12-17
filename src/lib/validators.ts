import { z } from 'zod';

export const FLAT_ROLES = ['tenant', 'landlord'] as const;
export type FlatMemberRole = (typeof FLAT_ROLES)[number];

export const FLAT_STATUSES = [
  'DRAFT',
  'MOVE_IN_OPEN',
  'MOVE_IN_LOCKED',
  'MOVE_OUT_OPEN',
  'MOVE_OUT_LOCKED',
  'CLOSED',
] as const;
export type FlatStatus = (typeof FLAT_STATUSES)[number];

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters.')
    .max(80, 'Name must be 80 characters or fewer.'),
  email: z.string().trim().email('Enter a valid email address.').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').toLowerCase(),
  password: z.string().min(1, 'Enter your password.'),
});

export const createFlatSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Flat title must be at least 2 characters.')
    .max(120, 'Flat title must be 120 characters or fewer.'),
  address: z
    .string()
    .trim()
    .min(5, 'Address must be at least 5 characters.')
    .max(300, 'Address must be 300 characters or fewer.'),
  tenancyStartDate: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Enter a valid tenancy start date.'),
  depositAmountPaise: z
    .number({ message: 'Enter a deposit amount.' })
    .int('Deposit must be an integer amount in paise.')
    .min(0, 'Deposit cannot be negative.')
    .max(1_000_000_000, 'Deposit amount exceeds supported limit.'),
  creatorRole: z.enum(FLAT_ROLES),
});

export const photoRefSchema = z.object({
  uploadId: z.string().trim().min(1).max(120),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  bytes: z.number().int().positive().max(5 * 1024 * 1024),
});

export const itemRecordedEntrySchema = z.object({
  type: z.literal('ITEM_RECORDED'),
  phase: z.enum(['MOVE_IN', 'MOVE_OUT']),
  itemId: z.string().trim().min(1).max(120).optional(),
  room: z.string().trim().min(1, 'Room name is required.').max(80),
  label: z.string().trim().min(1, 'Item name is required.').max(120),
  condition: z.number().int().min(1).max(5),
  notes: z.string().trim().max(1000).default(''),
  photos: z.array(photoRefSchema).max(6, 'At most 6 photos allowed per entry.').default([]),
  supersedesSeq: z.number().int().positive().optional(),
});

export const attestationEntrySchema = z
  .object({
    type: z.literal('ATTESTATION'),
    phase: z.enum(['MOVE_IN', 'MOVE_OUT']),
    targetSeq: z.number().int().positive(),
    decision: z.enum(['ATTESTED', 'DISPUTED']),
    comment: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) => data.decision !== 'DISPUTED' || (data.comment && data.comment.trim().length > 0),
    {
      message: 'A comment is required when disputing an entry.',
      path: ['comment'],
    },
  );

export const createEntrySchema = z.discriminatedUnion('type', [
  itemRecordedEntrySchema,
  attestationEntrySchema,
]);

export const ledgerQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  after: z.coerce.number().int().min(0).default(0),
});

export const flatsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
  status: z.enum(FLAT_STATUSES).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateFlatInput = z.infer<typeof createFlatSchema>;
export type CreateEntryInput = z.infer<typeof createEntrySchema>;
