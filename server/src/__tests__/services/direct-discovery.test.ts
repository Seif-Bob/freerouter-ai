import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getDb, initDb } from '../../db/index.js';
import { encrypt } from '../../lib/crypto.js';
import {
  autoRegistrable,
  builtinDiscoveryEligibility,
  isDirectDiscoveryEnabled,
  registerDiscoveredModels,
  resetBuiltinDiscoveryThrottle,
  runBuiltinModelDiscovery,
} from '../../services/builtin-model-discovery.js';
import { applyCatalog } from '../../services/catalog-sync.js';
import { applyProxyUrl } from '../../lib/proxy.js';

type AnyCatalog = Parameters<typeof applyCatalog>[1];

const realFetch = globalThis.fetch;
const ORIG_DIRECT = process.env.DIRECT_MODEL_DISCOVERY;
const ORIG_MODE = process.env.BUILTIN_MODEL_DISCOVERY;
const PROXY_KEYS = ['PROXY_URL', 'ALL_PROXY', 'HTTPS_PROXY', 'HTTP_PROXY', 'all_proxy', 'https_proxy', 'http_proxy'] as const;
const ORIG_PROXY: Record<string, string | undefined> = {};

function catalogModel(platform: string, modelId: string): AnyCatalog['models'][number] {
  return {
    platform,
    modelId,
    displayName: `${modelId} (catalog)`,
    intelligenceRank: 10,
    speedRank: 5,
    sizeLabel: 'Large',
    limits: { rpm: 30, rpd: 1000, tpm: null, tpd: null },
    monthlyTokenBudget: '~1M',
    contextWindow: 131072,
    enabled: true,
    supportsVision: false,
    supportsTools: true,
  };
}

function catalogOf(models: AnyCatalog['models'], extra: Partial<AnyCatalog> = {}): AnyCatalog {
  return { version: '2099.01.01', generatedAt: new Date().toISOString(), tier: 'monthly', models, quirks: [], ...extra };
}

function addKey(platform: string, secret = 'sk-test'): number {
  const { encrypted, iv, authTag } = encrypt(secret);
  const info = getDb().prepare(`
    INSERT INTO api_keys (platform, label, encrypted_key, iv, auth_tag, status, enabled)
    VALUES (?, '', ?, ?, ?, 'healthy', 1)
  `).run(platform, encrypted, iv, authTag);
  return Number(info.lastInsertRowid);
}

