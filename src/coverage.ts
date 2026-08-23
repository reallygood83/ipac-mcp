import {
  buildFreshness,
  getStockDetail,
  isoDate,
  isRecord,
  resolveTicker,
  richgoGet,
  SITE_URL,
  softGet,
  summarizeStockDetail,
  type Freshness,
  type RichgoResponse,
} from "./richgo.js";

export type FreshResult = RichgoResponse & { freshness: Freshness };

type ScreenRow = Record<string, any>;

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function kstDateString(offsetDays = 0) {
  const date = new Date(Date.now() + (9 * 3600 + offsetDays * 86_400) * 1000);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function trimLongArrays<T>(value: T, max: number): T {
  if (Array.isArray(value)) {
    const trimmed = value.length > max ? value.slice(-max) : value;
    return trimmed.map((item) => trimLongArrays(item, max)) as unknown as T;
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = trimLongArrays(entry, max);
    return out as T;
  }
  return value;
}

export async function getSignals({
  staleAfterDays = 7,
  limit = 100,
  includeMarketSignals = true,
}: {
  staleAfterDays?: number;
  limit?: number;
  includeMarketSignals?: boolean;
} = {}): Promise<FreshResult> {
  const alerts = await richgoGet("/api/exports/alerts");
  const rows = isRecord(alerts.data) && Array.isArray(alerts.data.rows) ? alerts.data.rows.filter(isRecord) : [];
  const sorted = [...rows].sort((a, b) => String(b.alert_date ?? "").localeCompare(String(a.alert_date ?? "")));
  const asOf = isoDate(sorted[0]?.alert_date);
  const freshness = buildFreshness(alerts.url, asOf);
  if (freshness.ageDays !== undefined && freshness.ageDays > staleAfterDays) {
    freshness.warnings.push(
      `Latest export alert (${asOf}) is ${freshness.ageDays} days old, over the ${staleAfterDays}-day threshold. Bulliza export signals look stale.`,
    );
    if (freshness.freshnessStatus === "fresh" || freshness.freshnessStatus === "recent") {
      freshness.freshnessStatus = "stale";
    }
  }
  const marketSignals = includeMarketSignals ? await softGet("/api/signals") : undefined;
  return {
    url: alerts.url,
    fetchedAt: alerts.fetchedAt,
    freshness,
    data: {
      alertCount: rows.length,
      latestAlertDate: asOf,
      staleAfterDays,
      alerts: sorted.slice(0, limit),
      marketSignals: marketSignals ? { source: marketSignals.url, data: marketSignals.data } : undefined,
    },
  };
}

export async function getFearGreed({
  market = "kospi",
  historyDays = 30,
}: {
  market?: string;
  historyDays?: number;
} = {}): Promise<FreshResult> {
  const response = await richgoGet("/api/macro/fear-greed-history", { market });
  const data = response.data as Record<string, any>;
  const points = Array.isArray(data?.points) ? data.points : [];
  const latest = points[points.length - 1];
  const zone = (score: number) =>
    score >= 75 ? "extreme_greed" : score >= 55 ? "greed" : score >= 45 ? "neutral" : score >= 25 ? "fear" : "extreme_fear";
  return {
    url: response.url,
    fetchedAt: response.fetchedAt,
    freshness: buildFreshness(response.url, isoDate(latest?.date)),
    data: {
      available: data?.available,
      market: data?.market,
      label: data?.label,
      latest: latest ? { ...latest, zone: typeof latest.score === "number" ? zone(latest.score) : undefined } : undefined,
      history: points.slice(-historyDays),
    },
  };
}

export async function getEconomicCalendar({
  daysAhead = 7,
  daysBack = 0,
  minImportance = 1,
  country,
  limit = 80,
}: {
  daysAhead?: number;
  daysBack?: number;
  minImportance?: number;
  country?: string;
  limit?: number;
} = {}): Promise<FreshResult> {
  const response = await richgoGet("/api/market/econ-calendar");
  const data = response.data as Record<string, any>;
  const events = Array.isArray(data?.events) ? data.events.filter(isRecord) : [];
  const fromDate = kstDateString(-daysBack);
  const toDate = kstDateString(daysAhead);
  const countryFilter = country?.trim().toLowerCase();
  const filtered = events
    .filter((event) => {
      const date = String(event.date ?? "");
      if (date < fromDate || date > toDate) return false;
      if (Number(event.importance ?? 0) < minImportance) return false;
      if (countryFilter && String(event.country ?? "").toLowerCase() !== countryFilter) return false;
      return true;
    })
    .slice(0, limit);
  return {
    url: response.url,
    fetchedAt: response.fetchedAt,
    freshness: buildFreshness(response.url, typeof data?.updatedAt === "string" ? data.updatedAt : undefined),
    data: {
      from: fromDate,
      to: toDate,
      minImportance,
      country: country ?? "all",
      eventCount: filtered.length,
      totalEventsInFeed: events.length,
      events: filtered,
    },
  };
}

export async function getPensionTrades({
  period = "daily",
}: {
  period?: string;
} = {}): Promise<FreshResult> {
  const response = await richgoGet("/api/lab/pension-tracker", { period });
  const data = response.data as Record<string, any>;
  return {
    url: response.url,
    fetchedAt: response.fetchedAt,
    freshness: buildFreshness(response.url, typeof data?.asOf === "string" ? data.asOf : undefined),
    data: response.data,
  };
}

export async function getSmartMoney({
  top = 30,
}: {
  top?: number;
} = {}): Promise<FreshResult> {
  const response = await richgoGet("/api/lab/smart-money");
  const data = response.data as Record<string, any>;
  const items = Array.isArray(data?.items) ? data.items : [];
  return {
    url: response.url,
    fetchedAt: response.fetchedAt,
    freshness: buildFreshness(response.url, typeof data?.asOf === "string" ? data.asOf : undefined),
    data: { ...data, items: items.slice(0, top) },
  };
}

export async function getSectorCycle({
  sector,
  historyPoints = 24,
}: {
  sector?: string;
  historyPoints?: number;
} = {}): Promise<FreshResult> {
  const phases = await richgoGet("/api/sector-cycle/phases");
  const phasesData = phases.data as Record<string, any>;
  let signals: { source: string; data: unknown } | undefined;
  if (sector) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(sector)) throw new Error("Invalid sector id.");
    const detail = await softGet("/api/sector-cycle/signals", { sector });
    signals = { source: detail.url, data: trimLongArrays(detail.data, historyPoints) };
  }
  return {
    url: phases.url,
    fetchedAt: phases.fetchedAt,
    freshness: buildFreshness(phases.url, typeof phasesData?.asOf === "string" ? phasesData.asOf : undefined),
    data: {
      phases: phasesData?.phases,
      availableSectors: Array.isArray(phasesData?.phases)
        ? phasesData.phases
            .filter(isRecord)
            .map((phase: Record<string, unknown>) => ({ id: phase.id, label: phase.label, phase: phase.phase }))
        : [],
      sectorDetail: signals,
    },
  };
}

