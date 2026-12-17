import { useEffect, useState } from 'react';
import {
  getAdminReflectionEntries,
  getAdminSurveyAnalytics,
} from '../../backend';
import type {
  AdminReflectionPage,
  AdminSurveyAnalytics,
  ReflectionKey,
  SurveyAnswerValue,
  SurveyDateRange,
  SurveyDistributionRow,
  SurveyTransitionRow,
} from '../../backend/types';
import {
  CARD_CLASS,
  Chip,
  EmptyState,
  ErrorBox,
  INPUT_CLASS,
  SECONDARY_BUTTON_CLASS,
  SectionTitle,
  Spinner,
  formatDateTime,
} from './ui';

// ---------------------------------------------------------------------------
// Real survey content - copied from StartScreen.tsx / EndScreen.tsx so the
// dashboard describes exactly what players were asked. Nothing is invented.
// ---------------------------------------------------------------------------

const PRE_QUESTION = 'Biasa merapikan meja sebelum pergi?';

const POST_QUESTION =
  'Setelah mengikuti hari Raka di kampus, apakah kamu akan merapikan meja/area sebelum pergi?';

const PRE_LABELS: Record<SurveyAnswerValue, string> = {
  ya_selalu: 'Ya, selalu',
  kadang: 'Kadang-kadang',
  belum: 'Belum terbiasa',
};

const POST_LABELS: Record<SurveyAnswerValue, string> = {
  ya_selalu: 'Ya, akan selalu merapikan',
  kadang: 'Akan berusaha lebih rutin',
  belum: 'Belum yakin',
};

const ANSWER_ORDER: SurveyAnswerValue[] = ['ya_selalu', 'kadang', 'belum'];

const SHORT_LABELS: Record<SurveyAnswerValue, string> = {
  ya_selalu: 'Ya',
  kadang: 'Kadang',
  belum: 'Belum',
};

const REFLECTION_QUESTIONS: Array<{
  key: ReflectionKey;
  short: string;
  full: string;
}> = [
  {
    key: 'feelingOthersTrash',
    short: 'Perasaan saat membereskan',
    full:
      'Apa yang kamu rasakan saat membereskan tempat yang ditinggalkan orang lain?',
  },
  {
    key: 'habitToChange',
    short: 'Kebiasaan yang akan diubah',
    full:
      'Apa satu kebiasaan merapikan tempat yang akan kamu ubah mulai hari ini?',
  },
  {
    key: 'whyUserResponsibility',
    short: 'Alasan tanggung jawab bersama',
    full:
      'Kenapa kebersihan dan kerapian fasilitas bersama adalah tanggung jawab pengguna?',
  },
];

const DASH = '\u2014';
const PAGE_SIZE = 10;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function pct(value: number): string {
  return `${value.toFixed(1).replace('.', ',')}%`;
}

function avg(value: number | null): string {
  return value === null ? DASH : value.toFixed(2).replace('.', ',');
}

function score(value: number | null): string {
  return value === null ? DASH : value.toFixed(1).replace('.', ',');
}

function isoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Local start of the chosen day, as an ISO timestamp for the RPC. */
function startOfDay(day: string): string | null {
  if (!day) return null;
  const date = new Date(`${day}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Local end of the chosen day, as an ISO timestamp for the RPC. */
function endOfDay(day: string): string | null {
  if (!day) return null;
  const date = new Date(`${day}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function countFor(
  rows: SurveyDistributionRow[],
  answer: SurveyAnswerValue,
): SurveyDistributionRow {
  return (
    rows.find((row) => row.answer === answer) ?? {
      answer,
      count: 0,
      percent: 0,
    }
  );
}

function transitionFor(
  rows: SurveyTransitionRow[],
  pre: SurveyAnswerValue,
  post: SurveyAnswerValue,
): number {
  return (
    rows.find((row) => row.pre_answer === pre && row.post_answer === post)
      ?.count ?? 0
  );
}

// ---------------------------------------------------------------------------
// Presentational atoms
// ---------------------------------------------------------------------------

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className={`${CARD_CLASS} px-3 py-2.5`}>
      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#525B54] leading-tight">
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold text-[#1E2420] leading-none">
        {value}
      </p>
      {hint && (
        <p className="mt-1 text-[10px] font-semibold text-[#7D857F] leading-tight">
          {hint}
        </p>
      )}
    </div>
  );
}

function BarRow({
  label,
  count,
  percent,
  color,
}: {
  label: string;
  count: number;
  percent: number;
  color: string;
}) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-bold text-[#1E2420] leading-tight">
          {label}
        </span>
        <span className="shrink-0 text-[10px] font-semibold text-[#525B54] tabular-nums">
          {count} &middot; {pct(percent)}
        </span>
      </div>
      <div
        className="mt-1 h-3 w-full bg-[#EAE3D2] border border-[#C8BC9D] rounded-[2px] overflow-hidden"
        role="img"
        aria-label={`${label}: ${count} jawaban, ${pct(percent)}`}
      >
        <div
          className="h-full"
          style={{ width: `${Math.max(0, Math.min(100, percent))}%`, backgroundColor: color }}
        />
      </div>
    </li>
  );
}

