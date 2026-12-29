import { z } from 'zod';
import {
  ADDIS_ABABA_SUB_CITIES,
  PERMISSION_CATALOG,
  type PermissionKey,
} from '@repo/shared-types';

const PERMISSION_CODES = PERMISSION_CATALOG.map((p) => p.code) as [
  PermissionKey,
  ...PermissionKey[],
];

/**
 * Normalizes Ethiopian local and international phone inputs into canonical E.164 (+251...).
 * Rejects ambiguous or malformed numbers.
 */
export function normalizePhoneToE164(rawInput: string): string {
  const cleaned = rawInput.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) {
    throw new Error('Phone number is required.');
  }

  // Convert 00 prefix to +
  const normalizedPrefix = cleaned.startsWith('00') ? `+${cleaned.slice(2)}` : cleaned;

  if (normalizedPrefix.startsWith('+')) {
    if (normalizedPrefix.startsWith('+251')) {
      const national = normalizedPrefix.slice(4);
      if (!/^[179]\d{8}$/.test(national)) {
        throw new Error('Invalid Ethiopian phone number. Expected 9 national digits after +251.');
      }
      return `+251${national}`;
    }

    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPrefix)) {
      throw new Error('Invalid E.164 international phone number.');
    }
    return normalizedPrefix;
  }

  // Country code 251 without +
  if (normalizedPrefix.startsWith('251')) {
    const national = normalizedPrefix.slice(3);
    if (!/^[179]\d{8}$/.test(national)) {
      throw new Error('Invalid Ethiopian phone number after 251.');
    }
    return `+251${national}`;
  }

  // Local Ethiopian format starting with 0 (e.g. 0911234567, 0711234567, 0115510204)
  if (normalizedPrefix.startsWith('0')) {
    const national = normalizedPrefix.slice(1);
    if (!/^[179]\d{8}$/.test(national)) {
      throw new Error('Invalid Ethiopian local phone number. Expected 10 digits starting with 0.');
    }
    return `+251${national}`;
  }

  // Bare 9-digit Ethiopian mobile (9xxxxxxxx or 7xxxxxxxx)
  if (/^[79]\d{8}$/.test(normalizedPrefix)) {
    return `+251${normalizedPrefix}`;
  }

  throw new Error('Ambiguous or invalid phone number. Use +251... or local 09.../07... format.');
}

export function tryNormalizePhoneToE164(rawInput: string): string | null {
  try {
    return normalizePhoneToE164(rawInput);
  } catch {
    return null;
  }
}

export function isEmailLike(identifier: string): boolean {
  return identifier.includes('@');
}

export const ethiopianPhoneSchema = z
  .string()
  .trim()
  .min(9, 'Phone number is too short')
  .transform((val, ctx) => {
    try {
      return normalizePhoneToE164(val);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error instanceof Error ? error.message : 'Invalid phone number',
      });
      return z.NEVER;
    }
  });

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your registered email or phone number.')
    .max(255),
  password: z.string().min(1, 'Enter your password to continue.').max(128),
});

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter.')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter.')
  .regex(/[0-9]/, 'Password must contain at least one digit.');

export const adminResetPasswordSchema = z
  .object({
    password: passwordPolicySchema.optional(),
    mustChangePassword: z.boolean().optional(),
  })
  .optional()
  .transform((val) => val ?? {});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.'),
    newPassword: passwordPolicySchema,
    confirmPassword: z.string().min(1, 'Confirm your new password.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match.',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from current password.',
    path: ['newPassword'],
  });

