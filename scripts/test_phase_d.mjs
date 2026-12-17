import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)) {
  const idx = line.indexOf('=');
  if (idx > 0 && !line.trim().startsWith('#')) {
    process.env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}

function loadTsModule(relPath) {
  const fullPath = path.join(process.cwd(), relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transpiled);
  fn(
    mod.exports,
    (id) => {
      if (id.startsWith('./') || id.startsWith('../')) {
        const resolved = path.resolve(path.dirname(fullPath), id);
        if (fs.existsSync(`${resolved}.ts`)) {
          return loadTsModule(path.relative(process.cwd(), `${resolved}.ts`));
        }
      }
      return require(id);
    },
    mod,
    fullPath,
    path.dirname(fullPath)
  );
  return mod.exports;
}

const pgMod = loadTsModule('lib/postgres.ts');
const pool = pgMod.getPgPool();
assert.ok(pool, 'Postgres must be configured');

const testKey = `phase_d_test_${Date.now()}`;

try {
  // 1. First "process" instance increments rate limit twice (limit = 3)
  const rlMod1 = loadTsModule('lib/rateLimitPg.ts');
  const r1 = await rlMod1.checkRateLimitPersisted(testKey, 3, 60_000);
  const r2 = await rlMod1.checkRateLimitPersisted(testKey, 3, 60_000);
  assert.equal(r1.persisted, true);
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 1);

  // 2. Simulate cold-start / new serverless process by loading a fresh module instance
  const rlMod2 = loadTsModule('lib/rateLimitPg.ts');
  const r3 = await rlMod2.checkRateLimitPersisted(testKey, 3, 60_000);
  assert.equal(r3.allowed, true);
  assert.equal(r3.remaining, 0);

  // 4th request exceeds limit=3 -> must block (HTTP 429 condition)
  const r4 = await rlMod2.checkRateLimitPersisted(testKey, 3, 60_000);
  assert.equal(r4.allowed, false, '4th request must be rate-limited after simulated restart');
  console.log('PASS [1/2]: Persisted rate limit survives simulated restart & enforces limit');

  // 3. Test 80% quota warning from persisted DB row (fresh module instance reads DB)
  const qtMod1 = loadTsModule('lib/quotaTracker.ts');
  const today = qtMod1.todayUtcDate();
  await pool.query(
    `insert into public.provider_quotas (provider, usage_date, used_units, daily_limit)
     values ('goplus', $1::date, 24000, 30000)
     on conflict (provider, usage_date) do update set used_units = 24000, daily_limit = 30000`,
    [today]
  );

  const qtMod2 = loadTsModule('lib/quotaTracker.ts');
  const warnings = await qtMod2.getQuotaWarningsPersisted();
  const goplus = warnings.find((w) => w.provider === 'goplus');
  assert.ok(goplus, 'goplus quota row must be returned');
  assert.equal(goplus.persisted, true);
  assert.equal(goplus.percent, 80);
  assert.equal(goplus.warning, true, '80% usage must trigger warning=true');
  console.log('PASS [2/2]: Persisted quota warning triggers at 80% in /api/status helper');
} finally {
  // Cleanup test fixtures so live DB stays clean
  await pool.query(`delete from public.rate_limits where rate_key = $1`, [testKey]);
  await pool.query(`delete from public.provider_quotas where provider = 'goplus' and used_units = 24000`);
  await pool.end();
}

console.log('ALL PHASE D PERSISTENCE TESTS PASSED (2/2)');
