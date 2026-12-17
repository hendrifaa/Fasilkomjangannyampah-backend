import { useEffect, useState } from 'react';
import { getPlayerStats, listMySessions, useAuth } from '../../backend';
import type { HistoryEntry, PlayerStats } from '../../backend/types';
import {
  Avatar,
  Chip,
  EmptyState,
  ErrorBox,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SectionTitle,
  Spinner,
  formatDateTime,
  formatDecimal,
  formatScore,
  scoreWidth,
} from './ui';

export function ProfilePanel() {
  const { user, profile, updateProfile } = useAuth();

  const userId = user?.id ?? null;

  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [sessions, setSessions] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [shareAnswers, setShareAnswers] = useState(
    profile?.share_answers ?? false,
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Keep the editable fields in sync with the freshly loaded profile.
  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name);
    setUsername(profile.username);
    setShareAnswers(profile.share_answers);
  }, [profile]);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [statsResult, sessionsResult] = await Promise.all([
          getPlayerStats(userId),
          listMySessions(),
        ]);
        if (cancelled) return;
        if (statsResult.error) {
          setError(statsResult.error);
        } else {
          setStats(statsResult.data);
        }
        if (!sessionsResult.error) {
          setSessions(sessionsResult.data ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat profil.',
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

  if (!user) return null;
  if (!profile) return <Spinner label="Memuat profil…" />;

  const handleSave = async () => {
    if (saving) return;
    if (!displayName.trim()) {
      setSaveMessage({ tone: 'err', text: 'Nama tampilan tidak boleh kosong.' });
      return;
    }
    if (username.trim().length < 3) {
      setSaveMessage({ tone: 'err', text: 'Username minimal 3 karakter.' });
      return;
    }

    setSaving(true);
    setSaveMessage(null);
    try {
      const result = await updateProfile({
        display_name: displayName.trim(),
        username: username.trim(),
        share_answers: shareAnswers,
      });
      if (result.error) {
        setSaveMessage({ tone: 'err', text: result.error });
      } else {
        setSaveMessage({ tone: 'ok', text: 'Profil tersimpan.' });
      }
    } catch (err) {
      setSaveMessage({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan profil.',
      });
    } finally {
      setSaving(false);
    }
  };

  const completedSessions = sessions
    .filter((entry) => entry.session.status === 'completed' && entry.result)
    .sort((a, b) => {
      const aTime = a.session.completed_at ?? a.session.started_at;
      const bTime = b.session.completed_at ?? b.session.started_at;
      return bTime.localeCompare(aTime);
    })
    .slice(0, 6);

  const survey = stats?.survey_comparison ?? null;
  const hasSurvey =
    survey !== null &&
    (survey.pre_count > 0 || survey.post_count > 0);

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
    <div className="space-y-5">
      {/* Identity */}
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
            {profile.role === 'admin' && <Chip tone="accent">Admin</Chip>}
            <Chip tone={profile.share_answers ? 'positive' : 'muted'}>
              {profile.share_answers ? 'Jawaban dibagikan' : 'Jawaban privat'}
            </Chip>
          </div>
        </div>
      </div>

      {/* Editable profile */}
      <section>
        <SectionTitle note="Perubahan langsung ke akunmu">
          Ubah Profil
        </SectionTitle>
        <div className="border-2 border-[#1E2420] bg-[#FFFDF5] rounded-[3px] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#525B54] mb-1">
                Nama Tampilan
              </span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#525B54] mb-1">
                Username
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={shareAnswers}
              onChange={(e) => setShareAnswers(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#2F5D3A]"
            />
            <span className="text-xs leading-relaxed text-[#1E2420]">
              <span className="font-bold">Bagikan jawaban saya</span> di halaman
              publik
              <span className="block text-[11px] text-[#525B54]">
                Pemain lain bisa melihat pilihanmu di profil publikmu.
              </span>
            </span>
          </label>

          {saveMessage && (
            <p
              role={saveMessage.tone === 'err' ? 'alert' : 'status'}
              className={`text-xs font-semibold rounded-[3px] px-3 py-2 border-2 leading-relaxed ${
                saveMessage.tone === 'ok'
                  ? 'bg-[#EAF3EC] text-[#2F5D3A] border-[#2F5D3A]'
                  : 'bg-[#FAECE5] text-[#B4552D] border-[#B4552D]'
              }`}
            >
              {saveMessage.text}
            </p>
          )}

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className={PRIMARY_BUTTON_CLASS}
          >
            {saving ? 'Menyimpan…' : 'Simpan Perubahan'}
          </button>
        </div>
      </section>

      {/* Stats */}
      <section>
        <SectionTitle>Statistik Pemain</SectionTitle>
        {loading ? (
          <Spinner label="Memuat statistik…" />
        ) : error ? (
          <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        ) : (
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
        )}
      </section>

      {/* Survey comparison */}
      <section>
        <SectionTitle note="Skala 0–2">Perbandingan Survei</SectionTitle>
        {loading ? (
          <Spinner label="Memuat survei…" />
        ) : hasSurvey && survey ? (
          <div className="border-2 border-[#1E2420] bg-[#FFFDF5] rounded-[3px] p-3.5">
            <p className="text-sm font-bold text-[#1E2420] tabular-nums">
              Sebelum: {formatDecimal(survey.pre_average)} · Sesudah:{' '}
              {formatDecimal(survey.post_average)}
              {survey.delta !== null && (
                <span
                  className={
                    survey.delta >= 0 ? 'text-[#2F5D3A]' : 'text-[#B4552D]'
                  }
                >
                  {' '}
                  ({survey.delta >= 0 ? '+' : ''}
                  {formatDecimal(survey.delta)})
                </span>
              )}
            </p>
            <p className="mt-1 text-[11px] text-[#525B54]">
              {survey.pre_count} jawaban sebelum · {survey.post_count} jawaban
              sesudah
            </p>
          </div>
        ) : (
          <EmptyState
            title="Belum ada data survei."
            hint="Jawab survei sebelum dan sesudah bermain untuk melihat perbandingannya."
          />
        )}
      </section>

      {/* Progress across attempts */}
      <section>
        <SectionTitle note="6 permainan terakhir">Riwayat Skor</SectionTitle>
        {loading ? (
          <Spinner label="Memuat riwayat skor…" />
        ) : completedSessions.length === 0 ? (
          <EmptyState
            title="Belum ada permainan selesai."
            hint="Selesaikan ceritamu untuk melihat grafik skor di sini."
          />
        ) : (
          <div className="border-2 border-[#1E2420] bg-[#FFFDF5] rounded-[3px] p-3 space-y-2">
            {completedSessions.map(({ session, result }) => (
              <div key={session.id} className="flex items-center gap-2">
                <span className="w-[92px] shrink-0 text-[10px] text-[#525B54] tabular-nums leading-tight">
                  {formatDateTime(session.completed_at ?? session.started_at)}
                </span>
                <div className="flex-1 h-2.5 bg-[#EAE3D2] border border-[#1E2420] rounded-[2px] overflow-hidden">
                  <div
                    className="h-full bg-[#2F5D3A]"
                    style={{ width: scoreWidth(result?.total_score) }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right text-[11px] font-extrabold tabular-nums text-[#1E2420]">
                  {formatScore(result?.total_score)}
                </span>
                <Chip tone="neutral">{result?.final_grade ?? '—'}</Chip>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
