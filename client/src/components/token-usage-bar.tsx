import { useEffect, useRef, useState } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'
import { useI18n } from '@/i18n'
import { PLATFORMS } from '@/components/keys/shared'
import { summarizeBudget } from '@/lib/budget-legend'
import { formatPercent, formatTokens, platformColors, type ProviderBudgetSummary, type ResetCadence, type TokenUsageData } from '@/lib/routing'

const LEGEND_COLLAPSED_PX = 126

function shortProviderName(platform: string): string {
  if (platform === 'custom') return 'Custom'
  const label = PLATFORMS.find(p => p.value === platform)?.label
  return label ? label.replace(/\s*\([^)]*\)$/, '') : platform
}

function cadenceDescription(cadence: ResetCadence): string {
  switch (cadence) {
    case 'live_header': return 'Upstream header reset'
    case 'daily_pt': return 'Daily reset (00:00 Pacific Time)'
    case 'daily_utc': return 'Daily reset (00:00 UTC)'
    case 'rolling_24h': return 'Rolling 24h window'
    case 'rolling_5h': return 'Rolling 5h window'
    case 'weekly': return 'Weekly reset (Monday UTC)'
    case 'monthly': return 'Monthly calendar reset (UTC)'
    case 'credits': return 'Prepaid / free credit balance'
  }
}

