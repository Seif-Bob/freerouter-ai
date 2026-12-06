# Microsoft Store Submission Kit — FreeRouter AI

Everything in the repository (`desktop/assets/`, `desktop/store-assets/appx/`, packaging config, Privacy Policy, icons, and MSIX build workflow) is ready for **FreeRouter AI**.  
Because Microsoft requires legal developer identity verification and an initial Partner Center portal submission, only the two steps below require your Microsoft account.

---

## Part 1 — Before Your First Store Submission (One-Time Setup)

### 1. Rename your GitHub repository

1. Open your GitHub repository **Settings → General → Repository name**.
2. Rename `freellmapi` to **`freerouter-ai`**.
3. Update your local git remote:
   ```bash
   git remote set-url origin https://github.com/Seif-Bob/freerouter-ai.git
   ```

> **Note:** GitHub automatically forwards old `Seif-Bob/freellmapi` URLs, and `.github/workflows/docker.yml` uses `${{ github.repository }}` dynamically, so Docker images will publish automatically to `ghcr.io/seif-bob/freerouter-ai`.

### 2. Register in Microsoft Partner Center & Reserve the Name

1. Go to [Microsoft Partner Center](https://partner.microsoft.com/dashboard) and sign in with your Microsoft account.
2. Enroll in the **Windows & Xbox** developer program as an **Individual** (one-time individual registration; Microsoft eliminated the individual Store onboarding fee in supported regions).
3. Select **Apps and games → + New product → MSIX or PWA app**.
4. Check availability and reserve the app name **`FreeRouter AI`** (or another available variant if taken — remember to match `displayName` in `desktop/electron-builder.yml`).

### 3. Copy Your 4 Product Identity Values

In Partner Center, open **Product Management → Product Identity** for your newly reserved app and copy these four non-secret values:

| Partner Center field | Example format | Where it goes |
|---|---|---|
| **Store Product ID** (`Store ID` / URL `/detail/<ID>`) | `9N...` (12 chars) | GitHub repo Variable **`MSSTORE_APP_ID`** + `desktop/src/updater.ts` fallback if desired |
| **Package/Identity/Name** | `12345SeifBob.FreeRouterAI` | `desktop/electron-builder.yml` → `appx.identityName` |
| **Package/Identity/Publisher** | `CN=XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX` | `desktop/electron-builder.yml` → `appx.publisher` |
| **Package/Properties/PublisherDisplayName** | Your verified Microsoft publisher display name | `desktop/electron-builder.yml` → `appx.publisherDisplayName` |

Update those 3 lines in `desktop/electron-builder.yml`:

```yaml
appx:
  identityName: <YOUR_PACKAGE_IDENTITY_NAME>
  publisher: <YOUR_CN_PUBLISHER_GUID>
  publisherDisplayName: <YOUR_PUBLISHER_DISPLAY_NAME>
  applicationId: FreeRouterAI
  displayName: FreeRouter AI
```

Commit and push that update before tagging `v2.0.0`!

---

## Part 2 — Build & Perform the First Manual `.msix` Upload

Microsoft Partner Center requires your **very first submission** for a new app to be completed in the Partner Center web portal (listing metadata, age rating, privacy policy URL, screenshots, capability declaration, and initial `.msix` upload). After that initial Store submission succeeds, every future release tag (`v*`) can submit automatically via GitHub Actions.

1. Once `identityName`, `publisher`, and `publisherDisplayName` are committed on `main`:
   ```bash
   git tag v2.0.0
   git push origin v2.0.0
   ```
2. Wait for the **Desktop release** workflow (`desktop-release.yml`) to complete on `v2.0.0`.
3. Open the workflow run summary → **Artifacts** → download **`windows-store-package`** and extract `FreeRouterAI-Store-2.0.0.msix`.
4. Upload `FreeRouterAI-Store-2.0.0.msix` on your Partner Center submission's **Packages** page (Windows 10/11 Desktop x64).

---

## Part 3 — Copy-Paste Store Listing Metadata

### Properties
- **Category:** Developer tools
- **Subcategory:** Utilities (or Development tools)
- **Privacy Policy URL:**
  ```text
  https://github.com/Seif-Bob/freerouter-ai/blob/main/docs/store/PRIVACY_POLICY.md
  ```
- **Website:**
  ```text
  https://github.com/Seif-Bob/freerouter-ai
  ```
- **Support Contact / Issues:**
  ```text
  https://github.com/Seif-Bob/freerouter-ai/issues
  ```
- **System Requirements (Minimum):** Windows 10 version 1809 (`10.0.17763.0`) or Windows 11, x64 architecture.

### Age Ratings (IARC Questionnaire)
- All categories: **No** (not a game, no user-to-user interaction/UGC hosted by publisher, no purchases/ads/gambling, no mature content; purely a local developer tool). Expected rating: **Everyone / PEGI 3 / USK 0**.

### Store Listing (English - United States)

- **Product Name:**
  ```text
  FreeRouter AI
  ```

- **Short Description (under 150 chars):**
  ```text
  Local OpenAI-compatible AI API router that stacks free LLM tiers with automatic failover, quota tracking, and agent setup.
  ```

- **Full Description:**
  ```text
  FreeRouter AI turns scattered free-tier AI provider accounts into one fast, reliable local gateway. Point any OpenAI- or Anthropic-compatible coding agent, chat UI, or script at http://127.0.0.1:31415 and route across dozens of providers with encrypted local key storage, smart model ranking, and automatic rate-limit failover.

  KEY FEATURES
  • Unified Local API Gateway: Exposes OpenAI-compatible (/v1) and Anthropic-compatible endpoints locally on your machine.
  • Intelligent Routing & Automatic Failover: Scores models across reliability, latency, intelligence, and remaining free-tier quotas, seamlessly failing over when a provider rate-limits you.
  • Decision Orchestrator & Multi-Model Fusion: Route requests dynamically by capability (reasoning, code, tool calling, vision) or fuse responses across top models.
  • Encrypted Local Vault: Provider API keys are encrypted and stored strictly on your device inside a local SQLite database.
  • Built-In Playground & Live Analytics: Test prompts side-by-side, inspect request traces, monitor real-time pool budgets, and configure 21+ coding assistants (Cursor, Cline, Continue, Roo Code, OpenCode, Claude Code, and more) in one click.
  • System Tray Companion: Lightweight background router with quick copy actions, LAN sharing toggle (off by default), and automatic pre-update backups.

  PRIVACY & LOCAL CONTROL
  FreeRouter AI runs 100% locally on loopback by default. Your API keys and prompts never pass through publisher servers.
  ```

- **Release Notes (What's New in 2.0.0):**
  ```text
  • Rebranded as FreeRouter AI with new vector iconography and dedicated data directory.
  • Added Decision orchestrator calibration, Fusion mode, and accurate shared-pool token budget tracking.
  • Added direct live model discovery opt-in and extended cloud provider support.
  ```

- **Search Keywords (max 7 in Store):**
  ```text
  AI router
  LLM gateway
  OpenAI proxy
  developer tools
  API router
  free AI API
  local AI
  ```

### Submission Options → Restricted Capability Justification (`runFullTrust`)

Partner Center will prompt you to justify why the MSIX uses the `runFullTrust` capability (automatically added for packaged Electron Desktop Bridge apps). Paste this exact explanation:

```text
FreeRouter AI is an open-source Electron desktop application for developers that bundles a local Node.js HTTP proxy daemon and native SQLite (better-sqlite3) database engine. Full-trust desktop execution is required to:
1. Bind a loopback HTTP server (127.0.0.1:31415) so local IDE extensions, CLI coding tools, and developer scripts can communicate with the gateway over localhost.
2. Read and write the user's encrypted SQLite credential vault and local configuration files inside the app's %APPDATA%\FreeRouterAI user data directory.
3. Support optional auto-launch at Windows sign-in and write local tool configuration files when the user explicitly clicks "Connect" for supported coding agents.
```

> **Note for reviewers:** Note in the *Notes for certification* box that `FreeRouter AI` operates offline-ready at launch (local dashboard at `http://127.0.0.1:31415`), requires no account creation to open the app, and only contacts external AI APIs when the user adds their own provider API keys or sends a prompt.

### Screenshots to Capture & Upload
Capture at `1280×800` or higher PNGs from your running Windows desktop app:
1. **Models & Pool Budgets view** (shows ranked models, capabilities, and monthly quota tracking)
2. **Playground / Orchestrator view**
3. **Keys / Provider Setup view**
4. **Agents One-Click Connect view**
5. **Analytics / Request Logs view**

All MSIX package tile assets (`desktop/store-assets/appx/*.png`, 12 exact-size PNGs including `44×44`, `50×50`, `71×71`, `150×150`, `310×150`, and `310×310` at 1x and 2x scales) are already pre-generated inside the `.msix`.

---

## Part 4 — Enable Automated Store Publishing on Every Future `v*` Release Tag

After your first manual submission passes certification:

1. In [Partner Center → Account settings → User management](https://partner.microsoft.com/dashboard/account/v3/usermanagement), add or associate an **Microsoft Entra ID (Azure AD) application** and grant it the **Manager** role on your account / product. Copy:
   - Tenant ID
   - Client ID (Application ID)
   - Client Secret
   - Seller ID (from **Account settings → Organization profile → Legal info**)
2. Open your GitHub repository **Settings → Secrets and variables → Actions**:
   - Under **Secrets**, create these 4 repository secrets:
     - `MSSTORE_TENANT_ID`
     - `MSSTORE_SELLER_ID`
     - `MSSTORE_CLIENT_ID`
     - `MSSTORE_CLIENT_SECRET`
   - Under **Variables**, create these 2 repository variables:
     - `MSSTORE_APP_ID` = `<your Partner Center Store Product ID>`
     - `MSSTORE_SUBMIT` = `draft` (uploads each tagged MSIX as a draft for you to review & click Submit) or `auto` (automatically submits each tagged release for Store certification)
3. Going forward, every push of a `v*` tag triggers `desktop-release.yml`'s **Submit to Microsoft Store** job automatically, and `msstore-catchup.yml` checks every 3 hours so no release is dropped while a prior version is in certification.
