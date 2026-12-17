# supabase/tests/run_tests.ps1
# Recreates the tyb_test database, applies the Supabase stub + every migration,
# then runs the assertion suites with psql. Exits 1 on the first failure.
#
# Prerequisite: PostgreSQL 18 running on 127.0.0.1:5433 (scheduled task
# "tyb_pg_start"; the script starts it if it is not reachable).

$ErrorActionPreference = 'Continue'

$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$PgHost = '127.0.0.1'
$PgPort = '5433'
$PgUser = 'postgres'
$TestDb = 'tyb_test'

$env:PGCLIENTENCODING = 'UTF8'

$TestsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SupabaseDir = Split-Path -Parent $TestsDir
$MigrationsDir = Join-Path $SupabaseDir 'migrations'

$script:Failures = 0

function Invoke-PsqlFile {
  param(
    [string]$Label,
    [string]$Database,
    [string]$File
  )

  Write-Host "--- $Label"
  $psqlArgs = @(
    '-h', $PgHost, '-p', $PgPort, '-U', $PgUser, '-d', $Database,
    '-v', 'ON_ERROR_STOP=1', '-q', '-f', $File
  )
  $output = & $Psql @psqlArgs 2>&1 | Out-String
  $code = $LASTEXITCODE

  if ($code -ne 0) {
    if ($output.Trim().Length -gt 0) {
      Write-Host $output.TrimEnd()
    }
    Write-Host "FAIL: $Label (psql exit $code)"
    $script:Failures++
    return $false
  }

  Write-Host "PASS: $Label"
  return $true
}

function Test-PgServer {
  $null = & $Psql -h $PgHost -p $PgPort -U $PgUser -d postgres -tAc 'select 1' 2>&1
  return ($LASTEXITCODE -eq 0)
}

# ---------------------------------------------------------------------------
# 0. PostgreSQL must be reachable
# ---------------------------------------------------------------------------
if (-not (Test-PgServer)) {
  Write-Host 'PostgreSQL 18 test server not reachable; starting scheduled task tyb_pg_start...'
  try {
    Start-ScheduledTask -TaskName 'tyb_pg_start'
  } catch {
    Write-Host "Could not start scheduled task: $_"
  }
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 2
    if (Test-PgServer) { break }
  }
}

if (-not (Test-PgServer)) {
  Write-Host 'FAIL: PostgreSQL 18 is not reachable on 127.0.0.1:5433'
  exit 1
}

# ---------------------------------------------------------------------------
# 1. Drop / create tyb_test
# ---------------------------------------------------------------------------
Write-Host '--- recreating database tyb_test'
$dropOut = & $Psql -h $PgHost -p $PgPort -U $PgUser -d postgres `
  -v ON_ERROR_STOP=1 -q -c "drop database if exists $TestDb with (force);" 2>&1 | Out-String
if ($LASTEXITCODE -ne 0) {
  Write-Host $dropOut.TrimEnd()
  Write-Host 'FAIL: could not drop tyb_test'
  exit 1
}
$createOut = & $Psql -h $PgHost -p $PgPort -U $PgUser -d postgres `
  -v ON_ERROR_STOP=1 -q -c "create database $TestDb;" 2>&1 | Out-String
if ($LASTEXITCODE -ne 0) {
  Write-Host $createOut.TrimEnd()
  Write-Host 'FAIL: could not create tyb_test'
  exit 1
}

# ---------------------------------------------------------------------------
# 2. Supabase stub
# ---------------------------------------------------------------------------
if (-not (Invoke-PsqlFile 'stub_supabase.sql' $TestDb (Join-Path $TestsDir 'stub_supabase.sql'))) {
  Write-Host 'SUMMARY: FAIL (stub)'
  exit 1
}

# ---------------------------------------------------------------------------
# 3. Migrations in lexicographic order, fail fast
# ---------------------------------------------------------------------------
$migrations = Get-ChildItem -Path $MigrationsDir -Filter '*.sql' | Sort-Object Name
if ($migrations.Count -eq 0) {
  Write-Host 'FAIL: no migrations found'
  exit 1
}

foreach ($migration in $migrations) {
  if (-not (Invoke-PsqlFile $migration.Name $TestDb $migration.FullName)) {
    Write-Host 'SUMMARY: FAIL (migration)'
    exit 1
  }
}

# ---------------------------------------------------------------------------
# 4. Assertion suites
# ---------------------------------------------------------------------------
$suites = @('test_scoring.sql', 'test_rls.sql', 'test_privacy.sql')

foreach ($suite in $suites) {
  if (-not (Invoke-PsqlFile $suite $TestDb (Join-Path $TestsDir $suite))) {
    Write-Host "SUMMARY: FAIL ($suite)"
    exit 1
  }
}

# ---------------------------------------------------------------------------
# 5. Summary
# ---------------------------------------------------------------------------
if ($script:Failures -gt 0) {
  Write-Host "SUMMARY: FAIL ($($script:Failures) step(s))"
  exit 1
}

Write-Host 'SUMMARY: PASS (all migrations and assertions green)'
exit 0
