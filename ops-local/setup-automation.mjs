import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const opsEnvPath = path.join(__dirname, '.env');
const nextEnvPath = path.join(repoRoot, 'artsy-next', '.env.local');

function parseEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const out = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function upsertEnvKeys(filePath, updates) {
  let text = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined || v === null) continue;
    const lineRegex = new RegExp(`^${k}=.*$`, 'm');
    if (lineRegex.test(text)) {
      text = text.replace(lineRegex, `${k}=${v}`);
    } else {
      if (text.length && !text.endsWith('\n')) text += '\n';
      text += `${k}=${v}\n`;
    }
  }
  fs.writeFileSync(filePath, text, 'utf8');
}

async function setupListmonk(opsEnv, nextEnv) {
  const baseUrl = 'http://127.0.0.1:9000';
  const loginRes = await fetch(`${baseUrl}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      username: opsEnv.LISTMONK_ADMIN_USER || 'admin',
      password: opsEnv.LISTMONK_ADMIN_PASSWORD,
    }),
    redirect: 'manual',
  });

  if (loginRes.status !== 302 && !loginRes.ok) {
    throw new Error(`Listmonk login failed with HTTP ${loginRes.status}`);
  }

  const rawCookies = loginRes.headers.getSetCookie
    ? loginRes.headers.getSetCookie()
    : [loginRes.headers.get('set-cookie')].filter(Boolean);
  const cookieHeader = rawCookies.map((c) => c.split(';')[0]).join('; ');

  const lmFetch = async (endpoint, options = {}) => {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers: {
        Cookie: cookieHeader,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { ok: res.ok, status: res.status, json };
  };

  // 1. Ensure 3 Artsy mailing lists exist
  const existingLists = await lmFetch('/api/lists');
  const lists = existingLists.json?.data?.results || [];

  const desiredLists = [
    { key: 'LISTMONK_LEADS_LIST_ID', name: 'Artsy Wedding & Reel Leads', type: 'public', optin: 'single', tags: ['artsy', 'leads', 'wedding'] },
    { key: 'LISTMONK_AGENCY_LIST_ID', name: 'Artsy Agency & Brand Retainers', type: 'private', optin: 'single', tags: ['artsy', 'agency', 'brand'] },
    { key: 'LISTMONK_CREATORS_LIST_ID', name: 'Artsy Creator Network', type: 'private', optin: 'single', tags: ['artsy', 'creators'] },
  ];

  const listIds = {};
  for (const desired of desiredLists) {
    let found = lists.find((l) => l.name === desired.name);
    if (!found) {
      const created = await lmFetch('/api/lists', {
        method: 'POST',
        body: JSON.stringify({
          name: desired.name,
          type: desired.type,
          optin: desired.optin,
          tags: desired.tags,
          description: `Auto-synced from Artsy Production`,
        }),
      });
      found = created.json?.data;
      console.log(`Created Listmonk list: ${desired.name} (id=${found?.id})`);
    } else {
      console.log(`Listmonk list exists: ${desired.name} (id=${found.id})`);
    }
    if (found?.id) listIds[desired.key] = String(found.id);
  }

  // 2. Ensure dedicated API bot user exists with fresh API token if needed
  let listmonkApiAuth = opsEnv.LISTMONK_API_AUTH || '';
  if (!listmonkApiAuth) {
    const usersRes = await lmFetch('/api/users');
    const users = usersRes.json?.data || [];
    const botUser = users.find((u) => u.username === 'artsy_n8n_bot');
    const apiToken = crypto.randomBytes(24).toString('hex');

    if (!botUser) {
      const createUser = await lmFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: 'artsy_n8n_bot',
          email: 'automation@artsyproduction.local',
          name: 'Artsy Automation Bot',
          type: 'api',
          status: 'enabled',
          user_role_id: 1,
          password: apiToken,
        }),
      });
      const createdToken = createUser.json?.data?.password || apiToken;
      if (createUser.ok) {
        listmonkApiAuth = Buffer.from(`artsy_n8n_bot:${createdToken}`).toString('base64');
        console.log('Created Listmonk API user: artsy_n8n_bot');
      } else {
        console.warn('Could not create Listmonk API user:', createUser.status, createUser.json);
      }
    } else {
      const resetRes = await lmFetch(`/api/users/${botUser.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          username: 'artsy_n8n_bot',
          email: 'automation@artsyproduction.local',
          name: 'Artsy Automation Bot',
          type: 'api',
          status: 'enabled',
          user_role_id: 1,
          password: apiToken,
        }),
      });
      const token = resetRes.json?.data?.password || apiToken;
      if (resetRes.ok) {
        listmonkApiAuth = Buffer.from(`artsy_n8n_bot:${token}`).toString('base64');
        console.log('Refreshed Listmonk API user token: artsy_n8n_bot');
      }
    }
  }

  // 3. Configure Resend SMTP in Listmonk if live RESEND_API_KEY is available
  const resendKey = nextEnv.RESEND_API_KEY || '';
  if (resendKey && resendKey.startsWith('re_') && !resendKey.includes('your-resend')) {
    const settingsRes = await lmFetch('/api/settings');
    if (settingsRes.ok && settingsRes.json?.data) {
      const settings = settingsRes.json.data;
      const fromEmail = nextEnv.RESEND_FROM_EMAIL || nextEnv.EMAIL_FROM || 'Artsy Production <noreply@artsyproduction.com>';
      settings['app.from_email'] = fromEmail;
      const existingSmtp = Array.isArray(settings.smtp) && settings.smtp[0] ? settings.smtp[0] : {};
      settings.smtp = [
        {
          ...existingSmtp,
          enabled: true,
          host: 'smtp.resend.com',
          port: 465,
          auth_protocol: 'login',
          username: 'resend',
          password: resendKey,
          hello_hostname: '',
          max_conns: 5,
          max_msg_retries: 2,
          msg_retry_delay: existingSmtp.msg_retry_delay || '5s',
          idle_timeout: '15s',
          wait_timeout: '5s',
          tls_type: 'TLS',
          tls_skip_verify: false,
        },
      ];
      const saveRes = await lmFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      console.log(`Configured Listmonk Resend SMTP: ${saveRes.ok ? 'OK' : `HTTP ${saveRes.status}`}`);
    }
  } else {
    console.log('Skipped Listmonk SMTP auto-config (no live RESEND_API_KEY found in artsy-next/.env.local).');
  }

  return { listIds, listmonkApiAuth };
}