function DistributionBlock({
  title,
  question,
  rows,
  labels,
  color,
  total,
}: {
  title: string;
  question: string;
  rows: SurveyDistributionRow[];
  labels: Record<SurveyAnswerValue, string>;
  color: string;
  total: number;
}) {
  return (
    <div className="border-2 border-[#C8BC9D] bg-[#FFFDF5] rounded-[3px] px-3 py-3">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#B4552D]">
        {title}
      </p>
      <p className="text-[11px] font-bold text-[#1E2420] leading-snug mt-0.5">
        {question}
      </p>
      {total === 0 ? (
        <p className="mt-2 text-[11px] text-[#7D857F]">
          Belum ada jawaban untuk fase ini.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {ANSWER_ORDER.map((answer) => {
            const row = countFor(rows, answer);
            return (
              <BarRow
                key={answer}
                label={labels[answer]}
                count={row.count}
                percent={row.percent}
                color={color}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main panel
// ---------------------------------------------------------------------------

export function SurveyResultsPanel() {
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [range, setRange] = useState<SurveyDateRange>({});
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState<AdminSurveyAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [question, setQuestion] = useState<ReflectionKey | 'all'>('all');
  const [publicOnly, setPublicOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [refPage, setRefPage] = useState<AdminReflectionPage | null>(null);
  const [refLoading, setRefLoading] = useState(true);
  const [refError, setRefError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      const result = await getAdminSurveyAnalytics(range);
      if (cancelled) return;
      if (result.error) {
        setError(result.error);
        setData(null);
      } else {
        setData(result.data);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [range, reloadKey]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setRefLoading(true);
      setRefError(null);
      const result = await getAdminReflectionEntries({
        range,
        question: question === 'all' ? null : question,
        publicOnly,
        limit: PAGE_SIZE,
        offset,
      });
      if (cancelled) return;
      if (result.error) {
        setRefError(result.error);
        setRefPage(null);
      } else {
        setRefPage(result.data);
      }
      setRefLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [range, question, publicOnly, offset, reloadKey]);

  const applyRange = () => {
    setRange({ from: startOfDay(fromInput), to: endOfDay(toInput) });
    setOffset(0);
  };

  const usePreset = (days: number | null) => {
    if (days === null) {
      setFromInput('');
      setToInput('');
      setRange({});
      setOffset(0);
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - (days - 1));
    const startDay = isoDay(start);
    const endDay = isoDay(end);
    setFromInput(startDay);
    setToInput(endDay);
    setRange({ from: startOfDay(startDay), to: endOfDay(endDay) });
    setOffset(0);
  };

  const summary = data?.summary;
  const awareness = data?.awareness;
  const reflections = data?.reflections;
  const comparison = data?.survey_vs_gameplay;
  const trend = data?.daily_trend ?? [];
  const trendMax = trend.reduce(
    (max, point) => Math.max(max, point.pre, point.post),
    0,
  );

  const hasAnyAnswer = (summary?.total_answers ?? 0) > 0;
  const refTotal = refPage?.total ?? 0;
  const refPageIndex = Math.floor(offset / PAGE_SIZE) + 1;
  const refPageCount = Math.max(1, Math.ceil(refTotal / PAGE_SIZE));

  return (
    <div className="space-y-5">
      {/* ---------------------------------------------------------------- */}
      {/* Filters                                                          */}
      {/* ---------------------------------------------------------------- */}
      <section>
        <SectionTitle note="Waktu kirim jawaban (created_at)">
          Filter data
        </SectionTitle>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[8.5rem]">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-[#525B54] mb-1">
              Dari tanggal
            </span>
            <input
              type="date"
              value={fromInput}
              onChange={(event) => setFromInput(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex-1 min-w-[8.5rem]">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-[#525B54] mb-1">
              Sampai tanggal
            </span>
            <input
              type="date"
              value={toInput}
              onChange={(event) => setToInput(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <button
            type="button"
            onClick={applyRange}
            className={SECONDARY_BUTTON_CLASS}
          >
            Terapkan
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => usePreset(7)}
            className={SECONDARY_BUTTON_CLASS}
          >
            7 hari
          </button>
          <button
            type="button"
            onClick={() => usePreset(30)}
            className={SECONDARY_BUTTON_CLASS}
          >
            30 hari
          </button>
          <button
            type="button"
            onClick={() => usePreset(null)}
            className={SECONDARY_BUTTON_CLASS}
          >
            Semua waktu
          </button>
        </div>

        {data && (
          <p className="mt-2 text-[10px] text-[#7D857F] leading-relaxed">
            Rentang aktif: {formatDateTime(data.range.from)} &ndash;{' '}
            {formatDateTime(data.range.to)}
          </p>
        )}
      </section>

      {error && (
        <ErrorBox message={error} onRetry={() => setReloadKey((n) => n + 1)} />
      )}

      {loading && !data ? (
        <Spinner label="Memuat hasil survei\u2026" />
      ) : (
        <>
          {/* ------------------------------------------------------------ */}
          {/* Summary cards                                                */}
          {/* ------------------------------------------------------------ */}
          <section>
            <SectionTitle note="user_surveys">Ringkasan responden</SectionTitle>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Stat
                label="Total responden"
                value={summary?.total_respondents ?? 0}
                hint="pemain unik"
              />
              <Stat
                label="Jawaban masuk"
                value={summary?.total_answers ?? 0}
                hint={`${summary?.pre_count ?? 0} sebelum / ${summary?.post_count ?? 0} sesudah`}
              />
              <Stat
                label="Survei lengkap"
                value={summary?.completed_surveys ?? 0}
                hint="sebelum + sesudah"
              />
              <Stat
                label="Refleksi"
                value={reflections?.total ?? 0}
                hint={`${reflections?.public_count ?? 0} publik`}
              />
            </div>
          </section>

          {!hasAnyAnswer && (
            <EmptyState
              title="Belum ada jawaban survei pada rentang ini"
              hint="Coba lebarkan rentang tanggal atau pilih Semua waktu. Angka akan muncul otomatis setelah pemain mengisi survei sebelum/sesudah bermain."
            />
          )}

          {/* ------------------------------------------------------------ */}
          {/* Distributions                                                */}
          {/* ------------------------------------------------------------ */}
          {hasAnyAnswer && (
            <section>
              <SectionTitle note="persentase per fase">
                Distribusi jawaban
              </SectionTitle>
              <div className="grid gap-2 sm:grid-cols-2">
                <DistributionBlock
                  title="Sebelum bermain"
                  question={PRE_QUESTION}
                  rows={data?.pre_distribution ?? []}
                  labels={PRE_LABELS}
                  color="#2F5D3A"
                  total={summary?.pre_count ?? 0}
                />
                <DistributionBlock
                  title="Sesudah bermain"
                  question={POST_QUESTION}
                  rows={data?.post_distribution ?? []}
                  labels={POST_LABELS}
                  color="#B4552D"
                  total={summary?.post_count ?? 0}
                />
              </div>
            </section>
          )}

          {/* ------------------------------------------------------------ */}
          {/* Awareness change                                             */}
          {/* ------------------------------------------------------------ */}
          <section>
            <SectionTitle note="skala 0-2, hanya sesi yang mengisi keduanya">
              Perubahan kesadaran
            </SectionTitle>
            {(awareness?.paired_count ?? 0) === 0 ? (
              <EmptyState
                title="Belum ada sesi dengan survei sebelum dan sesudah"
                hint="Perbandingan butuh satu sesi yang mengisi kedua fase."
              />
            ) : (
              <div className={`${CARD_CLASS} px-3 py-3`}>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#525B54]">
                      Sebelum
                    </p>
                    <p className="text-xl font-bold text-[#2F5D3A]">
                      {avg(awareness?.pre_average ?? null)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#525B54]">
                      Sesudah
                    </p>
                    <p className="text-xl font-bold text-[#B4552D]">
                      {avg(awareness?.post_average ?? null)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#525B54]">
                      Selisih
                    </p>
                    <p className="text-xl font-bold text-[#1E2420]">
                      {awareness?.delta === null || awareness?.delta === undefined
                        ? DASH
                        : `${awareness.delta > 0 ? '+' : ''}${avg(awareness.delta)}`}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[10px] font-semibold text-[#7D857F] text-center">
                  Dihitung dari {awareness?.paired_count ?? 0} sesi berpasangan
                  (ya selalu = 2, kadang = 1, belum = 0)
                </p>
              </div>
            )}
          </section>

          {/* ------------------------------------------------------------ */}
          {/* Transition matrix                                            */}
          {/* ------------------------------------------------------------ */}
          <section>
            <SectionTitle note="baris = sebelum, kolom = sesudah">
              Perpindahan jawaban
            </SectionTitle>
            {(data?.transitions.length ?? 0) === 0 ? (
              <EmptyState
                title="Belum ada perpindahan yang bisa dihitung"
                hint="Perlu sesi yang mengisi survei sebelum dan sesudah."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr>
                      <th className="text-left font-extrabold uppercase tracking-wide text-[10px] text-[#525B54] px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#EAE3D2]">
                        Sebelum \
                      </th>
                      {ANSWER_ORDER.map((answer) => (
                        <th
                          key={answer}
                          className="text-center font-extrabold uppercase tracking-wide text-[10px] text-[#525B54] px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#EAE3D2]"
                        >
                          {SHORT_LABELS[answer]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ANSWER_ORDER.map((pre) => (
                      <tr key={pre}>
                        <th className="text-left font-bold text-[#1E2420] px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#FFFDF5]">
                          {PRE_LABELS[pre]}
                        </th>
                        {ANSWER_ORDER.map((post) => {
                          const value = transitionFor(
                            data?.transitions ?? [],
                            pre,
                            post,
                          );
                          return (
                            <td
                              key={post}
                              className={`text-center px-2 py-1.5 border-2 border-[#C8BC9D] tabular-nums ${
                                value > 0
                                  ? 'bg-[#EAF3EC] font-bold text-[#2F5D3A]'
                                  : 'bg-[#FFFDF5] text-[#C8BC9D]'
                              }`}
                            >
                              {value > 0 ? value : DASH}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* ------------------------------------------------------------ */}
          {/* Survey vs gameplay                                           */}
          {/* ------------------------------------------------------------ */}
          <section>
            <SectionTitle note="game_results per sesi">
              Survei dibanding hasil bermain
            </SectionTitle>
            {(comparison?.respondents.count ?? 0) === 0 &&
            (comparison?.non_respondents.count ?? 0) === 0 ? (
              <EmptyState
                title="Belum ada sesi selesai yang bisa dibandingkan"
                hint="Perbandingan butuh game_results dari sesi yang sudah tamat."
              />
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Stat
                    label="Responden bermain"
                    value={comparison?.respondents.count ?? 0}
                    hint={`rata-rata ${score(
                      comparison?.respondents.average_total_score ?? null,
                    )}`}
                  />
                  <Stat
                    label="Tanpa survei"
                    value={comparison?.non_respondents.count ?? 0}
                    hint={`rata-rata ${score(
                      comparison?.non_respondents.average_total_score ?? null,
                    )}`}
                  />
                </div>

                {(comparison?.by_pre_answer.length ?? 0) > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr>
                          {[
                            'Jawaban sebelum',
                            'Pemain',
                            'Skor total',
                            'Tanggung jawab',
                            'Kebersihan',
                          ].map((head) => (
                            <th
                              key={head}
                              className="text-left font-extrabold uppercase tracking-wide text-[10px] text-[#525B54] px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#EAE3D2] whitespace-nowrap"
                            >
                              {head}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {ANSWER_ORDER.map((answer) => {
                          const row = comparison?.by_pre_answer.find(
                            (item) => item.answer === answer,
                          );
                          return (
                            <tr key={answer}>
                              <th className="text-left font-bold text-[#1E2420] px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#FFFDF5] whitespace-nowrap">
                                {PRE_LABELS[answer]}
                              </th>
                              <td className="px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#FFFDF5] tabular-nums text-center">
                                {row?.players ?? DASH}
                              </td>
                              <td className="px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#FFFDF5] tabular-nums text-center">
                                {score(row?.average_total_score ?? null)}
                              </td>
                              <td className="px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#FFFDF5] tabular-nums text-center">
                                {score(row?.average_responsibility ?? null)}
                              </td>
                              <td className="px-2 py-1.5 border-2 border-[#C8BC9D] bg-[#FFFDF5] tabular-nums text-center">
                                {score(row?.average_cleanliness ?? null)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ------------------------------------------------------------ */}
          {/* Daily trend                                                  */}
          {/* ------------------------------------------------------------ */}
          <section>
            <SectionTitle note="maksimal 30 hari terakhir pada rentang">
              Tren harian
            </SectionTitle>
            {trend.length === 0 ? (
              <EmptyState title="Belum ada data harian" />
            ) : (
              <ul className="space-y-2">
                {trend.map((point) => (
                  <li key={point.date}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#1E2420]">
                        {point.date}
                      </span>
                      <span className="text-[10px] font-semibold text-[#525B54] tabular-nums">
                        sebelum {point.pre} &middot; sesudah {point.post}
                      </span>
                    </div>
                    <div className="mt-1 flex gap-1">
                      <div className="h-2.5 flex-1 bg-[#EAE3D2] border border-[#C8BC9D] rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-[#2F5D3A]"
                          style={{
                            width: trendMax
                              ? `${(point.pre / trendMax) * 100}%`
                              : '0%',
                          }}
                        />
                      </div>
                      <div className="h-2.5 flex-1 bg-[#EAE3D2] border border-[#C8BC9D] rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-[#B4552D]"
                          style={{
                            width: trendMax
                              ? `${(point.post / trendMax) * 100}%`
                              : '0%',
                          }}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ------------------------------------------------------------ */}
          {/* Reflections                                                  */}
          {/* ------------------------------------------------------------ */}
          <section>
            <SectionTitle note="user_reflections">
              Refleksi pemain
            </SectionTitle>

            <div className="grid grid-cols-2 gap-2 mb-2">
              <Stat
                label="Total refleksi"
                value={reflections?.total ?? 0}
                hint={`${reflections?.sessions ?? 0} sesi`}
              />
              <Stat
                label="Dibuka publik"
                value={reflections?.public_count ?? 0}
                hint={`${(reflections?.total ?? 0) - (reflections?.public_count ?? 0)} privat`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-2">
              <label className="flex-1 min-w-[11rem]">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-[#525B54] mb-1">
                  Pertanyaan
                </span>
                <select
                  value={question}
                  onChange={(event) => {
                    setQuestion(event.target.value as ReflectionKey | 'all');
                    setOffset(0);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="all">Semua pertanyaan</option>
                  {REFLECTION_QUESTIONS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.short}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 min-h-10 text-[11px] font-bold text-[#1E2420]">
                <input
                  type="checkbox"
                  checked={publicOnly}
                  onChange={(event) => {
                    setPublicOnly(event.target.checked);
                    setOffset(0);
                  }}
                  className="w-4 h-4 accent-[#2F5D3A]"
                />
                Hanya yang publik
              </label>
            </div>

            {refError && (
              <ErrorBox
                message={refError}
                onRetry={() => setReloadKey((n) => n + 1)}
              />
            )}

            {refLoading ? (
              <Spinner label="Memuat refleksi\u2026" compact />
            ) : refTotal === 0 ? (
              <EmptyState
                title="Belum ada refleksi pada filter ini"
                hint="Pemain mengisi lembar refleksi di layar akhir permainan."
              />
            ) : (
              <>
                <ul className="space-y-2">
                  {(refPage?.entries ?? []).map((entry) => {
                    const meta = REFLECTION_QUESTIONS.find(
                      (item) => item.key === entry.reflection_question,
                    );
                    return (
                      <li
                        key={entry.id}
                        className="border-2 border-[#C8BC9D] bg-[#FFFDF5] rounded-[3px] px-3 py-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-extrabold text-[#1E2420]">
                            {entry.display_name?.trim() || entry.username}
                          </span>
                          <span className="text-[10px] font-semibold text-[#7D857F]">
                            @{entry.username}
                          </span>
                          <Chip tone={entry.is_public ? 'positive' : 'muted'}>
                            {entry.is_public ? 'publik' : 'privat'}
                          </Chip>
                          <span className="ml-auto text-[10px] font-semibold text-[#7D857F]">
                            {formatDateTime(entry.created_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-[#B4552D] leading-snug">
                          {meta?.full ?? entry.reflection_question}
                        </p>
                        <p className="mt-1 text-[11px] text-[#1E2420] leading-relaxed whitespace-pre-wrap break-words">
                          {entry.reflection_answer}
                        </p>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOffset((current) => Math.max(0, current - PAGE_SIZE))
                    }
                    disabled={offset === 0}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    Sebelumnya
                  </button>
                  <span className="text-[10px] font-semibold text-[#525B54] tabular-nums">
                    {refPageIndex} / {refPageCount} &middot; {refTotal} refleksi
                  </span>
                  <button
                    type="button"
                    onClick={() => setOffset((current) => current + PAGE_SIZE)}
                    disabled={offset + PAGE_SIZE >= refTotal}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    Berikutnya
                  </button>
                </div>
              </>
            )}
          </section>

          <p className="text-[10px] text-[#7D857F] leading-relaxed border-t-2 border-dashed border-[#C8BC9D] pt-2">
            Data dibaca lewat fungsi admin <code>get_admin_survey_analytics</code>{' '}
            dan <code>get_admin_reflection_entries</code>. Tabel{' '}
            <code>user_surveys</code> dan <code>user_reflections</code> tetap
            memakai RLS pemilik saja; hanya profil berperan admin yang lolos
            pemeriksaan <code>is_admin()</code> di server.
          </p>
        </>
      )}
    </div>
  );
}