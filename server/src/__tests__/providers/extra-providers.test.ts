import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { getProvider } from '../../providers/index.js';
import { OpenAICompatProvider } from '../../providers/openai-compat.js';
import { AUTH_JSON_PROVIDER_MAP, detectPlatform } from '../../lib/key-parser.js';
import { inferQuotaPoolKey } from '../../services/provider-quota.js';
import { initDb } from '../../db/index.js';
import { keysRouter } from '../../routes/keys.js';
import type { Platform } from '@freellmapi/shared/types.js';

const EXTRA_PLATFORMS: {
  platform: Platform;
  baseUrl: string;
  validateUrl?: string;
  supportsKeyValidation: boolean;
  poolKey: string;
  envPrefixes: string[];
  jsonAliases: string[];
}[] = [
  {
    platform: 'vercel',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    validateUrl: 'https://ai-gateway.vercel.sh/v1/credits',
    supportsKeyValidation: true,
    poolKey: 'vercel::monthly-credit',
    envPrefixes: ['VERCEL_AI_GATEWAY_', 'VERCEL_', 'AI_GATEWAY_'],
    jsonAliases: ['vercel', 'vercel-ai-gateway', 'ai-gateway'],
  },
  {
    platform: 'nous',
    baseUrl: 'https://inference-api.nousresearch.com/v1',
    supportsKeyValidation: false,
    poolKey: 'nous::account',
    envPrefixes: ['NOUS_', 'NOUS_PORTAL_'],
    jsonAliases: ['nous', 'nous-portal', 'nousresearch'],
  },
  {
    platform: 'tokenharbor',
    baseUrl: 'https://tokenharbor.ai/v1',
    supportsKeyValidation: true,
    poolKey: 'tokenharbor::credit-pool',
    envPrefixes: ['TOKENHARBOR_', 'TOKEN_HARBOR_'],
    jsonAliases: ['tokenharbor', 'token-harbor'],
  },
  {
    platform: 'hetzner',
    baseUrl: 'https://inference.hetzner.com/v1',
    supportsKeyValidation: true,
    poolKey: 'hetzner::account',
    envPrefixes: ['HETZNER_INFERENCE_', 'HETZNER_'],
    jsonAliases: ['hetzner', 'hetzner-inference'],
  },
];

async function postKey(app: express.Express, body: unknown) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, body: json };
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

describe('extra providers from freellmpool / free-llm-proxy-router', () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.ENCRYPTION_KEY = '0'.repeat(64);
    initDb(':memory:');
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it.each(EXTRA_PLATFORMS)('$platform is registered with expected endpoint and validation settings', ({
    platform, baseUrl, validateUrl, supportsKeyValidation,
  }) => {
    const provider = getProvider(platform);
    expect(provider).toBeInstanceOf(OpenAICompatProvider);
    expect(provider!.platform).toBe(platform);
    expect(provider!.supportsKeyValidation).toBe(supportsKeyValidation);
    const internals = provider as unknown as { baseUrl: string; validateUrl?: string };
    expect(internals.baseUrl).toBe(baseUrl);
    if (validateUrl) expect(internals.validateUrl).toBe(validateUrl);
  });

  it.each(EXTRA_PLATFORMS)('$platform maps all models to one shared pool key', ({ platform, poolKey }) => {
    expect(inferQuotaPoolKey(platform, 'model-a')).toBe(poolKey);
    expect(inferQuotaPoolKey(platform, 'model-b')).toBe(poolKey);
  });

  it.each(EXTRA_PLATFORMS)('$platform resolves from .env prefixes and auth.json aliases', ({
    platform, envPrefixes, jsonAliases,
  }) => {
    for (const prefix of envPrefixes) expect(detectPlatform(prefix)).toBe(platform);
    for (const alias of jsonAliases) expect(AUTH_JSON_PROVIDER_MAP[alias]).toBe(platform);
  });

  it.each(EXTRA_PLATFORMS)('POST /api/keys accepts $platform in PLATFORMS schema', async ({ platform }) => {
    const app = express();
    app.use(express.json());
    app.use('/api/keys', keysRouter);

    // Return 200 on validation requests so we verify schema acceptance & key creation cleanly.
    const stub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('http://127.0.0.1:')) return realFetch(input, init);
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    globalThis.fetch = stub as typeof fetch;

    const { status, body } = await postKey(app, {
      platform,
      label: `${platform}-test`,
      key: `sk-${platform}-123`,
    });
    expect(status).toBe(201);
    expect(body).toMatchObject({ platform, label: `${platform}-test` });
  });
});
