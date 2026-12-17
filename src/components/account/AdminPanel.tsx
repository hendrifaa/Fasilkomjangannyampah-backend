import { useEffect, useState } from 'react';
import { getAdminAnalytics } from '../../backend';
import type { AdminAnalytics } from '../../backend/types';
import {
  EmptyState,
  ErrorBox,
  SectionTitle,
  Spinner,
  formatScore,
} from './ui';

export function AdminPanel() {
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await getAdminAnalytics();
        if (cancelled) return;
        if (result.error) {
          setError(result.error);
        } else {
          setData(result.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat analitik.',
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

  if (loading) return <Spinner label="Memuat analitik admin…" />;

  if (error) {
    if (error.toLowerCase().includes('not_admin')) {
      return (
        <div className="text-center border-2 border-[#B4552D] bg-[#FAECE5] rounded-[3px] px-4 py-9">
          <p className="font-hand text-6xl font-bold text-[#B4552D] leading-none">
            403
          </p>
          <p className="mt-2 text-sm font-extrabold text-[#1E2420]">
            Akses ditolak
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#525B54]">
            Halaman ini hanya untuk admin.
          </p>
        </div>
      );
    }
    return <ErrorBox message={error} onRetry={() => setReloadKey((k) => k + 1)} />;
  }

  if (!data) {
    return <EmptyState title="Belum ada data analitik." />;
  }

  const statCards: Array<{ label: string; value: string }> = [
    { label: 'Pemain Terdaftar', value: formatScore(data.total_players) },
    { label: 'Total Sesi', value: formatScore(data.total_sessions) },
    { label: 'Selesai', value: formatScore(data.completed_sessions) },
    { label: 'Berjalan', value: formatScore(data.in_progress_sessions) },
    { label: 'Berhenti', value: formatScore(data.abandoned_sessions) },
    { label: 'Rata-rata Skor', value: formatScore(data.average_score) },
    {
      label: 'Rata-rata Tanggung Jawab',
      value: formatScore(data.average_responsibility),
    },
    {
      label: 'Rata-rata Kebersihan',
      value: formatScore(data.average_cleanliness),
    },
  ];

  return (
    <div className="space-y-5">
      <section>
        <SectionTitle>Ringkasan</SectionTitle>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {statCards.map((card) => (
            <div
              key={card.label}
              className="bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] px-2.5 py-2"
            >
              <p className="text-[9px] font-bold uppercase tracking-wider text-[#525B54] leading-tight">
                {card.label}
              </p>
              <p className="font-hand text-2xl font-bold text-[#2F5D3A] tabular-nums leading-none mt-1">
                {card.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle note="Urut dari yang paling sering">
          Jawaban Paling Sering Dipilih
        </SectionTitle>
        {data.top_answers.length === 0 ? (
          <EmptyState title="Belum ada jawaban tercatat." />
        ) : (
          <div className="overflow-x-auto border-2 border-[#1E2420] rounded-[3px] bg-[#FFFDF5]">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead>
                <tr className="bg-[#EAE3D2] text-[10px] uppercase tracking-wider text-[#525B54]">
                  <th className="px-3 py-2 font-extrabold">Pertanyaan</th>
                  <th className="px-3 py-2 font-extrabold">Pilihan</th>
                  <th className="px-3 py-2 font-extrabold">Teks Jawaban</th>
                  <th className="px-3 py-2 font-extrabold text-right">Jumlah</th>
                  <th className="px-3 py-2 font-extrabold text-right">Persen</th>
                </tr>
              </thead>
              <tbody className="divide-y-2 divide-[#EAE3D2]">
                {data.top_answers.map((answer, index) => (
                  <tr
                    key={`${answer.question_id}-${answer.option_label}-${index}`}
                  >
                    <td className="px-3 py-2 font-bold text-[#1E2420]">
                      {answer.question_id}
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 border-2 border-[#1E2420] rounded-[3px] bg-[#F7F3E9] font-extrabold">
                        {answer.option_label}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[#1E2420] leading-snug">
                      {answer.option_text}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold">
                      {answer.pick_count}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold text-[#2F5D3A]">
                      {answer.pick_percent.toFixed(1).replace('.', ',')}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
