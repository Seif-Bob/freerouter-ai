/**
 * scan-live-models — directly scan configured upstream providers' `/models`
 * endpoints to register new free chat models immediately without waiting for
 * the 30-day monthly catalog snapshot.
 *
 * Usage:
 *   npm run scan:models -w server -- [--dry-run] [--platform <name>] [--db <path>]
 */
import '../env.js';
import { initDb, getDb } from '../db/index.js';
import { decrypt } from '../lib/crypto.js';
import { decryptProxyUrl } from '../lib/key-proxy.js';
import { proxyFetch, withKeyProxy } from '../lib/proxy.js';
import { classifyModelId, type DiscoveredModel } from '../services/model-discovery.js';
import { isCatalogModelTombstoned } from '../services/model-state.js';
import {
  autoRegistrable,
  builtinDiscoveryEligibility,
  discoverBuiltinModels,
  registerDiscoveredModels,
  registeredModelIds,
} from '../services/builtin-model-discovery.js';

interface KeyRow {
  id: number;
  platform: string;
  encrypted_key: string;
  iv: string;
  auth_tag: string;
  proxy_encrypted: string | null;
  proxy_iv: string | null;
  proxy_auth_tag: string | null;
}

interface GoogleModelEntry {
  name?: string;
  inputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

const GOOGLE_NON_CHAT_RE = /(?:embedding|imagen|veo|tts|\baqa\b|bison|gecko|learnlm|native-audio|-live(?:-|$)|-image(?:-|$)|nano-banana|lyria|transcribe|computer-use|deep-research|antigravity-preview)/i;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

/** Discover chat-capable Gemini / Gemma models directly from Google AI Studio. */
async function discoverGoogleChatModels(key: KeyRow): Promise<DiscoveredModel[]> {
  const apiKey = decrypt(key.encrypted_key, key.iv, key.auth_tag);
  const discovered: DiscoveredModel[] = [];
  let pageToken: string | undefined;

  return withKeyProxy(decryptProxyUrl(key), async () => {
    for (let page = 0; page < 10; page++) {
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      url.searchParams.set('pageSize', '200');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const res = await proxyFetch(
        url.toString(),
        { method: 'GET', headers: { 'x-goog-api-key': apiKey } },
        'google',
        'unknown',
        20_000,
      );
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Google /v1beta/models returned HTTP ${res.status}${body ? `: ${body.slice(0, 160)}` : ''}`);
      }
      const data = await res.json() as { models?: GoogleModelEntry[]; nextPageToken?: string };
      for (const m of data.models ?? []) {
        const methods = m.supportedGenerationMethods ?? [];
        if (!methods.includes('generateContent')) continue;
        const id = (m.name ?? '').replace(/^models\//, '').trim();
        if (!id || GOOGLE_NON_CHAT_RE.test(id) || classifyModelId(id) !== undefined) continue;
        discovered.push({
          id,
          ownedBy: 'google',
          contextWindow: typeof m.inputTokenLimit === 'number' && m.inputTokenLimit > 0 ? m.inputTokenLimit : undefined,
        });
      }
      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }
    return discovered;
  });
}

async function main() {
  const dryRun = flag('dry-run');
  const onlyPlatform = arg('platform')?.trim();
  const dbPath = arg('db');

  // Ensure direct discovery & auto mode are active for explicit CLI invocation.
  process.env.DIRECT_MODEL_DISCOVERY = 'true';
  if (!process.env.BUILTIN_MODEL_DISCOVERY || process.env.BUILTIN_MODEL_DISCOVERY === 'manual') {
    process.env.BUILTIN_MODEL_DISCOVERY = 'auto';
  }

  initDb(dbPath);
  const db = getDb();

  const keys = db.prepare(`
    SELECT id, platform, encrypted_key, iv, auth_tag, proxy_encrypted, proxy_iv, proxy_auth_tag
      FROM api_keys
     WHERE enabled = 1 AND status != 'invalid' AND platform != 'custom'
     ORDER BY CASE status WHEN 'healthy' THEN 0 ELSE 1 END, id
  `).all() as KeyRow[];

  const keyByPlatform = new Map<string, KeyRow>();
  for (const k of keys) {
    if (onlyPlatform && k.platform !== onlyPlatform) continue;
    if (!keyByPlatform.has(k.platform)) keyByPlatform.set(k.platform, k);
  }

  if (keyByPlatform.size === 0) {
    console.log(onlyPlatform
      ? `No usable key found for platform "${onlyPlatform}".`
      : 'No usable provider keys configured in api_keys.');
    return;
  }

  console.log(`Scanning ${keyByPlatform.size} configured platform(s)${dryRun ? ' [DRY RUN]' : ''}...\n`);
  console.log(
    `${'PLATFORM'.padEnd(16)} | ${'FETCHED'.padStart(7)} | ${'NEW'.padStart(5)} | ${'EXISTS'.padStart(6)} | ${'SKIPPED'.padStart(7)} | STATUS`,
  );
  console.log('-'.repeat(72));

  let totalAdded = 0;
  for (const [platform, keyRow] of keyByPlatform) {
    try {
      let rawModels: DiscoveredModel[];
      if (platform === 'google') {
        rawModels = await discoverGoogleChatModels(keyRow);
      } else {
        const elig = builtinDiscoveryEligibility(db, platform);
        if (!elig.eligible || !elig.provider) {
          console.log(
            `${platform.padEnd(16)} | ${'-'.padStart(7)} | ${'-'.padStart(5)} | ${'-'.padStart(6)} | ${'-'.padStart(7)} | skipped (${elig.reason ?? 'ineligible'})`,
          );
          continue;
        }
        rawModels = await discoverBuiltinModels(elig.provider, keyRow);
      }

      const { accepted, nonChat, paid } = autoRegistrable(rawModels, platform);
      const skipped = nonChat + paid;

      if (dryRun) {
        const existingSet = registeredModelIds(db, platform);
        const wouldCreate: string[] = [];
        let alreadyExists = 0;
        for (const m of accepted) {
          if (existingSet.has(m.id)) alreadyExists += 1;
          else if (!isCatalogModelTombstoned(db, 'chat', platform, m.id)) wouldCreate.push(m.id);
        }
        totalAdded += wouldCreate.length;
        console.log(
          `${platform.padEnd(16)} | ${String(rawModels.length).padStart(7)} | ${String(wouldCreate.length).padStart(5)} | ${String(alreadyExists).padStart(6)} | ${String(skipped).padStart(7)} | ok (dry-run)`,
        );
        if (wouldCreate.length > 0) {
          console.log(`   would add: ${wouldCreate.join(', ')}`);
        }
      } else {
        const res = registerDiscoveredModels(
          db,
          platform,
          accepted.map(m => ({ modelId: m.id, contextWindow: m.contextWindow, vision: m.vision })),
          { explicit: false },
        );
        totalAdded += res.created.length;
        console.log(
          `${platform.padEnd(16)} | ${String(rawModels.length).padStart(7)} | ${String(res.created.length).padStart(5)} | ${String(res.existing.length).padStart(6)} | ${String(skipped).padStart(7)} | ok`,
        );
        if (res.created.length > 0) {
          console.log(`   added: ${res.created.join(', ')}`);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(
        `${platform.padEnd(16)} | ${'-'.padStart(7)} | ${'0'.padStart(5)} | ${'-'.padStart(6)} | ${'-'.padStart(7)} | error: ${msg}`,
      );
    }
  }

  console.log('-'.repeat(72));
  console.log(dryRun ? `Dry-run complete: ${totalAdded} new free chat model(s) would be added.` : `Done: ${totalAdded} new free chat model(s) registered.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