export const createUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(120),
    email: z
      .string()
      .trim()
      .email('Invalid email address.')
      .transform((v) => v.toLowerCase())
      .nullable()
      .optional()
      .or(z.literal('').transform(() => null)),
    phone: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((val, ctx) => {
        if (!val) return null;
        try {
          return normalizePhoneToE164(val);
        } catch (error) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: error instanceof Error ? error.message : 'Invalid phone number',
          });
          return z.NEVER;
        }
      }),
    roleIds: z.array(z.string().min(1)).min(1, 'Assign at least one role.'),
  })
  .refine((data) => Boolean(data.email) || Boolean(data.phone), {
    message: 'Provide at least an email address or a phone number.',
    path: ['email'],
  });

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z
    .string()
    .trim()
    .email('Invalid email address.')
    .transform((v) => v.toLowerCase())
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  phone: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val, ctx) => {
      if (val === undefined) return undefined;
      if (!val) return null;
      try {
        return normalizePhoneToE164(val);
      } catch (error) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: error instanceof Error ? error.message : 'Invalid phone number',
        });
        return z.NEVER;
      }
    }),
  active: z.boolean().optional(),
  roleIds: z.array(z.string().min(1)).min(1, 'User must retain at least one role.').optional(),
});

export const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name is required.').max(64),
  description: z.string().trim().min(3, 'Role description is required.').max(255),
  permissionCodes: z.array(z.enum(PERMISSION_CODES)).default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(64).optional(),
  description: z.string().trim().min(3).max(255).optional(),
  isActive: z.boolean().optional(),
});

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.enum(PERMISSION_CODES)),
});

export const subCitySchema = z.enum(ADDIS_ABABA_SUB_CITIES, {
  errorMap: () => ({ message: 'Only Lemi Kura sub-city is allowed.' }),
});

export const startSiteVisitSchema = z.object({
  permitNumber: z
    .string()
    .trim()
    .min(3, 'Building permit number is required.')
    .max(64, 'Building permit number is too long.'),
  siteName: z
    .string()
    .trim()
    .max(160)
    .optional()
    .default(''),
  siteAddress: z
    .string()
    .trim()
    .min(2, 'Site address is required.')
    .max(240),
  subCity: subCitySchema.default('Lemi Kura'),
  woreda: z
    .string()
    .trim()
    .min(1, 'Woreda is required.')
    .max(32),
  purpose: z
    .string()
    .trim()
    .min(2, 'Visit purpose is required.')
    .max(200),
  moneyRequested: z.preprocess(
    (v) => {
      if (v === '' || v === null || v === undefined) return undefined;
      if (typeof v === 'string') return Number(v.trim().replace(/,/g, ''));
      return v;
    },
    z
      .number({
        required_error: 'Money requested / paid amount (ETB) is required.',
        invalid_type_error: 'Amount must be a valid number.',
      })
      .min(0, 'Amount cannot be negative.')
      .max(999999999.99, 'Amount is too large.'),
  ),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  projectStepId: z.string().trim().min(1).optional(),
});

export const finishSiteVisitSchema = z.object({
  completionNotes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export const mandatoryReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Please provide a descriptive reason (at least 5 characters).')
    .max(500),
});

export const correctTimestampsSchema = z
  .object({
    startedAt: z.string().datetime({ offset: true }).optional(),
    finishedAt: z.string().datetime({ offset: true }).nullable().optional(),
    reason: z
      .string()
      .trim()
      .min(5, 'Mandatory correction reason is required (at least 5 characters).')
      .max(500),
  })
  .refine((data) => data.startedAt !== undefined || data.finishedAt !== undefined, {
    message: 'Provide a new start time or finish time to correct.',
    path: ['startedAt'],
  });

