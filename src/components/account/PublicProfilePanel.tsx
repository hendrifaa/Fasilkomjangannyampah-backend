import { useEffect, useState } from 'react';
import {
  getPlayerStats,
  getPublicAnswers,
  getPublicProfile,
  getPublicReflections,
  listPublicResults,
} from '../../backend';
import { CANONICAL } from '../../backend/types';
import type { PlayerStats, Profile, PublicSessionSummary } from '../../backend/types';
import {
  normalizeAnswers,
  normalizeReflections,
  reflectionLabel,
  type NormalizedAnswer,
  type NormalizedReflection,
} from './labels';
import {
  Avatar,
  Chip,
  EmptyState,
  ErrorBox,
  MINI_BUTTON_CLASS,
  SectionTitle,
  Spinner,
  formatDateTime,
  formatScore,
} from './ui';

interface PublicProfilePanelProps {
  userId: string;
  onBack: () => void;
}

export function PublicProfilePanel({
  userId,
  onBack,
}: PublicProfilePanelProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [sessions, setSessions] = useState<PublicSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [openId, setOpenId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<NormalizedAnswer[]>([]);
  const [reflections, setReflections] = useState<NormalizedReflection[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      setProfile(null);
      try {
        const [profileResult, statsResult, sessionsResult] = await Promise.all([
          getPublicProfile(userId),
          getPlayerStats(userId),
          listPublicResults(userId),
        ]);
        if (cancelled) return;
        if (profileResult.error) {
          setError(profileResult.error);
        } else {
          setProfile(profileResult.data);
        }
        if (!statsResult.error) setStats(statsResult.data);
        if (!sessionsResult.error) setSessions(sessionsResult.data ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat profil pemain.',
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

  useEffect(() => {
    if (!openId) {
      setAnswers([]);
      setReflections([]);
      return;
    }
    let cancelled = false;

    (async () => {
      setDetailLoading(true);
      setAnswers([]);
      setReflections([]);
      try {
        const [answersRaw, reflectionsRaw]: [unknown, unknown] =
          await Promise.all([
            getPublicAnswers(openId),
            getPublicReflections(openId),
          ]);
        if (cancelled) return;
        setAnswers(normalizeAnswers(answersRaw));
        setReflections(normalizeReflections(reflectionsRaw));
      } catch {
        // Empty / not shared is a normal outcome: show the graceful message.
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [openId]);

  const statCards: Array<{ label: string; value: string }> = [
    { label: 'Total Permainan', value: formatScore(stats?.total_games) },
    { label: 'Selesai', value: formatScore(stats?.completed_games) },
    { label: 'Skor Tertinggi', value: formatScore(stats?.highest_score) },
    { label: 'Rata-rata', value: formatScore(stats?.average_score) },
    { label: 'Nilai Terbaik', value: stats?.best_grade ?? '—' },
    {
      label: 'Total Spot Tuntas',
      value: formatScore(stats?.total_completed_spots),
    },
  ];

  return (
    <div>
      <button type="button" onClick={onBack} className={MINI_BUTTON_CLASS}>
        ← Kembali
      </button>

      {loading ? (
        <Spinner label="Memuat profil pemain…" />
      ) : error ? (
        <div className="mt-3">
          <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        </div>
      ) : !profile ? (
        <div className="mt-3">
          <EmptyState
            title="Profil pemain tidak ditemukan."
            hint="Pemain ini mungkin sudah tidak aktif atau tautannya salah."
          />
        </div>
      ) : (
        <div className="mt-3 space-y-5">
          <div className="flex items-center gap-3 border-2 border-[#1E2420] bg-[#FFFDF5] rounded-[3px] p-3.5">
            <Avatar
              name={profile.display_name || profile.username}
              src={profile.avatar_url}
              size="lg"
            />
            <div className="min-w-0">
              <p className="font-hand text-2xl sm:text-3xl font-bold text-[#1E2420] leading-none truncate">
                {profile.display_name}
              </p>
              <p className="text-xs text-[#525B54] mt-1 truncate">
                @{profile.username}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Chip tone={profile.share_answers ? 'positive' : 'muted'}>
                  {profile.share_answers
                    ? 'Jawaban dibagikan'
                    : 'Jawaban privat'}
                </Chip>
              </div>
            </div>
          </div>

          <section>
            <SectionTitle>Statistik Pemain</SectionTitle>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {statCards.map((card) => (
                <div
                  key={card.label}
                  className="bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-2.5 py-2"
                >
                  <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#525B54] leading-tight">
                    {card.label}
                  </p>
                  <p className="font-hand text-2xl sm:text-3xl font-bold text-[#2F5D3A] tabular-nums leading-none mt-1">
                    {card.value}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <SectionTitle note={`${sessions.length} sesi selesai`}>
              Permainan Selesai
            </SectionTitle>
            {sessions.length === 0 ? (
              <EmptyState title="Belum ada permainan selesai yang dibagikan." />
            ) : (
              <div className="space-y-2">
                {sessions.map((session) => {
                  const open = openId === session.session_id;
                  return (
                    <div
                      key={session.session_id}
                      className="border-2 border-[#1E2420] bg-[#FFFDF5] rounded-[3px]"
                    >
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() =>
                          setOpenId(open ? null : session.session_id)
                        }
                        className="w-full text-left px-3 py-2.5 hover:bg-[#F2EDE0] cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="text-[11px] font-bold text-[#525B54] tabular-nums">
                            {formatDateTime(session.completed_at)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-hand text-2xl font-bold text-[#2F5D3A] tabular-nums leading-none">
                              {session.total_score}
                            </span>
                            <Chip tone="neutral">{session.final_grade}</Chip>
                          </div>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[#525B54]">
                          <span>
                            Tanggung jawab{' '}
                            <strong className="text-[#1E2420]">
                              {session.responsibility_score}
                            </strong>{' '}
                            · Kebersihan{' '}
                            <strong className="text-[#1E2420]">
                              {session.cleanliness_score}
                            </strong>{' '}
                            · {session.completed_spots}/
                            {CANONICAL.TOTAL_SPOTS} spot
                          </span>
                          <span className="font-bold text-[#2F5D3A]">
                            {open ? 'Tutup detail' : 'Lihat detail'}
                          </span>
                        </div>
                      </button>

                      {open && (
                        <div className="border-t-2 border-dashed border-[#C8BC9D] px-3 py-3 space-y-3">
                          {detailLoading ? (
                            <Spinner label="Memuat jawaban…" />
                          ) : answers.length === 0 ? (
                            <p className="text-xs leading-relaxed text-[#525B54]">
                              Pemain ini memilih tidak membagikan jawabannya.
                            </p>
                          ) : (
                            <ol className="space-y-1.5">
                              {answers.map((answer, index) => (
                                <li
                                  key={`${answer.answerOrder}-${index}`}
                                  className="flex items-start justify-between gap-2 border border-[#C8BC9D] bg-[#F7F3E9] rounded-[3px] px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <p className="text-[9px] font-extrabold uppercase tracking-wider text-[#525B54]">
                                      #{answer.answerOrder} ·{' '}
                                      {answer.questionTitle}
                                    </p>
                                    <p className="text-xs font-semibold text-[#1E2420] leading-snug">
                                      {answer.optionLabel
                                        ? `${answer.optionLabel}. `
                                        : ''}
                                      {answer.optionText}
                                    </p>
                                  </div>
                                  <Chip
                                    tone={
                                      answer.scoreDelta >= 0
                                        ? 'positive'
                                        : 'negative'
                                    }
                                  >
                                    {answer.scoreDelta >= 0 ? '+' : ''}
                                    {answer.scoreDelta}
                                  </Chip>
                                </li>
                              ))}
                            </ol>
                          )}

                          {reflections.length > 0 && (
                            <div>
                              <SectionTitle>Refleksi</SectionTitle>
                              <div className="space-y-1.5">
                                {reflections.map((reflection, index) => (
                                  <div
                                    key={`${reflection.key}-${index}`}
                                    className="border border-[#C8BC9D] bg-[#F7F3E9] rounded-[3px] px-2.5 py-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-[9px] font-extrabold uppercase tracking-wider text-[#525B54]">
                                        {reflectionLabel(reflection.key)}
                                      </p>
                                      {!reflection.isPublic && (
                                        <Chip tone="muted">Privat</Chip>
                                      )}
                                    </div>
                                    <p className="text-xs text-[#1E2420] leading-relaxed whitespace-pre-wrap">
                                      {reflection.text}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