function formatRefreshLabel(
  cadence: ResetCadence | undefined,
  resetAt: string | null | undefined,
  nowMs: number,
  locale: string,
  compact = false,
): { text: string; title: string } | null {
  if (!cadence && !resetAt) return null
  const c = cadence ?? 'monthly'
  const desc = cadenceDescription(c)

  if (resetAt) {
    const targetMs = Date.parse(resetAt)
    if (Number.isFinite(targetMs)) {
      const diffMs = Math.max(0, targetMs - nowMs)
      const fullLocal = new Date(targetMs).toLocaleString(locale)
      const title = `${desc} · ${fullLocal}`
      if (diffMs < 48 * 3_600_000) {
        const totalMin = Math.max(1, Math.ceil(diffMs / 60_000))
        const hrs = Math.floor(totalMin / 60)
        const mins = totalMin % 60
        const countdown = hrs > 0 ? (mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`) : `${mins}m`
        if (compact) return { text: countdown, title }
        const clock = new Date(targetMs).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
        return { text: `${countdown} · ${clock}`, title }
      }
      const days = Math.max(2, Math.floor(diffMs / 86_400_000))
      if (compact) return { text: `${days}d`, title }
      const dateStr = new Date(targetMs).toLocaleDateString(locale, { month: 'short', day: 'numeric' })
      return { text: `${dateStr} · ${days}d`, title }
    }
  }

  switch (c) {
    case 'rolling_24h': return { text: '24h', title: desc }
    case 'rolling_5h': return { text: '5h', title: desc }
    case 'daily_pt':
    case 'daily_utc': return { text: '24h', title: desc }
    case 'weekly': return { text: '7d', title: desc }
    case 'monthly': return { text: '30d', title: desc }
    case 'credits': return compact ? null : { text: 'credits', title: desc }
    default: return null
  }
}

function ProviderQuotaCard({ provider, nowMs, locale }: { provider: ProviderBudgetSummary; nowMs: number; locale: string }) {
  const { t } = useI18n()
  const refresh = formatRefreshLabel(provider.resetCadence, provider.resetAt, nowMs, locale)
  const color = platformColors[provider.platform] ?? '#94a3b8'
  const numFmt = new Intl.NumberFormat(locale)

  return (
    <div
      className="flex flex-col gap-1 rounded-2xl border bg-background/50 px-3 py-2 text-xs tabular-nums"
      title={`${shortProviderName(provider.platform)} · ${provider.isSharedPool ? 'shared account pool' : 'per-model quota'}${refresh ? ` · ${refresh.title}` : ''}`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="size-2 rounded-sm shrink-0" style={{ backgroundColor: color }} />
          <span className="font-medium truncate">{shortProviderName(provider.platform)}</span>
          <span className="text-[11px] text-muted-foreground shrink-0">({provider.modelCount})</span>
        </div>
        {refresh && (
          <span
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground shrink-0"
            title={`${t('freeTier.resetAt')}: ${refresh.title}`}
          >
            <RefreshCw className="size-2.5" aria-hidden="true" />
            {refresh.text}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        {provider.budget > 0 ? (
          <span>
            <span className="font-mono text-foreground">{formatTokens(provider.remaining)}</span>
            <span className="mx-0.5">/</span>
            <span className="font-mono">{formatTokens(provider.budget)}</span>
          </span>
        ) : (
          <span className="font-mono text-foreground">free · ∞</span>
        )}
        {provider.rpdLimit != null && provider.rpdLimit > 0 && (
          <span className="font-mono shrink-0" title={`${numFmt.format(provider.rpdUsed)} / ${numFmt.format(provider.rpdLimit)} requests/day`}>
            {numFmt.format(provider.rpdUsed)}/{numFmt.format(provider.rpdLimit)}/d
          </span>
        )}
      </div>
    </div>
  )
}

// The monthly token budget: a stacked bar of every configured pool/model's
// remaining allowance, a provider quota & refresh overview, and one flat
// legend of models, smartest first.
export function TokenUsageBar({ data }: { data: TokenUsageData }) {
  const { t, locale } = useI18n()
  const { rows, unpublishedCount, totalBudget, remaining, used, usedPct, allModelsUsed, poolSegments } = summarizeBudget(data)
  const remainingPct = totalBudget > 0 ? formatPercent(remaining / totalBudget) : '0%'
  const providers = data.providers ?? []

  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  const [expanded, setExpanded] = useState(false)
  const [collapsible, setCollapsible] = useState(false)
  // The legend's full height, measured in the effect (refs are not read during
  // render) so the expanded max-height animates to the real size.
  const [fullHeight, setFullHeight] = useState<number>()
  const legendRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = legendRef.current
    if (!el) return
    const check = () => {
      setFullHeight(el.scrollHeight)
      setCollapsible(el.scrollHeight > LEGEND_COLLAPSED_PX + 1)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [rows.length, unpublishedCount])

  return (
    <section className="rounded-3xl border bg-card p-5">
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="text-sm font-medium">{t('models.monthlyTokenBudget')}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          <span className="text-foreground font-medium">{formatTokens(remaining)}</span> {t('models.remaining')}
          <span className="mx-1.5">·</span>
          {remainingPct} {t('models.of')} {formatTokens(totalBudget)}
          {allModelsUsed > 0 && (
            <>
              <span className="mx-1.5">·</span>
              {/* Say out loud what this number counts (#887, #2226): quota
                  models only; the all-models total is in the tooltip. */}
              <span className="cursor-help underline decoration-dotted underline-offset-2" title={t('models.usedScopeHint', { total: formatTokens(allModelsUsed) })}>
                <span className="text-foreground font-medium">{formatTokens(used)}</span> {t('models.used')}
              </span>
            </>
          )}
        </span>
      </div>

      <div className="flex h-2.5 rounded-full overflow-hidden bg-muted">
        {poolSegments && poolSegments.length > 0
          ? poolSegments.map(p => (
              <div
                key={p.poolKey}
                title={`${p.platform} (${p.poolKey}): ${formatTokens(p.remainingTokens)} ${t('models.remaining')}, ${formatTokens(p.usedTokens)} ${t('models.used')}`}
                style={{
                  width: `${p.widthPct}%`,
                  backgroundColor: platformColors[p.platform] ?? '#94a3b8',
                }}
              />
            ))
          : rows.map(m => (
              <div
                key={m.modelDbId ?? `${m.platform}:${m.modelId ?? m.displayName}`}
                title={`${m.displayName} (${m.platform}): ${formatTokens(m.remainingTokens)} ${t('models.remaining')}, ${formatTokens(m.usedTokens)} ${t('models.used')}`}
                style={{
                  width: `${m.widthPct}%`,
                  backgroundColor: platformColors[m.platform] ?? '#94a3b8',
                }}
              />
            ))}
        {used > 0 && (
          <div
            title={`${formatTokens(used)} ${t('models.used')}`}
            className="bg-muted-foreground/30"
            style={{ width: `${usedPct}%` }}
          />
        )}
      </div>

      {providers.length > 0 && (
        <div
          aria-label="Provider quotas and refresh schedule"
          className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2"
        >
          {providers.map(p => (
            <ProviderQuotaCard key={p.platform} provider={p} nowMs={nowMs} locale={locale} />
          ))}
        </div>
      )}

      <div
        ref={legendRef}
        className="mt-4 overflow-hidden transition-[max-height] duration-300 ease-in-out"
        style={collapsible ? { maxHeight: expanded ? fullHeight : LEGEND_COLLAPSED_PX } : undefined}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-1.5 text-xs tabular-nums">
          {rows.map(m => {
            const refresh = formatRefreshLabel(m.resetCadence, m.resetAt, nowMs, locale, true)
            return (
              <div key={m.modelDbId ?? `${m.platform}:${m.modelId ?? m.displayName}`} className="flex items-center gap-2 min-w-0">
                <span
                  className="size-2 rounded-sm flex-shrink-0"
                  style={{ backgroundColor: platformColors[m.platform] ?? '#94a3b8' }}
                />
                <span className="truncate">{m.displayName}</span>
                <span className="flex-1" />
                {refresh && (
                  <span className="text-[11px] text-muted-foreground/75 shrink-0" title={`${t('freeTier.resetAt')}: ${refresh.title}`}>
                    ↻ {refresh.text}
                  </span>
                )}
                {/* remaining / budget: a bare remaining figure gives no sense of
                    how much of the allowance is gone (#887). */}
                <span
                  className="font-mono text-muted-foreground shrink-0"
                  title={t('models.legendRemainingTitle', { name: m.displayName, platform: m.platform })}
                >
                  {formatTokens(m.remainingTokens)}<span className="mx-0.5">/</span>{formatTokens(m.budget)}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Outside the collapsible box on purpose: it is a summary of what the
          legend is NOT showing, so it has to stay visible while collapsed. */}
      {unpublishedCount > 0 && (
        <p className="mt-1.5 text-xs text-muted-foreground" title={t('models.noPublishedQuotaTitle')}>
          {t('models.noPublishedQuota', { count: unpublishedCount })}
        </p>
      )}

      {collapsible && (
        <button
          onClick={() => setExpanded(e => !e)}
          className="mt-2 flex w-full items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          {expanded ? t('models.showLess') : t('models.showAllModels', { count: rows.length })}
          <ChevronDown className={`size-3.5 transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`} />
        </button>
      )}
    </section>
  )
}