export const visitHistoryFilterSchema = z.object({
  search: z.string().trim().optional(),
  employeeId: z.string().trim().optional(),
  permitNumber: z.string().trim().optional(),
  subCity: z.string().trim().optional(),
  woreda: z.string().trim().optional(),
  status: z.enum(['in_progress', 'completed', 'cancelled']).optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
  overHoursOnly: z
    .preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional()),
  deletedOnly: z
    .preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional()),
  sortBy: z.enum(['startedAt', 'finishedAt', 'createdAt']).default('startedAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const auditLogFilterSchema = z.object({
  search: z.string().trim().optional(),
  action: z.string().trim().optional(),
  actorId: z.string().trim().optional(),
  outcome: z.enum(['SUCCESS', 'FAILURE']).optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const employeeWhereaboutsFilterSchema = z.object({
  search: z.string().trim().optional(),
  status: z.enum(['on_site', 'off_site']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name is required.').max(160),
  permitNumber: z
    .string()
    .trim()
    .min(3, 'Building permit number is required.')
    .max(64, 'Building permit number is too long.'),
  siteAddress: z.string().trim().min(2, 'Site address is required.').max(240),
  subCity: subCitySchema.default('Lemi Kura'),
  woreda: z.string().trim().min(1, 'Woreda is required.').max(32),
  totalSteps: z.coerce
    .number()
    .int('Enter a whole number of steps.')
    .min(1, 'Project must have at least 1 step.')
    .max(50, 'Project can have at most 50 steps.'),
});

export const projectFilterSchema = z.object({
  search: z.string().trim().optional(),
  woreda: z.string().trim().optional(),
  status: z.enum(['all', 'in_progress', 'completed', 'pending']).optional(),
  mineOnly: z
    .preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional()),
  deletedOnly: z
    .preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean().optional()),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const softDeleteSchema = z.preprocess(
  (v) => (v === undefined || v === null ? {} : v),
  z.object({
    reason: z.string().trim().max(500).optional(),
  }),
);

export const renameProjectStepSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Step name must be at least 2 characters.')
    .max(80, 'Step name must be at most 80 characters.'),
});

export const updateProjectSchema = z
  .object({
    name: createProjectSchema.shape.name.optional(),
    permitNumber: createProjectSchema.shape.permitNumber.optional(),
    siteAddress: createProjectSchema.shape.siteAddress.optional(),
    subCity: subCitySchema.optional(),
    woreda: createProjectSchema.shape.woreda.optional(),
    totalSteps: createProjectSchema.shape.totalSteps.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.permitNumber !== undefined ||
      data.siteAddress !== undefined ||
      data.subCity !== undefined ||
      data.woreda !== undefined ||
      data.totalSteps !== undefined,
    { message: 'Provide at least one field to update.' },
  );

export type AppLocale = 'en' | 'am';

export const ETHIOPIAN_MONTHS = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miyazya',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
] as const;

export const ETHIOPIAN_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜ',
] as const;

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const JD_EPOCH_OFFSET_AMETE_MIHRET = 1723856;

export function getAddisAbabaParts(isoUtc: string | Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} | null {
  const date = typeof isoUtc === 'string' ? new Date(isoUtc) : isoUtc;
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const eat = new Date(date.getTime() + EAT_OFFSET_MS);
  return {
    year: eat.getUTCFullYear(),
    month: eat.getUTCMonth() + 1,
    day: eat.getUTCDate(),
    hour: eat.getUTCHours(),
    minute: eat.getUTCMinutes(),
    second: eat.getUTCSeconds(),
  };
}

