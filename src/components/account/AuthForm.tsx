import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../backend';
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
} from './ui';

type AuthMode = 'login' | 'register';

interface AuthFormProps {
  /** Shown above the form (e.g. when opened from Riwayat while signed out). */
  note?: string;
  /** Called after a successful sign-in / sign-up that already has a session. */
  onSignedIn?: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_.]+$/;

export function AuthForm({ note, onSignedIn }: AuthFormProps) {
  const { signIn, signUp } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (next: AuthMode) => {
    if (next === mode) return;
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const validate = (): string | null => {
    if (!email.trim()) return 'Email wajib diisi.';
    if (!EMAIL_RE.test(email.trim())) return 'Format email belum benar.';
    if (!password) return 'Password wajib diisi.';
    if (password.length < 6) return 'Password minimal 6 karakter.';
    if (mode === 'register') {
      if (username.trim().length < 3) return 'Username minimal 3 karakter.';
      if (!USERNAME_RE.test(username.trim()))
        return 'Username hanya boleh huruf, angka, titik, dan garis bawah.';
      if (!displayName.trim()) return 'Nama tampilan wajib diisi.';
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const validationError = validate();
    if (validationError) {
      setInfo(null);
      setError(validationError);
      return;
    }

    setSubmitting(true);
    setError(null);
    setInfo(null);

    try {
      const result =
        mode === 'login'
          ? await signIn(email.trim(), password)
          : await signUp({
              email: email.trim(),
              password,
              username: username.trim(),
              displayName: displayName.trim(),
            });

      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.needsConfirmation) {
        setInfo(
          'Akun berhasil dibuat. Cek email kamu untuk konfirmasi, lalu masuk.',
        );
        setMode('login');
        setPassword('');
        return;
      }
      onSignedIn?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan. Coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="flex gap-1.5 mb-4" role="group" aria-label="Mode akun">
        {(
          [
            ['login', 'Masuk'],
            ['register', 'Daftar'],
          ] as Array<[AuthMode, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => switchMode(id)}
            className={`flex-1 min-h-9 px-3 py-1.5 text-xs font-bold border-2 border-[#1E2420] rounded-[3px] cursor-pointer ${
              mode === id
                ? 'bg-[#2F5D3A] text-[#FFFDF5]'
                : 'bg-[#FFFDF5] text-[#1E2420] hover:bg-[#EAE3D2]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {note && (
        <p className="mb-3 text-xs leading-relaxed text-[#525B54] bg-[#FFFDF5] border-2 border-dashed border-[#C8BC9D] rounded-[3px] px-3 py-2">
          {note}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <label className="block">
          <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#525B54] mb-1">
            Email
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@email.com"
            autoComplete="email"
            className={INPUT_CLASS}
          />
        </label>

        <label className="block">
          <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#525B54] mb-1">
            Password
          </span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              mode === 'register' ? 'Minimal 6 karakter' : 'Password kamu'
            }
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            className={INPUT_CLASS}
          />
        </label>

        {mode === 'register' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#525B54] mb-1">
                Username
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="raka_fasilkom"
                autoComplete="username"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#525B54] mb-1">
                Nama Tampilan
              </span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Raka Pratama"
                autoComplete="name"
                className={INPUT_CLASS}
              />
            </label>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="text-xs font-semibold text-[#B4552D] bg-[#FAECE5] border-2 border-[#B4552D] rounded-[3px] px-3 py-2 leading-relaxed"
          >
            {error}
          </p>
        )}
        {info && (
          <p
            role="status"
            className="text-xs font-semibold text-[#2F5D3A] bg-[#EAF3EC] border-2 border-[#2F5D3A] rounded-[3px] px-3 py-2 leading-relaxed"
          >
            {info}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className={`${PRIMARY_BUTTON_CLASS} w-full`}
        >
          {submitting
            ? 'Memproses…'
            : mode === 'login'
              ? 'Masuk'
              : 'Daftar'}
        </button>
      </form>

      <p className="mt-4 pt-3 border-t-2 border-dashed border-[#C8BC9D] text-[11px] leading-relaxed text-[#525B54]">
        Data kamu hanya dipakai untuk menyimpan riwayat &amp; papan peringkat.
      </p>
    </div>
  );
}