function importN8nWorkflows() {
  const wfDir = path.join(__dirname, 'workflows');
  const files = fs.readdirSync(wfDir).filter((f) => f.endsWith('.json')).sort();

  // Check existing workflows in n8n to avoid duplicate imports
  let existingNames = [];
  try {
    const rawList = execFileSync('docker', ['exec', 'artsy_n8n', 'n8n', 'list:workflow'], { encoding: 'utf8' });
    existingNames = rawList.split(/\r?\n/).map((line) => line.split('|')[1]?.trim()).filter(Boolean);
  } catch {
    existingNames = [];
  }

  for (const file of files) {
    const fullPath = path.join(wfDir, file);
    const wfJson = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (existingNames.includes(wfJson.name)) {
      console.log(`n8n workflow already imported: ${wfJson.name}`);
      continue;
    }
    const containerTmp = `/tmp/${file}`;
    execFileSync('docker', ['cp', fullPath, `artsy_n8n:${containerTmp}`], { stdio: 'inherit' });
    execFileSync(
      'docker',
      ['exec', 'artsy_n8n', 'n8n', 'import:workflow', `--input=${containerTmp}`],
      { stdio: 'inherit' }
    );
    console.log(`Imported n8n workflow: ${wfJson.name}`);
  }

  // Attempt to activate all imported workflows via CLI (if supported in this n8n version)
  try {
    const rawList = execFileSync('docker', ['exec', 'artsy_n8n', 'n8n', 'list:workflow'], { encoding: 'utf8' });
    for (const line of rawList.split(/\r?\n/)) {
      const id = line.split('|')[0]?.trim();
      if (!id) continue;
      try {
        execFileSync('docker', ['exec', 'artsy_n8n', 'n8n', 'publish:workflow', `--id=${id}`], { stdio: 'pipe' });
      } catch {
        try {
          execFileSync('docker', ['exec', 'artsy_n8n', 'n8n', 'update:workflow', `--id=${id}`, '--active=true'], { stdio: 'pipe' });
        } catch {
          // User can toggle Active in UI once owner signup completes
        }
      }
    }
  } catch {
    // Non-fatal
  }
}

async function main() {
  const opsEnv = parseEnv(opsEnvPath);
  const nextEnv = parseEnv(nextEnvPath);

  // Sync shared secrets between artsy-next/.env.local and ops-local/.env
  const cronSecret = nextEnv.CRON_SECRET || opsEnv.ARTSY_CRON_SECRET || crypto.randomBytes(32).toString('hex');
  const syncSecret = nextEnv.OPS_SYNC_SECRET || opsEnv.ARTSY_OPS_SYNC_SECRET || crypto.randomBytes(32).toString('hex');

  if (fs.existsSync(nextEnvPath)) {
    upsertEnvKeys(nextEnvPath, {
      CRON_SECRET: nextEnv.CRON_SECRET ? undefined : cronSecret,
      OPS_SYNC_SECRET: nextEnv.OPS_SYNC_SECRET ? undefined : syncSecret,
    });
  }

  const { listIds, listmonkApiAuth } = await setupListmonk(opsEnv, nextEnv);

  upsertEnvKeys(opsEnvPath, {
    ARTSY_BASE_URL: opsEnv.ARTSY_BASE_URL || 'http://host.docker.internal:3000',
    ARTSY_OPS_SYNC_SECRET: syncSecret,
    ARTSY_CRON_SECRET: cronSecret,
    LISTMONK_API_AUTH: listmonkApiAuth,
    ...listIds,
  });

  // Refresh n8n container so it picks up the updated environment variables
  execFileSync('docker', ['compose', '-f', path.join(__dirname, 'docker-compose.yml'), 'up', '-d', 'n8n'], {
    stdio: 'inherit',
  });

  // Give n8n a moment to finish booting after recreate
  await new Promise((r) => setTimeout(r, 5000));
  importN8nWorkflows();

  console.log('\nAUTOMATION_PROVISIONING_COMPLETE');
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
