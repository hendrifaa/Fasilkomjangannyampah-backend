/**
 * Minimal Vite-compatible environment typings.
 *
 * The client modules read `import.meta.env.VITE_SUPABASE_*`, which is provided
 * by Vite at build time. Declaring the shape here lets this backend package be
 * type-checked standalone without pulling in the full `vite` toolchain.
 */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}