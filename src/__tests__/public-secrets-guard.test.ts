import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const guard = join(root, 'scripts/guard-public-secrets.mjs');
const fakeSupabaseSecret = `sb_${'secret'}_${'A'.repeat(24)}`;
const fakeTurnstileSiteKey = `0x4${'A'.repeat(21)}`;
const fakeTurnstileSecret = `0x4${'B'.repeat(32)}`;

function cleanEnv(extra: Record<string, string> = {}) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (key.startsWith('VITE_')) continue;
    if (/(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|TOKEN)/i.test(key)) continue;
    env[key] = value;
  }
  return { ...env, ...extra };
}

function run(args: string[], env: Record<string, string>, cwd = root) {
  return spawnSync(process.execPath, [guard, ...args], { encoding: 'utf8', env, cwd });
}

describe('Public secret guard', () => {
  it('accepts valid public build variables', () => {
    const result = run(['--env'], cleanEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: `sb_${'publishable'}_${'A'.repeat(30)}`,
      VITE_TURNSTILE_SITE_KEY: fakeTurnstileSiteKey,
      VITE_SITE_URL: 'https://aminakids.netlify.app',
    }));
    assert.equal(result.status, 0, result.stderr);
  });

  it('rejects a Supabase secret key placed in a VITE variable without printing it', () => {
    const result = run(['--env'], cleanEnv({ VITE_TURNSTILE_SITE_KEY: fakeSupabaseSecret }));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /VITE_TURNSTILE_SITE_KEY/);
    assert.doesNotMatch(result.stderr, new RegExp(fakeSupabaseSecret));
  });

  it('rejects secret-like VITE variable names', () => {
    const result = run(['--env'], cleanEnv({ VITE_SUPABASE_SERVICE_ROLE_KEY: 'placeholder-value' }));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /forbidden secret-like VITE_\* name/);
  });

  it('rejects a Turnstile secret in place of a public site key', () => {
    const result = run(['--env'], cleanEnv({ VITE_TURNSTILE_SITE_KEY: fakeTurnstileSecret }));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /VITE_TURNSTILE_SITE_KEY/);
  });

  it('rejects server secret values copied into a VITE variable', () => {
    const result = run(['--env'], cleanEnv({
      ORDER_RATE_LIMIT_SECRET: 'test-rate-limit-value-1234567890',
      VITE_SUPABASE_URL: 'test-rate-limit-value-1234567890',
    }));
    assert.equal(result.status, 1);
    assert.match(result.stderr, /server secret value from ORDER_RATE_LIMIT_SECRET/);
  });

  it('rejects secret patterns in public files and hides the value', () => {
    const dir = mkdtempSync(join(tmpdir(), 'amina-secret-guard-'));
    try {
      writeFileSync(join(dir, 'bundle.js'), `window.value = "${fakeSupabaseSecret}";`);
      const result = run(['--files', dir], cleanEnv());
      assert.equal(result.status, 1);
      assert.match(result.stderr, /bundle\.js/);
      assert.doesNotMatch(result.stderr, new RegExp(fakeSupabaseSecret));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects legacy service_role JWTs in public files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'amina-secret-guard-'));
    try {
      const payload = Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url');
      const jwt = `eyJ${'A'.repeat(16)}.${payload}.${'B'.repeat(16)}`;
      writeFileSync(join(dir, 'app.js'), `const token = "${jwt}";`);
      const result = run(['--files', dir], cleanEnv());
      assert.equal(result.status, 1);
      assert.match(result.stderr, /legacy service_role JWT/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('checks production dotenv and redacts a Telegram token', () => {
    const dir = mkdtempSync(join(tmpdir(), 'amina-secret-guard-'));
    const token = `123456789:${'T'.repeat(35)}`;
    try {
      writeFileSync(join(dir, '.env.production.local'), `VITE_MISC=${token}\n`);
      const result = run(['--env'], cleanEnv(), dir);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /unexpected public build variable: VITE_MISC/);
      assert.match(result.stderr, /Telegram bot token/);
      assert.ok(!result.stderr.includes(token));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows clean public files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'amina-secret-guard-'));
    try {
      writeFileSync(join(dir, 'index.js'), 'export const answer = 42;');
      const result = run(['--files', dir], cleanEnv());
      assert.equal(result.status, 0, result.stderr);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
