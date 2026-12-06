# Privacy Policy — FreeRouter AI

**Effective Date:** December 6, 2026  
**Publisher:** Seif-Bob  
**Repository:** https://github.com/Seif-Bob/freerouter-ai

---

## 1. Overview

**FreeRouter AI** is an open-source, local-first AI API router and desktop application. It runs an OpenAI- and Anthropic-compatible proxy server on your own machine (`127.0.0.1:31415` by default) so your apps and developer tools can route requests across LLM providers using API keys you configure.

We do **not** collect personal data, sell user data, run behavioral analytics, serve advertisements, or operate developer-controlled telemetry servers.

---

## 2. Data Stored Locally on Your Device

FreeRouter AI stores its database, configuration, encryption key, backups, and diagnostic logs exclusively on your local filesystem inside your application data directory:

- **Windows:** `%APPDATA%\FreeRouterAI`
- **macOS:** `~/Library/Application Support/FreeRouterAI`
- **Linux:** `~/.config/FreeRouterAI` (or `$XDG_CONFIG_HOME/FreeRouterAI`)

This local data may include:

- Your dashboard sign-in password hash and session state
- API keys and credentials you enter for third-party AI providers (stored encrypted in the local SQLite database `freeapi.db`)
- Model routing preferences, fallback rules, token/request usage counters, and local request logs

None of this data is transmitted to the FreeRouter AI publisher.

---

## 3. Third-Party AI Providers and Network Requests

FreeRouter AI makes outbound network requests **only** under the following circumstances:

1. **Inference & Media Requests:** When you or your local tools send prompts through the local gateway, FreeRouter AI forwards those requests directly from your device to the third-party AI providers you have enabled (for example, OpenRouter, Groq, Google AI, Cloudflare, Mistral, Together, or custom endpoints). Any prompts, context, or outputs sent to those providers are governed by those providers' respective privacy policies and terms of service.
2. **Optional Model Catalog Updates:** If catalog synchronization is enabled, the app fetches signed model catalog metadata to refresh free-tier limits and endpoint definitions.
3. **Optional Update Checks:** If automatic or manual update checks are used on non-Store builds, the app queries the GitHub Releases feed at `https://github.com/Seif-Bob/freerouter-ai`. Microsoft Store installations receive updates exclusively through the Microsoft Store.
4. **Optional Direct Model Discovery:** When explicitly opted in (`DIRECT_MODEL_DISCOVERY`), the server queries provider `/models` endpoints using your configured keys.

---

## 4. Network Binding (Localhost vs. Optional LAN Access)

By default, the local server binds strictly to loopback (`127.0.0.1`). If you explicitly enable **Allow LAN access (`0.0.0.0`)** from the tray menu and confirm the warning prompt, other devices on your trusted local network may connect using your local unified API key.

---

## 5. Data Retention and Deletion

You remain in full control of all locally stored data at all times:

- **Delete or modify settings/keys:** Directly inside the FreeRouter AI dashboard.
- **Complete removal:** Uninstall the FreeRouter AI application and delete the `FreeRouterAI` folder in your OS application data directory listed in Section 2.

---

## 6. Children's Privacy

FreeRouter AI does not knowingly collect personal information from anyone, including children under the age of 13.

---

## 7. Contact & Support

If you have questions about this Privacy Policy or the application's data handling, open an issue at:

- https://github.com/Seif-Bob/freerouter-ai/issues