describe('direct live model discovery (DIRECT_MODEL_DISCOVERY)', () => {
  beforeEach(() => {
    for (const k of PROXY_KEYS) {
      ORIG_PROXY[k] = process.env[k];
      delete process.env[k];
    }
    applyProxyUrl('');
    process.env.ENCRYPTION_KEY = '0'.repeat(64);
    process.env.BUILTIN_MODEL_DISCOVERY = 'auto';
    delete process.env.DIRECT_MODEL_DISCOVERY;
    initDb(':memory:');
    resetBuiltinDiscoveryThrottle();
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
    for (const k of PROXY_KEYS) {
      if (ORIG_PROXY[k] === undefined) delete process.env[k];
      else process.env[k] = ORIG_PROXY[k];
    }
    applyProxyUrl('');
    if (ORIG_DIRECT === undefined) delete process.env.DIRECT_MODEL_DISCOVERY;
    else process.env.DIRECT_MODEL_DISCOVERY = ORIG_DIRECT;
    if (ORIG_MODE === undefined) delete process.env.BUILTIN_MODEL_DISCOVERY;
    else process.env.BUILTIN_MODEL_DISCOVERY = ORIG_MODE;
  });

  it('defaults to false and preserves strict catalog-only eligibility', () => {
    expect(isDirectDiscoveryEnabled()).toBe(false);
    expect(builtinDiscoveryEligibility(getDb(), 'groq')).toMatchObject({ eligible: false, reason: 'not_allowlisted' });
    expect(builtinDiscoveryEligibility(getDb(), 'openrouter')).toMatchObject({ eligible: false, reason: 'not_allowlisted' });
  });

  it('unlocks catalog-managed OpenAI-compat platforms when DIRECT_MODEL_DISCOVERY=true', () => {
    process.env.DIRECT_MODEL_DISCOVERY = 'true';
    expect(isDirectDiscoveryEnabled()).toBe(true);
    const db = getDb();
    expect(builtinDiscoveryEligibility(db, 'groq').eligible).toBe(true);
    expect(builtinDiscoveryEligibility(db, 'openrouter').eligible).toBe(true);
    expect(builtinDiscoveryEligibility(db, 'nous').eligible).toBe(true);
    // Search, decision-only, non-OpenAI-compat, and custom remain ineligible.
    expect(builtinDiscoveryEligibility(db, 'custom').eligible).toBe(false);
    expect(builtinDiscoveryEligibility(db, 'tavily').eligible).toBe(false);
    expect(builtinDiscoveryEligibility(db, 'beatapi').eligible).toBe(false);
    expect(builtinDiscoveryEligibility(db, 'google').eligible).toBe(false);
  });

  it('filters out paid and unmarked models on mixed aggregators and credit platforms', () => {
    const openrouter = autoRegistrable([
      { id: 'openai/gpt-4o', ownedBy: 'openai' },
      { id: 'deepseek/deepseek-v3.1:free', ownedBy: 'deepseek' },
      { id: 'openrouter/free', ownedBy: 'openrouter' },
      { id: 'explicit-free', ownedBy: 'x', priceNote: 'free', isFree: true },
      { id: 'paid-free-suffix', ownedBy: 'x', priceNote: '$1/M', isFree: false },
    ], 'openrouter');
    expect(openrouter.accepted.map(m => m.id)).toEqual([
      'deepseek/deepseek-v3.1:free',
      'openrouter/free',
      'explicit-free',
    ]);
    expect(openrouter.paid).toBe(2);

    const nous = autoRegistrable([
      { id: 'z-ai/glm-5.4', ownedBy: 'zai' },
      { id: 'upstage/solar-mini-4-5:free', ownedBy: 'upstage' },
    ], 'nous');
    expect(nous.accepted.map(m => m.id)).toEqual(['upstage/solar-mini-4-5:free']);

    for (const manualPlat of ['vercel', 'hetzner', 'mistral', 'zhipu', 'dreamprompting']) {
      const res = autoRegistrable([
        { id: 'unpriced-model', ownedBy: null },
        { id: 'explicitly-free', ownedBy: null, isFree: true },
      ], manualPlat);
      expect(res.accepted.map(m => m.id)).toEqual(['explicitly-free']);
    }

    const xkiro = autoRegistrable([
      { id: 'openai/gpt-6.1-sol', ownedBy: 'openai', priceNote: '$2/M in $10/M out', isFree: false },
      { id: 'cohere/command-a', ownedBy: 'cohere', priceNote: 'free', isFree: true },
      { id: 'qwen/qwen3.8-max:free', ownedBy: 'qwen' },
    ], 'xkiro');
    expect(xkiro.accepted.map(m => m.id)).toEqual(['cohere/command-a', 'qwen/qwen3.8-max:free']);
    expect(xkiro.paid).toBe(1);

    const tokenharbor = autoRegistrable([
      { id: 'claude-opus-5', ownedBy: 'tokenharbor', priceNote: '$5/M in $25/M out', isFree: false },
      { id: 'deepseek-v4.1-flash:free', ownedBy: 'tokenharbor', priceNote: 'free', isFree: true },
    ], 'tokenharbor');
    expect(tokenharbor.accepted.map(m => m.id)).toEqual(['deepseek-v4.1-flash:free']);
    expect(tokenharbor.paid).toBe(1);

    const iteracompute = autoRegistrable([
      { id: 'paid-unmarked', ownedBy: 'iteracompute' },
      { id: 'paid-priced', ownedBy: 'iteracompute', priceNote: '$1.5/M in $4.5/M out', isFree: false },
    ], 'iteracompute');
    expect(iteracompute.accepted).toEqual([]);
    expect(iteracompute.paid).toBe(2);
  });

  it('discovers across configured platforms when DIRECT_MODEL_DISCOVERY=true', async () => {
    process.env.DIRECT_MODEL_DISCOVERY = 'true';
    addKey('openrouter', 'sk-or-test');
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      object: 'list',
      data: [
        { id: 'openai/gpt-4o' },
        { id: 'test-brand-new/model-2026:free', context_length: 262144 },
      ],
    }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;

    const res = await runBuiltinModelDiscovery(getDb());
    expect(res.platforms).toBe(1);
    expect(res.added).toBe(1);
    expect(res.paidSkipped).toBe(1);

    const rows = getDb().prepare("SELECT model_id, source FROM models WHERE platform = 'openrouter' AND source = 'discovered'").all();
    expect(rows).toEqual([{ model_id: 'test-brand-new/model-2026:free', source: 'discovered' }]);
  });

  it('preserves discovered rows during catalog-sync when DIRECT_MODEL_DISCOVERY=true', () => {
    const db = getDb();
    const existingCatalog = (db.prepare("SELECT platform, model_id FROM models WHERE source = 'catalog'").all() as Array<{ platform: string; model_id: string }>)
      .map(r => catalogModel(r.platform, r.model_id));

    registerDiscoveredModels(db, 'groq', [{ modelId: 'fresh-groq-model' }], { explicit: false });

    process.env.DIRECT_MODEL_DISCOVERY = 'true';
    applyCatalog(db, catalogOf(existingCatalog));
    expect(db.prepare("SELECT source FROM models WHERE platform = 'groq' AND model_id = 'fresh-groq-model'").get()).toEqual({ source: 'discovered' });

    process.env.DIRECT_MODEL_DISCOVERY = 'false';
    applyCatalog(db, catalogOf(existingCatalog));
    expect(db.prepare("SELECT id FROM models WHERE platform = 'groq' AND model_id = 'fresh-groq-model'").get()).toBeUndefined();
  });
});
