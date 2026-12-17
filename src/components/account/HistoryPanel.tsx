import { useEffect, useState } from 'react';
import { getSessionDetail, listMySessions } from '../../backend';
import { CANONICAL } from '../../backend/types';
import type { HistoryEntry, SessionStatus } from '../../backend/types';
import {
  normalizeAnswers,
  normalizeReflections,
  normalizeSurveys,
  reflectionLabel,
  surveyLabel,
} from './labels';
import {
  Chip,
  EmptyState,
  ErrorBox,
  MINI_BUTTON_CLASS,
  SectionTitle,
  Spinner,
  formatDateTime,
  formatScore,
} from './ui';

type SessionDetail = NonNullable<
  Awaited<ReturnType<typeof getSessionDetail>>['data']
>;

const STATUS_META: Record<
  SessionStatus,
  { label: string; tone: 'positive' | 'neutral' | 'muted' }
> = {
  completed: { label: 'Selesai', tone: 'positive' },
  in_progress: { label: 'Berjalan', tone: 'neutral' },
  abandoned: { label: 'Berhenti', tone: 'muted' },
};

function StatusChip({ status }: { status: SessionStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.in_progress;
  return <Chip tone={meta.tone}>{meta.label}</Chip>;
}

export function HistoryPanel() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await listMySessions();
        if (cancelled) return;
        if (result.error) {
          setError(result.error);
        } else {
          setEntries(result.data ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat riwayat.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;

    (async () => {
      setDetailLoading(true);
      setDetailError(null);
      setDetail(null);
      try {
        const result = await getSessionDetail(selectedId);
        if (cancelled) return;
        if (result.error) {
          setDetailError(result.error);
        } else {
          setDetail(result.data);
        }
      } catch (err) {
        if (!cancelled) {
          setDetailError(
            err instanceof Error ? err.message : 'Gagal memuat detail sesi.',
          );
        }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedId, detailReloadKey]);

  if (selectedId) {
    return (
      <SessionDetailView
        detail={detail}
        loading={detailLoading}
        error={detailError}
        onBack={() => setSelectedId(null)}
        onRetry={() => setDetailReloadKey((key) => key + 1)}
      />
    );
  }

  return (
    <div>
      <SectionTitle note="Terbaru di atas">Riwayat Permainan</SectionTitle>

      {loading ? (
        <Spinner label="Memuat riwayat…" />
      ) : error ? (
        <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : entries.length === 0 ? (
        <EmptyState
          title="Belum ada riwayat. Main dulu ceritanya!"
          hint="Setiap permainan yang kamu mulai akan tercatat di sini."
        />
      ) : (
        <ul className="space-y-2">
          {entries.map(({ session, result }) => (
            <li key={session.id}>
              <button
                type="button"
                onClick={() => setSelectedId(session.id)}
                className="w-full text-left bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-3 py-2.5 hover:bg-[#F2EDE0] cursor-pointer"
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-[11px] font-bold text-[#525B54] tabular-nums">
                    {formatDateTime(
                      session.completed_at ?? session.started_at,
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <StatusChip status={session.status} />
                    <Chip tone="neutral">
                      {result?.final_grade ?? session.final_grade ?? '—'}
                    </Chip>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-xs text-[#525B54]">
                    Spot tuntas:{' '}
                    <strong className="text-[#1E2420] tabular-nums">
                      {result?.completed_spots ?? session.completed_spots ?? 0}/
                      {CANONICAL.TOTAL_SPOTS}
                    </strong>
                  </span>
                  <span className="font-hand text-2xl font-bold text-[#2F5D3A] tabular-nums leading-none">
                    {formatScore(result?.total_score ?? session.total_score)}
                    <span className="text-[10px] font-sans font-semibold text-[#525B54] ml-1">
                      total
                    </span>
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SessionDetailView({
  detail,
  loading,
  error,
  onBack,
  onRetry,
}: {
  detail: SessionDetail | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onRetry: () => void;
}) {
  const surveys = detail ? normalizeSurveys(detail.surveys) : [];
  const reflections = detail ? normalizeReflections(detail.reflections) : [];
  const answers = detail ? normalizeAnswers(detail.answers) : [];

  return (
    <div>
      <button type="button" onClick={onBack} className={MINI_BUTTON_CLASS}>
        ← Kembali ke Riwayat
      </button>

      {loading ? (
        <Spinner label="Memuat detail sesi…" />
      ) : error ? (
        <div className="mt-3">
          <ErrorBox message={error} onRetry={onRetry} />
        </div>
      ) : !detail ? (
        <div className="mt-3">
          <EmptyState title="Detail sesi tidak ditemukan." />
        </div>
      ) : (
        <div className="mt-3 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#525B54]">
                Detail Sesi
              </p>
              <p className="text-sm font-bold text-[#1E2420] tabular-nums">
                {formatDateTime(
                  detail.session.completed_at ?? detail.session.started_at,
                )}
              </p>
            </div>
            <StatusChip status={detail.session.status} />
          </div>

          {/* Score summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                [
                  'Tanggung Jawab',
                  formatScore(
                    detail.result?.responsibility_score ??
                      detail.session.responsibility_score,
                  ),
                ],
                [
                  'Kebersihan',
                  formatScore(
                    detail.result?.cleanliness_score ??
                      detail.session.cleanliness_score,
                  ),
                ],
                [
                  'Total',
                  formatScore(
                    detail.result?.total_score ?? detail.session.total_score,
                  ),
                ],
                [
                  'Peringkat',
                  detail.result?.final_grade ??
                    detail.session.final_grade ??
                    '—',
                ],
              ] as Array<[string, string]>
            ).map(([label, value]) => (
              <div
                key={label}
                className="bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-2.5 py-2"
              >
                <p className="text-[9px] font-bold uppercase tracking-wider text-[#525B54] leading-tight">
                  {label}
                </p>
                <p className="font-hand text-2xl font-bold text-[#2F5D3A] tabular-nums leading-none mt-1">
                  {value}
                </p>
              </div>
            ))}
          </div>

          {/* Answers */}
          <section>
            <SectionTitle note={`${answers.length} jawaban`}>
              Jawaban Cerita
            </SectionTitle>
            {answers.length === 0 ? (
              <EmptyState title="Tidak ada jawaban tercatat." />
            ) : (
              <ol className="space-y-2">
                {answers.map((answer, index) => (
                  <li
                    key={`${answer.questionTitle}-${answer.answerOrder}-${index}`}
                    className="bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-3 py-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#525B54]">
                          #{answer.answerOrder} · {answer.questionTitle}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-[#1E2420] leading-snug">
                          {answer.optionLabel
                            ? `${answer.optionLabel}. `
                            : ''}
                          {answer.optionText}
                        </p>
                      </div>
                      <Chip
                        tone={answer.scoreDelta >= 0 ? 'positive' : 'negative'}
                      >
                        {answer.scoreDelta >= 0 ? '+' : ''}
                        {answer.scoreDelta}
                      </Chip>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Surveys */}
          <section>
            <SectionTitle>Survei Kesadaran</SectionTitle>
            {surveys.length === 0 ? (
              <EmptyState title="Belum ada data survei." />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {surveys.map((survey) => (
                  <div
                    key={survey.phase}
                    className="bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-3 py-2"
                  >
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#525B54]">
                      {survey.phase === 'pre' ? 'Sebelum bermain' : 'Sesudah bermain'}
                    </p>
                    <p className="text-sm font-semibold text-[#1E2420] mt-0.5">
                      {surveyLabel(survey.answer)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Reflections */}
          <section>
            <SectionTitle note="Hanya kamu yang bisa melihat">
              Refleksi Personal
            </SectionTitle>
            {reflections.length === 0 ? (
              <EmptyState title="Belum ada refleksi tersimpan." />
            ) : (
              <div className="space-y-2">
                {reflections.map((reflection, index) => (
                  <div
                    key={`${reflection.key}-${index}`}
                    className="bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-3 py-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#525B54]">
                        {reflectionLabel(reflection.key)}
                      </p>
                      {!reflection.isPublic && (
                        <Chip tone="muted">Privat</Chip>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[#1E2420] leading-relaxed whitespace-pre-wrap">
                      {reflection.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
