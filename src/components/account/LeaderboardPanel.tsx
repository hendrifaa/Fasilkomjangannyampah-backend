import { useEffect, useState } from 'react';
import { getLeaderboard } from '../../backend';
import type { LeaderboardRow } from '../../backend/types';
import {
  Avatar,
  Chip,
  EmptyState,
  ErrorBox,
  SectionTitle,
  Spinner,
  formatDate,
} from './ui';

type Period = 'all' | 'week' | 'day';

const PERIODS: Array<{ id: Period; label: string; empty: string }> = [
  {
    id: 'all',
    label: 'Sepanjang Waktu',
    empty: 'Belum ada pemain di papan peringkat sepanjang waktu.',
  },
  {
    id: 'week',
    label: 'Minggu Ini',
    empty: 'Belum ada pemain di papan peringkat minggu ini.',
  },
  {
    id: 'day',
    label: 'Hari Ini',
    empty: 'Belum ada pemain di papan peringkat hari ini.',
  },
];

const MEDALS = ['🥇', '🥈', '🥉'];

function gradeTone(
  grade: LeaderboardRow['final_grade'],
): 'positive' | 'neutral' | 'negative' {
  if (grade === 'S' || grade === 'A') return 'positive';
  if (grade === 'B') return 'neutral';
  return 'negative';
}

interface LeaderboardPanelProps {
  currentUserId?: string;
  onOpenProfile?: (userId: string) => void;
}

export function LeaderboardPanel({
  currentUserId,
  onOpenProfile,
}: LeaderboardPanelProps) {
  const [period, setPeriod] = useState<Period>('all');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await getLeaderboard(period);
        if (cancelled) return;
        if (result.error) {
          setError(result.error);
        } else {
          setRows(result.data ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat peringkat.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [period, reloadKey]);

  const activePeriod = PERIODS.find((p) => p.id === period) ?? PERIODS[0];

  return (
    <div>
      <SectionTitle note="Skor terbaik tiap pemain">Papan Peringkat</SectionTitle>

      <div
        className="flex flex-wrap gap-1.5 mb-3"
        role="group"
        aria-label="Periode peringkat"
      >
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={period === p.id}
            onClick={() => setPeriod(p.id)}
            className={`min-h-9 px-3 py-1.5 text-xs font-bold border-2 border-[#1E2420] rounded-[3px] cursor-pointer ${
              period === p.id
                ? 'bg-[#2F5D3A] text-[#FFFDF5]'
                : 'bg-[#FFFDF5] text-[#1E2420] hover:bg-[#EAE3D2]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Spinner label="Memuat peringkat…" />
      ) : error ? (
        <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={activePeriod.empty}
          hint="Selesaikan satu cerita penuh untuk masuk papan peringkat."
        />
      ) : (
        <ol className="space-y-2">
          {rows.map((row) => {
            const isTop3 = row.rank <= 3;
            const isMe = currentUserId !== undefined && row.user_id === currentUserId;
            return (
              <li
                key={`${row.rank}-${row.user_id}`}
                className={`flex items-center gap-2.5 border-2 border-[#1E2420] rounded-[3px] px-2.5 py-2 ${
                  isTop3
                    ? 'bg-[#FFFDF5] border-l-[6px] border-l-[#B4552D]'
                    : 'bg-[#FFFDF5]'
                } ${isMe ? 'outline-2 outline-[#2F5D3A] outline-offset-1' : ''}`}
              >
                <span
                  className={`w-8 h-8 shrink-0 flex items-center justify-center rounded-full border-2 border-[#1E2420] font-hand text-xl font-bold tabular-nums ${
                    isTop3
                      ? 'bg-[#B4552D] text-[#FFFDF5]'
                      : 'bg-[#EAE3D2] text-[#1E2420]'
                  }`}
                  aria-label={`Peringkat ${row.rank}`}
                >
                  {row.rank}
                </span>

                <Avatar
                  name={row.display_name || row.username}
                  src={row.avatar_url}
                  size="sm"
                />

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(row.user_id)}
                    disabled={!onOpenProfile}
                    className="block max-w-full text-left text-sm font-bold text-[#1E2420] truncate enabled:hover:text-[#2F5D3A] enabled:hover:underline enabled:cursor-pointer disabled:cursor-default"
                    title={
                      onOpenProfile
                        ? `Lihat profil ${row.display_name || row.username}`
                        : undefined
                    }
                  >
                    {isTop3 && (
                      <span aria-hidden="true" className="mr-1">
                        {MEDALS[row.rank - 1]}
                      </span>
                    )}
                    {row.display_name || row.username}
                  </button>
                  <p className="text-[10px] text-[#525B54] truncate">
                    @{row.username} · {row.completed_games} permainan
                    {isMe ? ' · kamu' : ''}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="font-hand text-2xl font-bold text-[#2F5D3A] tabular-nums leading-none">
                    {row.best_score}
                  </p>
                  <div className="mt-0.5 flex items-center justify-end gap-1">
                    <Chip tone={gradeTone(row.final_grade)}>
                      {row.final_grade}
                    </Chip>
                  </div>
                  <p className="text-[9px] text-[#525B54] tabular-nums mt-0.5">
                    {formatDate(row.achieved_at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-[#525B54]">
        Hanya sesi selesai yang dihitung. Seri diselesaikan lebih dulu menang.
      </p>
    </div>
  );
}
