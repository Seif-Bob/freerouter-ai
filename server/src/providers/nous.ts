import { OpenAICompatProvider } from './openai-compat.js';

export const NOUS_BASE_URL = 'https://inference-api.nousresearch.com/v1';

/**
 * Nous Portal (Nous Research) — OpenAI-compatible gateway.
 *
 * `/v1/models` is public and answers HTTP 200 without authentication, so the
 * default OpenAI-compat key-validation probe would mark any garbage key as
 * healthy. Until an authenticated non-billing introspection endpoint is
 * documented, disable automated key-validation probes; keys turn healthy on
 * their first served request (same pattern as LlmtrProvider, #1459).
 */
export class NousProvider extends OpenAICompatProvider {
  constructor() {
    super({
      platform: 'nous',
      name: 'Nous Portal',
      baseUrl: NOUS_BASE_URL,
    });
  }

  override get supportsKeyValidation(): boolean {
    return false;
  }
}