export function gregorianToEthiopianDate(
  gy: number,
  gm: number,
  gd: number,
): { year: number; month: number; day: number; monthName: string; monthNameAm: string } {
  const a = Math.floor((14 - gm) / 12);
  const y = gy + 4800 - a;
  const m = gm + 12 * a - 3;
  const jdn =
    gd +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;

  const r = (jdn - JD_EPOCH_OFFSET_AMETE_MIHRET) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor((jdn - JD_EPOCH_OFFSET_AMETE_MIHRET) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  const monthName = ETHIOPIAN_MONTHS[month - 1] ?? 'Pagume';
  const monthNameAm = ETHIOPIAN_MONTHS_AM[month - 1] ?? 'ጳጉሜ';

  return { year, month, day, monthName, monthNameAm };
}

export function formatEthiopianDate(isoUtc: string | Date, locale: AppLocale = 'en'): string {
  const parts = getAddisAbabaParts(isoUtc);
  if (!parts) return locale === 'am' ? 'ልክ ያልሆነ ቀን' : 'Invalid date';
  const ec = gregorianToEthiopianDate(parts.year, parts.month, parts.day);
  const dayStr = String(ec.day).padStart(2, '0');
  if (locale === 'am') {
    return `${ec.monthNameAm} ${dayStr}, ${ec.year} ዓ.ም.`;
  }
  return `${ec.monthName} ${dayStr}, ${ec.year} E.C.`;
}

export function formatEthiopianTime(
  isoUtc: string | Date,
  includeSeconds = false,
  locale: AppLocale = 'en',
): string {
  const parts = getAddisAbabaParts(isoUtc);
  if (!parts) return '--:--';
  const ethHour = ((parts.hour + 18) % 12) || 12;
  const mm = String(parts.minute).padStart(2, '0');
  const ss = String(parts.second).padStart(2, '0');
  const period =
    locale === 'am'
      ? parts.hour >= 6 && parts.hour < 12
        ? 'ጠዋት'
        : parts.hour >= 12 && parts.hour < 18
          ? 'ከሰዓት'
          : parts.hour >= 18
            ? 'ማታ'
            : 'ሌሊት'
      : parts.hour >= 6 && parts.hour < 12
        ? 'Morning'
        : parts.hour >= 12 && parts.hour < 18
          ? 'Afternoon'
          : parts.hour >= 18
            ? 'Evening'
            : 'Night';
  return includeSeconds ? `${ethHour}:${mm}:${ss} ${period}` : `${ethHour}:${mm} ${period}`;
}

export function formatEthiopianDateTime(
  isoUtc: string | Date,
  locale: AppLocale = 'en',
): string {
  const parts = getAddisAbabaParts(isoUtc);
  if (!parts) return locale === 'am' ? 'ልክ ያልሆነ ቀን' : 'Invalid date';
  return `${formatEthiopianDate(isoUtc, locale)} · ${formatEthiopianTime(isoUtc, false, locale)}`;
}

export function getEthiopianGreeting(
  now: Date = new Date(),
  locale: AppLocale = 'en',
): string {
  const parts = getAddisAbabaParts(now);
  if (locale === 'am') {
    if (!parts) return 'ሰላም፣';
    if (parts.hour >= 5 && parts.hour < 12) return 'እንደምን አደሩ፣';
    if (parts.hour >= 12 && parts.hour < 17) return 'እንደምን ዋሉ፣';
    if (parts.hour >= 17 && parts.hour < 21) return 'እንደምን አመሹ፣';
    return 'ሰላም፣';
  }
  if (!parts) return 'Hello,';
  if (parts.hour >= 5 && parts.hour < 12) return 'Good morning,';
  if (parts.hour >= 12 && parts.hour < 17) return 'Good afternoon,';
  if (parts.hour >= 17 && parts.hour < 21) return 'Good evening,';
  return 'Hello,';
}

/**
 * Formats an ISO UTC timestamp string into Ethiopian Calendar & Ethiopian Time (UTC+3).
 */
export function formatAddisAbabaDateTime(
  isoUtc: string | Date,
  locale: AppLocale = 'en',
): string {
  return formatEthiopianDateTime(isoUtc, locale);
}

export function formatAddisAbabaTime(
  isoUtc: string | Date,
  locale: AppLocale = 'en',
): string {
  return formatEthiopianTime(isoUtc, true, locale);
}

export function formatDuration(
  startedAtIso: string,
  finishedAtIso?: string | null,
  nowMs = Date.now(),
  locale: AppLocale = 'en',
): string {
  const startMs = Date.parse(startedAtIso);
  const endMs = finishedAtIso ? Date.parse(finishedAtIso) : nowMs;
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return locale === 'am' ? '0ደ' : '0m';
  }
  const totalMinutes = Math.floor((endMs - startMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (locale === 'am') {
    if (hours === 0) return `${minutes}ደ`;
    return `${hours}ሰ ${minutes}ደ`;
  }
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

export function formatElapsedTimer(startedAtIso: string, nowMs = Date.now()): string {
  const startMs = Date.parse(startedAtIso);
  if (Number.isNaN(startMs) || nowMs < startMs) {
    return '00:00:00';
  }
  const totalSeconds = Math.floor((nowMs - startMs) / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}
