# supabase/tests

Local harness that runs the real migrations against PostgreSQL 18 and asserts
scoring, RPCs, RLS and privacy behaviour.

## Run

```powershell
powershell -ExecutionPolicy Bypass -File ".\supabase\tests\run_tests.ps1"
```

The script:

1. ensures PostgreSQL 18 is reachable on `127.0.0.1:5433` (starts the
   `tyb_pg_start` scheduled task if needed);
2. drops and recreates the `tyb_test` database;
3. applies `stub_supabase.sql` (a local `auth.users` / `auth.uid()` stand-in)
   and then every `supabase/migrations/*.sql` in lexicographic order;
4. runs `test_scoring.sql`, `test_rls.sql` and `test_privacy.sql` with
   `psql -v ON_ERROR_STOP=1`;
5. prints `SUMMARY: PASS` and exits 0, or exits 1 on the first failure.

`stub_supabase.sql` is for local testing only — never apply it to a real
Supabase project.