export async function getInvestmentMap({
  market = "all",
  topSectors = 12,
  stocksPerSector = 5,
}: {
  market?: "all" | "kospi" | "kosdaq";
  topSectors?: number;
  stocksPerSector?: number;
} = {}): Promise<FreshResult> {
  const response = await richgoGet("/api/lab/rankings-board");
  const data = response.data as Record<string, any>;
  const rows: ScreenRow[] = Array.isArray(data?.rows) ? data.rows.filter(isRecord) : [];
  const filtered = rows.filter(
    (row) => market === "all" || String(row.market ?? "").toLowerCase() === market.toLowerCase(),
  );
  const bySector = new Map<string, ScreenRow[]>();
  for (const row of filtered) {
    const sector = String(row.sector ?? "기타");
    const bucket = bySector.get(sector) ?? [];
    bucket.push(row);
    bySector.set(sector, bucket);
  }
  const avg = (values: number[]) =>
    values.length > 0 ? Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(2)) : null;
  const sectors = [...bySector.entries()]
    .map(([sector, sectorRows]) => {
      const gaps = sectorRows.map((row) => row.gap).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      const pers = sectorRows.map((row) => row.per).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      const pbrs = sectorRows.map((row) => row.pbr).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      const topStocks = [...sectorRows]
        .sort((a, b) => (Number(b.gap) || Number.NEGATIVE_INFINITY) - (Number(a.gap) || Number.NEGATIVE_INFINITY))
        .slice(0, stocksPerSector)
        .map((row) => ({
          ticker: row.ticker ?? row.code,
          name: row.name,
          market: row.market,
          gap: row.gap,
          per: row.per,
          pbr: row.pbr,
          tags: row.tags,
        }));
      return {
        sector,
        stockCount: sectorRows.length,
        avgGap: avg(gaps),
        avgPer: avg(pers),
        avgPbr: avg(pbrs),
        topStocksByGap: topStocks,
      };
    })
    .sort((a, b) => (b.avgGap ?? Number.NEGATIVE_INFINITY) - (a.avgGap ?? Number.NEGATIVE_INFINITY))
    .slice(0, topSectors);
  return {
    url: response.url,
    fetchedAt: response.fetchedAt,
    freshness: buildFreshness(response.url, typeof data?.updatedAt === "string" ? data.updatedAt : undefined),
    data: {
      note: "Bulliza has no dedicated public investment-map API; this view aggregates /api/lab/rankings-board by sector (gap = 저평가 괴리율).",
      market,
      universeSize: data?.universeSize,
      totalRows: rows.length,
      sectors,
    },
  };
}

