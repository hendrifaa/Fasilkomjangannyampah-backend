import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../backend';
import type { AccountView } from '../../backend/types';
import { AchievementsPanel } from './AchievementsPanel';
import { AdminPanel } from './AdminPanel';
import { AuthForm } from './AuthForm';
import { HistoryPanel } from './HistoryPanel';
import { LeaderboardPanel } from './LeaderboardPanel';
import { ProfilePanel } from './ProfilePanel';
import { PublicProfilePanel } from './PublicProfilePanel';
import { SurveyResultsPanel } from './SurveyResultsPanel';
import { Spinner } from './ui';

/** AccountView + the 'achievements' and admin 'survey' tabs (overlay only). */
type AccountTab = AccountView | 'achievements' | 'survey';

const TABS: Array<{ id: AccountTab; label: string }> = [
  { id: 'profile', label: 'Profil' },
  { id: 'history', label: 'Riwayat' },
  { id: 'leaderboard', label: 'Peringkat' },
  { id: 'achievements', label: 'Penghargaan' },
];

interface AccountOverlayProps {
  view: AccountView;
  /** When set, the overlay shows this player's public profile (read-only). */
  publicUserId?: string | null;
  onClose: () => void;
  /** Called when the player opens a public profile from the leaderboard. */
  onOpenPublicProfile?: (userId: string) => void;
}

function toTab(view: AccountView): AccountTab {
  return view === 'auth' ? 'profile' : view;
}

export function AccountOverlay({
  view,
  publicUserId,
  onClose,
  onOpenPublicProfile,
}: AccountOverlayProps) {
  const { user, profile, loading, signOut } = useAuth();

  const [tab, setTab] = useState<AccountTab>(() => toTab(view));
  const [publicId, setPublicId] = useState<string | null>(
    publicUserId ?? null,
  );

  // External navigation (StartScreen / EndScreen / leaderboard in App).
  useEffect(() => {
    setTab(toTab(view));
  }, [view]);

  useEffect(() => {
    setPublicId(publicUserId ?? null);
  }, [publicUserId]);

  // Escape closes the overlay (capture so it wins over the pause/dev-map keys).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  const showTabs = Boolean(user) && !publicId;
  const isAdmin = profile?.role === 'admin';

  const title = publicId
    ? 'Profil Pemain'
    : user
      ? 'Akun Kamu'
      : 'Masuk';

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#1E2420]/60 overflow-y-auto px-2.5 pt-10 pb-5 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Akun pemain"
    >
      <div className="relative mx-auto w-full max-w-2xl bg-[#F7F3E9] border-2 border-[#1E2420] rounded-[4px] hard-shadow max-h-[88vh] overflow-y-auto overscroll-contain">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#F7F3E9] border-b-2 border-dashed border-[#C8BC9D] px-3.5 sm:px-6 pt-3.5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#525B54]">
                Tinggalkan yang Baik
              </p>
              <h2 className="font-hand text-3xl sm:text-4xl font-bold text-[#1E2420] leading-none mt-0.5">
                {title}
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {user && !publicId && (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="min-h-9 px-2.5 py-1.5 bg-[#FFFDF5] text-[#B4552D] border-2 border-[#1E2420] rounded-[3px] text-xs font-bold hover:bg-[#F3E5DC] cursor-pointer"
                >
                  Keluar
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup panel akun"
                className="w-9 h-9 bg-[#FFFDF5] border-2 border-[#1E2420] rounded-[3px] flex items-center justify-center text-[#1E2420] hover:bg-[#EAE3D2] cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="w-4 h-4"
                  aria-hidden="true"
                >
                  <path d="M6 6L18 18" />
                  <path d="M18 6L6 18" />
                </svg>
              </button>
            </div>
          </div>

          {showTabs && (
            <div
              className="mt-2.5 flex flex-wrap gap-1.5"
              role="tablist"
              aria-label="Bagian akun"
            >
              {TABS.map((item) => (
                <TabButton
                  key={item.id}
                  active={tab === item.id}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                </TabButton>
              ))}
              {isAdmin && (
                <>
                  <TabButton
                    active={tab === 'admin'}
                    onClick={() => setTab('admin')}
                  >
                    Admin
                  </TabButton>
                  <TabButton
                    active={tab === 'survey'}
                    onClick={() => setTab('survey')}
                  >
                    Hasil Survei
                  </TabButton>
                </>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="px-3.5 sm:px-6 py-4 sm:py-5">
          {publicId ? (
            <PublicProfilePanel
              userId={publicId}
              onBack={() => setPublicId(null)}
            />
          ) : loading ? (
            <Spinner label="Memuat akun…" />
          ) : !user ? (
            <AuthForm
              note={
                view !== 'auth'
                  ? 'Masuk dulu untuk membuka riwayat dan profil kamu.'
                  : undefined
              }
              onSignedIn={() => setTab('profile')}
            />
          ) : tab === 'history' ? (
            <HistoryPanel />
          ) : tab === 'leaderboard' ? (
            <LeaderboardPanel
              currentUserId={user.id}
              onOpenProfile={(id) => {
                setPublicId(id);
                onOpenPublicProfile?.(id);
              }}
            />
          ) : tab === 'achievements' ? (
            <AchievementsPanel userId={user.id} />
          ) : tab === 'admin' ? (
            isAdmin ? (
              <AdminPanel />
            ) : (
              <ProfilePanel />
            )
          ) : tab === 'survey' ? (
            isAdmin ? (
              <SurveyResultsPanel />
            ) : (
              <ProfilePanel />
            )
          ) : (
            <ProfilePanel />
          )}
        </div>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`min-h-8 px-2.5 py-1 text-[11px] sm:text-xs font-bold border-2 border-[#1E2420] rounded-[3px] cursor-pointer ${
        active
          ? 'bg-[#2F5D3A] text-[#FFFDF5]'
          : 'bg-[#FFFDF5] text-[#1E2420] hover:bg-[#EAE3D2]'
      }`}
    >
      {children}
    </button>
  );
}
