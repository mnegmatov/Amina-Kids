import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { loadEnv } from 'vite';

const SECRET_NAME = /(^|_)(SECRET|SERVICE_ROLE_KEY|PRIVATE_KEY|PASSWORD|TOKEN)(_|$)/i;
const SUPABASE_SECRET = /\bsb_secret_[A-Za-z0-9_-]{20,}\b/g;
const JWT_TOKEN = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
const TURNSTILE_SITE_KEY = /^0x4[A-Za-z0-9_-]{21}$/;
const TELEGRAM_BOT_TOKEN = /\b[1-9]\d{5,15}:[A-Za-z0-9_-]{35}\b/g;
const PUBLIC_ENV_NAMES = new Set([
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SITE_URL', 'VITE_TURNSTILE_SITE_KEY',
]);
const PRIVATE_KEY_MARKER = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;
const PROVIDER_SECRET = /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/g;

const SKIP_DIRS = new Set(['node_modules', '.git']);
const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.js', '.mjs', '.cjs', '.css', '.json', '.txt', '.xml',
  '.svg', '.map', '.webmanifest', '.md', '.csv', '.yml', '.yaml', '.conf',
]);

const findings = new Set();

function report(kind, location) {
  findings.add(`${kind}: ${location}`);
}

function serverSecretValues(env) {
  const values = [];
  for (const [key, value] of Object.entries(env)) {
    if (!value || key.startsWith('VITE_')) continue;
    if (!SECRET_NAME.test(key)) continue;
    if (value.length < 12) continue;
    values.push({ key, value });
  }
  return values;
}

function inspectText(text, location, envSecrets) {
  for (const pattern of [SUPABASE_SECRET, JWT_TOKEN, PROVIDER_SECRET, TELEGRAM_BOT_TOKEN]) {
    for (const match of text.matchAll(pattern)) {
      if (pattern === JWT_TOKEN) {
        try {
          const payload = JSON.parse(Buffer.from(match[0].split('.')[1], 'base64url').toString('utf8'));
          if (payload?.role === 'service_role') report('legacy service_role JWT', location);
        } catch {
          // Not a JSON JWT payload.
        }
      } else if (pattern === SUPABASE_SECRET) {
        report('Supabase secret key', location);
      } else if (pattern === TELEGRAM_BOT_TOKEN) {
        report('Telegram bot token', location);
      } else {
        report('provider secret token', location);
      }
    }
  }
  if (PRIVATE_KEY_MARKER.test(text)) report('private key marker', location);
  for (const { key, value } of envSecrets) {
    if (text.includes(value)) report(`server secret value from ${key}`, location);
  }
}

function checkEnv(env) {
  const envSecrets = serverSecretValues(env);
  for (const [key, rawValue] of Object.entries(env)) {
    if (!key.startsWith('VITE_')) continue;
    const value = rawValue ?? '';
    if (!value) continue;
    if (/(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD)/i.test(key)) {
      report('forbidden secret-like VITE_* name', key);
      continue;
    }
    if (!PUBLIC_ENV_NAMES.has(key)) report('unexpected public build variable', key);
    if (key === 'VITE_SUPABASE_PUBLISHABLE_KEY') {
      const isPublishable = value.startsWith('sb_publishable_');
      let isAnonJwt = false;
      if (value.startsWith('eyJ')) {
        try {
          const payload = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8'));
          isAnonJwt = payload?.role === 'anon';
        } catch {
          isAnonJwt = false;
        }
      }
      if (!isPublishable && !isAnonJwt) report('non-public Supabase key in VITE_SUPABASE_PUBLISHABLE_KEY', key);
    }
    if (key === 'VITE_TURNSTILE_SITE_KEY' && !TURNSTILE_SITE_KEY.test(value)) {
      report('invalid or secret-like value in VITE_TURNSTILE_SITE_KEY', key);
    }
    if (key === 'VITE_SUPABASE_URL' && !/^https:\/\/[^/\s]+\.supabase\.co\/?$/.test(value)) {
      report('invalid value in VITE_SUPABASE_URL', key);
    }
    if (key === 'VITE_SITE_URL' && !/^https:\/\/[^/\s]+(?:\/)?$/.test(value)) {
      report('invalid value in VITE_SITE_URL', key);
    }
    inspectText(value, key, envSecrets);
  }
}

function filesIn(path) {
  const full = resolve(path);
  if (!existsSync(full)) return [];
  const stat = statSync(full);
  if (stat.isFile()) return [full];
  if (!stat.isDirectory()) return [];
  const found = [];
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const child = join(full, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(child));
    else if (entry.isFile() && TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase())) found.push(child);
  }
  return found;
}

function checkFiles(paths, env) {
  const envSecrets = serverSecretValues(env);
  for (const path of paths) {
    for (const file of filesIn(path)) {
      const text = readFileSync(file, 'utf8');
      inspectText(text, relative(process.cwd(), file) || file, envSecrets);
    }
  }
}

const args = process.argv.slice(2);
const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
if (args[0] === '--env') {
  checkEnv(env);
} else if (args[0] === '--files') {
  const paths = args.slice(1);
  if (paths.length === 0) {
    console.error('Usage: guard-public-secrets.mjs --files <path...>');
    process.exit(2);
  }
  checkFiles(paths, env);
} else {
  console.error('Usage: guard-public-secrets.mjs --env | --files <path...>');
  process.exit(2);
}

if (findings.size > 0) {
  console.error('Public secret guard failed. Confidential values were not printed.');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}
