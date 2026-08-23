import {
  annotateFreshness,
  buildFreshness,
  getStockDetail,
  isoDate,
  isRecord,
  MCP_VERSION,
  resolveTicker,
  richgoGet,
  SITE_URL,
  softGet,
  summarizeStockDetail,
  type Freshness,
} from "./richgo.js";
import { getEconomicCalendar, getFearGreed, getPensionTrades, getSignals, getSmartMoney } from "./coverage.js";

const AUDIT_TIMEOUT_MS = Number(process.env.RICHGO_TIMEOUT_MS ?? 15000);

export type BriefSection = {
  ok: boolean;
  source?: string;
  freshness?: Freshness;
  data?: unknown;
  error?: string;
};

async function briefSection(fn: () => Promise<{ source: string; freshness?: Freshness; data: unknown }>): Promise<BriefSection> {
  try {
    const result = await fn();
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function getDailyBrief({
  watchlist = [],
}: {
  watchlist?: string[];
} = {}) {
  const [marketIndices, aiMarketSummary, marketScore, fearGreed, pensionTrades, smartMoney, economicCalendar, signals, watchlistSection] =
    await Promise.all([
      briefSection(async () => {
        const response = await richgoGet("/api/market/live-indices");
        return { source: response.url, freshness: annotateFreshness(response).freshness, data: response.data };
      }),
      briefSection(async () => {
        const response = await richgoGet("/api/market/live-issues");
        return { source: response.url, freshness: annotateFreshness(response).freshness, data: response.data };
      }),
      briefSection(async () => {
        const response = await richgoGet("/api/market/kospi/combined-score");
        const data = response.data as Record<string, any>;
        return {
          source: response.url,
          freshness: buildFreshness(response.url, typeof data?.asOf === "string" ? data.asOf : isoDate(data?.v53Latest?.date)),
          data: {
            market: data?.market,
            combined: data?.combined,
            latest: data?.v53Latest,
            cashRecommend: data?.cashRecommend,
            crisis: data?.crisis,
          },
        };
      }),
      briefSection(async () => {
        const result = await getFearGreed({ historyDays: 7 });
        return { source: result.url, freshness: result.freshness, data: result.data };
      }),
      briefSection(async () => {
        const result = await getPensionTrades();
        return { source: result.url, freshness: result.freshness, data: result.data };
      }),
      briefSection(async () => {
        const result = await getSmartMoney({ top: 10 });
        return { source: result.url, freshness: result.freshness, data: result.data };
      }),
      briefSection(async () => {
        const result = await getEconomicCalendar({ daysAhead: 7, minImportance: 2, limit: 25 });
        return { source: result.url, freshness: result.freshness, data: result.data };
      }),
      briefSection(async () => {
        const result = await getSignals({ limit: 15, includeMarketSignals: false });
        return { source: result.url, freshness: result.freshness, data: result.data };
      }),
      briefSection(async () => {
        const targets = watchlist.map((query) => query.trim()).filter(Boolean).slice(0, 6);
        if (targets.length === 0) {
          return { source: "none", data: { note: "watchlist 파라미터가 비어 있어 관심 종목 섹션을 건너뜁니다." } };
        }
        const results = await Promise.all(
          targets.map(async (query) => {
            try {
              const resolved = await resolveTicker(query);
              const detail = await getStockDetail(resolved.ticker);
              const summary = summarizeStockDetail(detail.data);
              return {
                query,
                ok: true,
                code: summary.code,
                name: summary.name,
                price: summary.price,
                changePct: summary.changePct,
                priceDate: summary.priceDate,
                perTtm: summary.valuation?.perTtm,
                gap: summary.gap,
              };
            } catch (error) {
              return { query, ok: false, error: error instanceof Error ? error.message : String(error) };
            }
          }),
        );
        return { source: `${SITE_URL}/api/stocks/{ticker}`, data: { stocks: results } };
      }),
    ]);

  const sections = {
    marketIndices,
    aiMarketSummary,
    marketScore,
    fearGreed,
    pensionTrades,
    smartMoney,
    economicCalendar,
    signals,
    watchlist: watchlistSection,
  };
  const failedSections = Object.entries(sections)
    .filter(([, section]) => !section.ok)
    .map(([name, section]) => ({ name, error: section.error }));
  const staleSections = Object.entries(sections)
    .filter(([, section]) => section.ok && section.freshness && ["stale", "very_stale"].includes(section.freshness.freshnessStatus))
    .map(([name, section]) => ({ name, asOf: section.freshness?.asOf, ageDays: section.freshness?.ageDays }));

  return {
    url: `${SITE_URL}/ (daily brief bundle)`,
    fetchedAt: new Date().toISOString(),
    data: {
      generatedAt: new Date().toISOString(),
      okSections: Object.keys(sections).length - failedSections.length,
      failedSections,
      staleSections,
      sections,
    },
  };
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = AUDIT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: { "user-agent": `richgo-finance-mcp/${MCP_VERSION}`, ...(init.headers as Record<string, string> | undefined) },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

const DEFAULT_AUDIT_PAGES = ["/", "/market", "/flow", "/help", "/screener", "/exports", "/map", "/sector-cycle"];

export async function auditSurface({
  pages = DEFAULT_AUDIT_PAGES,
  signalStaleAfterDays = 7,
}: {
  pages?: string[];
  signalStaleAfterDays?: number;
} = {}) {
  const issues: string[] = [];

  const pageChecks = await Promise.all(
    pages.map(async (page) => {
      const pathname = page.startsWith("/") ? page : `/${page}`;
      if (pathname.includes("..")) throw new Error("Path traversal is not allowed.");
      const url = `${SITE_URL}${pathname}`;
      try {
        const manual = await fetchWithTimeout(url, { redirect: "manual" });
        const location = manual.headers.get("location") ?? undefined;
        const redirected = manual.status >= 300 && manual.status < 400;
        const final = await fetchWithTimeout(url, { redirect: "follow" });
        const bytes = (await final.text()).length;
        const check = {
          page: pathname,
          status: manual.status,
          redirected,
          location,
          finalUrl: final.url,
          finalStatus: final.status,
          bytes,
          ok: final.ok,
        };
        if (!final.ok) issues.push(`${pathname} returned HTTP ${final.status}.`);
        else if (redirected) issues.push(`${pathname} redirects (${manual.status}) to ${location ?? final.url}.`);
        if (final.ok && bytes < 2000) {
          issues.push(`${pathname} body is unusually small (${bytes} bytes); the page may be empty or broken.`);
        }
        return check;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        issues.push(`${pathname} failed to load: ${message}`);
        return { page: pathname, ok: false, error: message };
      }
    }),
  );

  const apiChecks: Record<string, unknown> = {};

  try {
    const signals = await getSignals({ staleAfterDays: signalStaleAfterDays, limit: 1, includeMarketSignals: false });
    apiChecks.exportAlerts = {
      ok: true,
      latestAlertDate: (signals.data as Record<string, any>).latestAlertDate,
      freshness: signals.freshness,
    };
    issues.push(...signals.freshness.warnings.map((warning) => `export alerts: ${warning}`));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    apiChecks.exportAlerts = { ok: false, error: message };
    issues.push(`/api/exports/alerts failed: ${message}`);
  }

  for (const probe of [
    { name: "liveIssues", path: "/api/market/live-issues", emptyKey: "issues" },
    { name: "flowChart", path: "/api/flow-chart", emptyKey: "stocks" },
    { name: "watchlistQuotes", path: "/api/home/watchlist-quotes", emptyKey: "quotes" },
  ]) {
    const response = await softGet(probe.path);
    const data = response.data as Record<string, any>;
    const failed = isRecord(data) && typeof data.error === "string";
    const list: unknown[] | undefined =
      isRecord(data) && Array.isArray(data[probe.emptyKey]) ? (data[probe.emptyKey] as unknown[]) : undefined;
    apiChecks[probe.name] = {
      ok: !failed,
      itemCount: list?.length,
      updatedAt: isRecord(data) ? data.updatedAt : undefined,
      error: failed ? data.error : undefined,
    };
    if (failed) {
      issues.push(`${probe.path} failed: ${data.error}`);
    } else if (list && list.length === 0 && probe.name !== "watchlistQuotes") {
      issues.push(`${probe.path} returned an empty ${probe.emptyKey} list (may require login or the section is broken).`);
    }
  }

  return {
    url: `${SITE_URL} (surface audit)`,
    fetchedAt: new Date().toISOString(),
    data: {
      checkedAt: new Date().toISOString(),
      healthy: issues.length === 0,
      issueCount: issues.length,
      issues,
      pages: pageChecks,
      apis: apiChecks,
    },
  };
}
