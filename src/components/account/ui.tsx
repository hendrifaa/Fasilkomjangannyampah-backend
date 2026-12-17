/**
 * Shared atoms for the account overlay (design system of the game).
 * All colours / borders / shadows follow src/index.css & StartScreen/EndScreen.
 */
import type { ReactNode } from 'react';

export const INPUT_CLASS =
  'w-full bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-3 py-2 text-sm text-[#1E2420] placeholder:text-[#7D857F] focus:outline-none focus:border-[#2F5D3A]';

export const PRIMARY_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 bg-[#2F5D3A] text-[#FFFDF5] border-2 border-[#1E2420] rounded-[4px] font-bold text-sm hover:bg-[#23472C] active:translate-x-[2px] active:translate-y-[2px] transition-transform cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:active:translate-x-0 disabled:active:translate-y-0';

export const SECONDARY_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1.5 min-h-9 px-3 py-1.5 bg-[#FFFDF5] text-[#1E2420] border-2 border-[#1E2420] rounded-[3px] font-bold text-xs hover:bg-[#EAE3D2] active:translate-x-[1px] active:translate-y-[1px] transition-transform cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';

export const MINI_BUTTON_CLASS =
  'inline-flex items-center justify-center gap-1 min-h-8 px-2.5 py-1 bg-[#FFFDF5] text-[#1E2420] border-2 border-[#1E2420] rounded-[3px] font-bold text-[11px] hover:bg-[#EAE3D2] cursor-pointer';

export const CARD_CLASS =
  'bg-[#F7F3E9] border-2 border-[#1E2420] rounded-[4px] hard-shadow';

export function Spinner({
  label = 'Memuat…',
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-center gap-2 text-[#525B54] ${
        compact ? 'py-1' : 'py-6'
      }`}
      role="status"
      aria-live="polite"
    >
      <span
        className={`inline-block border-2 border-[#1E2420] border-t-transparent rounded-full animate-spin ${
          compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
        }`}
        aria-hidden="true"
      />
      <span className="text-xs font-semibold">{label}</span>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="border-2 border-dashed border-[#C8BC9D] bg-[#FFFDF5] rounded-[3px] px-4 py-7 text-center">
      <p className="text-sm font-bold text-[#1E2420]">{title}</p>
      {hint && (
        <p className="mt-1 text-xs leading-relaxed text-[#525B54]">{hint}</p>
      )}
    </div>
  );
}

export function ErrorBox({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#B4552D] bg-[#FAECE5] text-[#7A3418] rounded-[3px] px-3.5 py-3 text-xs font-semibold"
    >
      <span className="flex-1 min-w-[12rem] leading-relaxed">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 min-h-8 px-2.5 py-1 bg-[#FFFDF5] text-[#1E2420] border-2 border-[#1E2420] rounded-[3px] text-[11px] font-bold hover:bg-[#EAE3D2] cursor-pointer"
        >
          Coba Lagi
        </button>
      )}
    </div>
  );
}

export function SectionTitle({
  children,
  note,
}: {
  children: ReactNode;
  note?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mb-2">
      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#525B54]">
        {children}
      </h3>
      {note && (
        <span className="text-[10px] font-semibold text-[#525B54]">{note}</span>
      )}
    </div>
  );
}

export type ChipTone = 'neutral' | 'positive' | 'negative' | 'muted' | 'accent';

const CHIP_TONES: Record<ChipTone, string> = {
  neutral: 'bg-[#FFFDF5] text-[#1E2420] border-[#1E2420]',
  positive: 'bg-[#EAF3EC] text-[#2F5D3A] border-[#2F5D3A]',
  negative: 'bg-[#FAECE5] text-[#B4552D] border-[#B4552D]',
  muted: 'bg-[#EAE3D2] text-[#525B54] border-[#C8BC9D]',
  accent: 'bg-[#B4552D] text-[#FFFDF5] border-[#1E2420]',
};

export function Chip({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: ChipTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 border rounded-[3px] text-[10px] font-extrabold uppercase tracking-wide leading-tight ${CHIP_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'w-7 h-7 text-[10px]',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-xl',
  } as const;
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={`${sizes[size]} shrink-0 rounded-full border-2 border-[#1E2420] object-cover bg-[#EAE3D2]`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizes[size]} shrink-0 rounded-full border-2 border-[#1E2420] bg-[#EAE3D2] flex items-center justify-center font-bold text-[#1E2420]`}
    >
      {initials(name)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** dd MMM yyyy */
export function formatDate(value: string | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return `${String(date.getDate()).padStart(2, '0')} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()}`;
}

/** dd MMM yyyy, HH:mm (id-ID style, local time) */
export function formatDateTime(value: string | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return `${formatDate(value)}, ${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`;
}

/** 1.4 -> "1,4" (Indonesian decimal comma). */
export function formatDecimal(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(1).replace('.', ',');
}

export function formatScore(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : String(value);
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return `${first}${last}`.toUpperCase();
}

/** Clamp a 0..100 score into a CSS width percentage. */
export function scoreWidth(value: number | null | undefined): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return `${Math.max(0, Math.min(100, n))}%`;
}
