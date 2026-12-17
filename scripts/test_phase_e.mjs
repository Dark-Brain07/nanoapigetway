import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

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

const ssrf = loadTsModule('lib/ssrf.ts');

const publicDns = async (host) => {
  if (host === 'evil-rebind.example.com') {
    return [{ address: '127.0.0.1', family: 4 }];
  }
  if (host === 'v6-mapped.example.com') {
    return [{ address: '::ffff:10.0.0.5', family: 6 }];
  }
  return [{ address: '93.184.216.34', family: 4 }];
};

// 1. Direct SSRF targets blocked
for (const badUrl of [
  'http://localhost:3000/api/status',
  'http://127.0.0.1:8080/admin',
  'http://169.254.169.254/latest/meta-data/',
  'http://metadata.google.internal/computeMetadata/v1/',
  'http://10.0.0.1/internal',
  'http://192.168.1.1/router',
  'http://[::1]:3000/',
  'file:///etc/passwd',
]) {
  const res = await ssrf.validateAndResolveUpstreamUrl(badUrl, publicDns);
  assert.equal(res.valid, false, `Expected SSRF block for ${badUrl}`);
}
console.log('PASS [1/5]: Direct localhost/metadata/private-IP/non-HTTP SSRF targets blocked');

// 2. DNS rebinding to private IP or IPv4-mapped IPv6 blocked
const rebindRes = await ssrf.validateAndResolveUpstreamUrl('https://evil-rebind.example.com/hook', publicDns);
assert.equal(rebindRes.valid, false);
assert.match(rebindRes.error, /private\/reserved IP/i);

const v6MappedRes = await ssrf.validateAndResolveUpstreamUrl('https://v6-mapped.example.com/hook', publicDns);
assert.equal(v6MappedRes.valid, false);
console.log('PASS [2/5]: DNS-rebinding & IPv4-mapped IPv6 private resolution blocked');

// 3. Redirect hop to private IP blocked (`redirect: 'manual'`)
const redirectFetch = async (url, init) => {
  assert.equal(init.redirect, 'manual', 'Must enforce redirect: manual');
  if (url === 'https://public.example.com/start') {
    return new Response(null, {
      status: 302,
      headers: { location: 'http://169.254.169.254/latest/meta-data/' },
    });
  }
  throw new Error(`Should never follow redirect to ${url}`);
};

await assert.rejects(
  () =>
    ssrf.safeUpstreamFetch('https://public.example.com/start', {
      dnsLookup: publicDns,
      fetchImpl: redirectFetch,
    }),
  /blocked/i
);
console.log('PASS [3/5]: Redirect hop to 169.254.169.254 blocked via redirect: manual');

// 4. Oversized response rejected
const bigFetch = async () =>
  new Response('x'.repeat(2048), {
    status: 200,
    headers: { 'content-length': '2048' },
  });
await assert.rejects(
  () =>
    ssrf.safeUpstreamFetch('https://public.example.com/big', {
      dnsLookup: publicDns,
      fetchImpl: bigFetch,
      maxBytes: 1024,
    }),
  /max size/i
);
console.log('PASS [4/5]: Oversized upstream response rejected');

// 5. Legitimate public upstream succeeds
const okFetch = async (url) => {
  assert.equal(url, 'https://public.example.com/data');
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};
const okRes = await ssrf.safeUpstreamFetch('https://public.example.com/data', {
  dnsLookup: publicDns,
  fetchImpl: okFetch,
});
assert.equal(okRes.ok, true);
assert.equal(okRes.status, 200);
assert.equal(JSON.parse(okRes.text).ok, true);
console.log('PASS [5/5]: Legitimate public upstream succeeds under SSRF policy');

console.log('ALL PHASE E SSRF TESTS PASSED (5/5)');