export async function compareStocks(queries: string[]): Promise<FreshResult> {
  const unique = [...new Set(queries.map((query) => query.trim()).filter(Boolean))];
  if (unique.length < 2) throw new Error("Provide at least two distinct stock names or tickers to compare.");
  if (unique.length > 6) throw new Error("Compare at most six stocks at once.");
  const stocks = await Promise.all(
    unique.map(async (query) => {
      try {
        const resolved = await resolveTicker(query);
        const detail = await getStockDetail(resolved.ticker);
        return { query, ok: true as const, resolved, summary: summarizeStockDetail(detail.data) };
      } catch (error) {
        return { query, ok: false as const, error: error instanceof Error ? error.message : String(error) };
      }
    }),
  );
  const resolvedStocks = stocks.filter((stock): stock is Extract<(typeof stocks)[number], { ok: true }> => stock.ok);
  const metricOf = (summary: any, metric: string): unknown => {
    switch (metric) {
      case "price":
        return summary.price;
      case "marketCap":
        return summary.marketCap;
      case "perTtm":
        return summary.valuation?.perTtm;
      case "pbr":
        return summary.valuation?.pbr;
      case "roe":
        return summary.valuation?.roe;
      case "opMargin":
        return summary.valuation?.opMargin;
      case "debtRatio":
        return summary.valuation?.debtRatio;
      case "gap":
        return summary.gap;
      case "ttmFcf":
        return summary.cashflow?.ttmFcf;
      default:
        return undefined;
    }
  };
  const lowerIsBetter = new Set(["perTtm", "pbr", "debtRatio"]);
  const comparison = ["price", "marketCap", "perTtm", "pbr", "roe", "opMargin", "debtRatio", "gap", "ttmFcf"].map((metric) => {
    const values: Record<string, unknown> = {};
    let best: string | undefined;
    let bestValue: number | undefined;
    for (const stock of resolvedStocks) {
      const value = metricOf(stock.summary, metric);
      values[`${stock.summary.name ?? stock.query} (${stock.summary.code})`] = value ?? null;
      if (typeof value === "number" && Number.isFinite(value) && !["price", "marketCap"].includes(metric)) {
        const better = bestValue === undefined || (lowerIsBetter.has(metric) ? value < bestValue : value > bestValue);
        if (better && (!lowerIsBetter.has(metric) || value > 0)) {
          bestValue = value;
          best = String(stock.summary.code);
        }
      }
    }
    return { metric, values, best };
  });
  const priceDates = resolvedStocks
    .map((stock) => isoDate(stock.summary.priceDate))
    .filter((date): date is string => Boolean(date))
    .sort();
  return {
    url: `${SITE_URL}/api/stocks/{ticker} (x${resolvedStocks.length})`,
    fetchedAt: new Date().toISOString(),
    freshness: buildFreshness("bulliza stock detail bundle", priceDates[0]),
    data: {
      requested: unique,
      failed: stocks.filter((stock) => !stock.ok),
      stocks: resolvedStocks,
      comparison,
      note: "best marks the strongest value per metric among compared stocks (PER/PBR/부채비율은 낮을수록, 나머지는 높을수록).",
    },
  };
}
