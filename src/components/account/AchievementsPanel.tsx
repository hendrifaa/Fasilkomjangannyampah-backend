import { useEffect, useState } from 'react';
import { listAchievements, listUserAchievements } from '../../backend';
import type { Achievement, UserAchievement } from '../../backend/types';
import {
  EmptyState,
  ErrorBox,
  SectionTitle,
  Spinner,
  formatDate,
} from './ui';

export function AchievementsPanel({ userId }: { userId: string }) {
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [earned, setEarned] = useState<Map<string, UserAchievement>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [allResult, mineResult] = await Promise.all([
          listAchievements(),
          listUserAchievements(userId),
        ]);
        if (cancelled) return;
        if (allResult.error) {
          setError(allResult.error);
          return;
        }
        setAchievements(allResult.data ?? []);

        const map = new Map<string, UserAchievement>();
        for (const row of mineResult.data ?? []) {
          const previous = map.get(row.achievement_id);
          if (!previous || row.earned_at < previous.earned_at) {
            map.set(row.achievement_id, row);
          }
        }
        setEarned(map);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat penghargaan.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  const earnedCount = achievements.filter((a) => earned.has(a.id)).length;

  return (
    <div>
      <SectionTitle note={`${earnedCount}/${achievements.length} diraih`}>
        Penghargaan
      </SectionTitle>

      {loading ? (
        <Spinner label="Memuat penghargaan…" />
      ) : error ? (
        <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : achievements.length === 0 ? (
        <EmptyState
          title="Belum ada penghargaan tersedia."
          hint="Mainkan ceritanya untuk membuka penghargaan."
        />
      ) : (
        <>
          {earnedCount === 0 && (
            <div className="mb-2.5">
              <EmptyState
                title="Belum ada penghargaan — selesaikan cerita dengan baik!"
                hint="Penghargaan terbuka saat kamu menyelesaikan cerita dengan hasil terbaik."
              />
            </div>
          )}
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {achievements.map((achievement) => {
              const mine = earned.get(achievement.id);
              const unlocked = Boolean(mine);
              return (
                <li
                  key={achievement.id}
                  className={`flex items-start gap-3 border-2 border-[#1E2420] rounded-[3px] px-3 py-3 ${
                    unlocked ? 'bg-[#FFFDF5]' : 'bg-[#EAE3D2]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`text-3xl leading-none shrink-0 ${
                      unlocked ? '' : 'grayscale opacity-40'
                    }`}
                  >
                    {unlocked ? achievement.icon : '🔒'}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-extrabold leading-tight ${
                        unlocked ? 'text-[#1E2420]' : 'text-[#525B54]'
                      }`}
                    >
                      {achievement.name}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#525B54]">
                      {achievement.description}
                    </p>
                    <p
                      className={`mt-1 text-[10px] font-bold uppercase tracking-wider ${
                        unlocked ? 'text-[#2F5D3A]' : 'text-[#7D857F]'
                      }`}
                    >
                      {unlocked && mine
                        ? `Diraih ${formatDate(mine.earned_at)}`
                        : 'Belum terbuka'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
