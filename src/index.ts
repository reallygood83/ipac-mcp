#!/usr/bin/env node
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  annotateFreshness,
  annotateMarketTickerFreshness,
  buildPortfolio,
  getCurationCompat,
  getFlowRankings,
  getHealth,
  getMomentumRankings,
  getStockDetail,
  getConsensusPicks,
  getYieldPremiumRankings,
  MCP_VERSION,
  portfolioToMarkdown,
  publicApi,
  resolveTicker,
  richgoGet,
  savePortfolioReport,
  searchStock,
  serviceCatalog,
  summarizeStockDetail,
  type RichgoResponse,
  type RiskProfile,
} from "./richgo.js";
import {
  compareStocks,
  getEconomicCalendar,
  getFearGreed,
  getInvestmentMap,
  getPensionTrades,
  getSectorCycle,
  getSignals,
  getSmartMoney,
} from "./coverage.js";
import { auditSurface, getDailyBrief } from "./brief.js";

const server = new McpServer({
  name: "richgo-finance-mcp",
  version: MCP_VERSION,
});

function jsonText(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}

function withNotice(payload: unknown) {
  return {
    notice:
      "Information from Bulliza (formerly Richgo Finance) is for reference only and is not investment advice.",
    payload,
  };
}

// Common freshness contract: wrap a raw Bulliza response with
// source/asOf/fetchedAt/ageDays/freshnessStatus/warnings metadata.
function freshText(response: RichgoResponse) {
  return jsonText(withNotice(annotateFreshness(response)));
}

server.registerResource(
  "service_catalog",
  "richgo://service-catalog",
  {
    title: "Bulliza MCP Service Catalog",
    description: "Public Bulliza (formerly Richgo Finance) services exposed by this MCP server.",
    mimeType: "application/json",
  },
  async (uri) => ({
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(serviceCatalog, null, 2),
      },
    ],
  }),
);

server.registerResource(
  "stock_detail",
  new ResourceTemplate("richgo://stocks/{ticker}", { list: undefined }),
  {
    title: "Richgo Stock Detail",
    description: "Read public Richgo stock details by six-digit ticker.",
    mimeType: "application/json",
  },
  async (uri, variables) => {
    const ticker = String(variables.ticker);
    const detail = await getStockDetail(ticker);
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(withNotice(detail), null, 2),
        },
      ],
    };
  },
);

server.registerTool(
  "richgo_service_catalog",
  {
    title: "List Bulliza MCP services",
    description: "Show all Bulliza (formerly Richgo Finance) services currently exposed by this MCP server.",
    inputSchema: z.object({}),
  },
  async () => jsonText(serviceCatalog),
);

server.registerTool(
  "richgo_health",
  {
    title: "Check Bulliza MCP version and API health",
    description:
      "Use when the user asks if this MCP is up to date, after the finance.richgo.ai → bulliza.com move, or when tools fail. Returns version, current base URL, and live API probes. Existing installs should run `npm run update` then restart the MCP client.",
    inputSchema: z.object({}),
  },
  async () => jsonText(withNotice(await getHealth())),
);

server.registerTool(
  "richgo_search_stock",
  {
    title: "Search Richgo stocks",
    description:
      "Search Richgo Finance for a stock by Korean name, partial name, or code. Returns matching stock candidates.",
    inputSchema: z.object({
      query: z.string().min(1).describe("Stock name or ticker, e.g. 삼성전자, 아이티센글로벌, 005930."),
      limit: z.number().int().min(1).max(50).default(8),
    }),
  },
  async ({ query, limit }) => freshText(await searchStock(query, limit)),
);

server.registerTool(
  "richgo_get_stock_detail",
  {
    title: "Get Richgo stock detail",
    description:
      "Fetch public Richgo Finance detail for a stock ticker, including valuation, cash flow, safety, percentiles, and reports when available.",
    inputSchema: z.object({
      ticker: z.string().regex(/^[A-Za-z0-9.\\-]{1,16}$/).describe("Ticker code, e.g. 005930 or 124500."),
      compact: z.boolean().default(false).describe("Return a compact summary instead of the full Richgo JSON payload."),
    }),
  },
  async ({ ticker, compact }) => {
    const detail = await getStockDetail(ticker);
    return jsonText(withNotice(compact ? { ...detail, data: summarizeStockDetail(detail.data) } : detail));
  },
);

server.registerTool(
  "richgo_analyze_stock",
  {
    title: "Resolve and analyze stock",
    description:
      "Resolve a user stock query through Richgo search/local aliases, fetch detail, and return a compact analysis payload.",
    inputSchema: z.object({
      query: z.string().min(1).describe("Stock name or ticker, e.g. 네이버, NAVER, 아이티센글로벌, 124500."),
      includeRaw: z.boolean().default(false).describe("Include the full raw Richgo detail payload."),
    }),
  },
  async ({ query, includeRaw }) => {
    const resolved = await resolveTicker(query);
    const detail = await getStockDetail(resolved.ticker);
    return jsonText(
      withNotice({
        resolved,
        summary: summarizeStockDetail(detail.data),
        raw: includeRaw ? detail : undefined,
      }),
    );
  },
);

server.registerTool(
  "richgo_get_scores",
  {
    title: "Get Richgo score ranking",
    description: "Fetch the Richgo score/screener table with optional market, sort, tier, period, and limit filters.",
    inputSchema: z.object({
      market: z.enum(["all", "kospi", "kosdaq", "us"]).default("all"),
      sort: z.string().default("score").describe("Sort key accepted by Richgo, commonly score, undervalue, per, marketCap."),
      tier: z.string().optional().describe("Richgo tier filter such as 대형주, 중형주, 소형주."),
      period: z.string().default("1y").describe("Period key accepted by Richgo, e.g. 1m, 3m, 6m, 1y."),
      limit: z.number().int().min(1).max(500).default(50),
    }),
  },
  async ({ market, sort, tier, period, limit }) =>
    freshText(
      await richgoGet("/api/scores", {
        market,
        sort,
        tier,
        period,
        limit,
      }),
    ),
);

server.registerTool(
  "richgo_get_undervalued",
  {
    title: "Get Richgo undervalued stocks",
    description:
      "Fetch Richgo undervalued-stock service. Modes mirror the site tabs: total, ttm, gap, composite, analyst, risky.",
    inputSchema: z.object({
      mode: z.enum(["total", "ttm", "gap", "composite", "analyst", "risky"]).default("total"),
      limit: z.number().int().min(1).max(500).default(100),
    }),
  },
  async ({ mode, limit }) => freshText(await richgoGet("/api/undervalued", { mode, limit })),
);

server.registerTool(
  "richgo_get_rankings",
  {
    title: "Get Bulliza stock rankings",
    description:
      "Fetch the new Bulliza 주식 랭킹. Use view=momentum for price/mcap/volume ranks, yield_premium for PER/PBR vs KR10Y, or flow for foreign/institution/individual net-buy ranks. Replaces the retired AI ranking tab.",
    inputSchema: z.object({
      view: z.enum(["momentum", "yield_premium", "flow"]).default("momentum"),
      metric: z.string().default("price").describe("momentum: price|mcap|volume|marketcap. yield_premium: per|pbr."),
      period: z.string().default("1y").describe("momentum: 1m|3m|6m|1y. flow: 1d|1w|1m|3m|6m|1y."),
      countries: z.string().default("KR"),
      markets: z.string().default("KOSPI,KOSDAQ"),
      tiers: z.string().optional(),
      top: z.number().int().min(1).max(200).default(50),
      excludeEtf: z.boolean().default(true),
      investors: z.string().default("foreign").describe("flow view only, e.g. foreign, institution, individual."),
      direction: z.enum(["buy", "sell"]).default("buy"),
    }),
  },
  async ({ view, metric, period, countries, markets, tiers, top, excludeEtf, investors, direction }) => {
    if (view === "flow") {
      return freshText(await getFlowRankings({ period, investors, direction, market: "ALL", top }));
    }
    if (view === "yield_premium") {
      return freshText(await getYieldPremiumRankings({ metric, markets, tiers, top }));
    }
    return freshText(await getMomentumRankings({ metric, period, countries, markets, tiers, top, excludeEtf }));
  },
);

server.registerTool(
  "richgo_get_ai_rankings",
  {
    title: "Get Bulliza rankings (compat)",
    description:
      "Compatibility wrapper for the retired /api/rankings/ai tab. Now returns Bulliza KR momentum rankings. Prefer richgo_get_rankings.",
    inputSchema: z.object({
      country: z.enum(["KR", "US", "all"]).default("KR"),
      market: z.string().default("all").describe("Market filter, e.g. all, kospi, kosdaq, us."),
      sort: z.string().default("total").describe("Ignored. Kept so old clients still validate."),
      top: z.number().int().min(1).max(500).default(100),
      tiers: z.array(z.string()).default([]),
    }),
  },
  async ({ country, market, top, tiers }) =>
    jsonText(
      withNotice({
        replacedEndpoint: "/api/rankings/ai",
        note: "Bulliza retired the AI ranking tab. This wrapper now returns KR/US momentum rankings from /api/rankings/momentum.",
        sortIgnored: true,
        payload: await getMomentumRankings({
          metric: "price",
          period: "1y",
          countries: country === "all" ? "KR,US" : country,
          markets: market === "kosdaq" ? "KOSDAQ" : market === "kospi" ? "KOSPI" : country === "US" ? "NASDAQ,NYSE" : "KOSPI,KOSDAQ",
          tiers: tiers.length > 0 ? tiers.join(",") : undefined,
          top,
          excludeEtf: true,
        }),
      }),
    ),
);

server.registerTool(
  "richgo_get_curation",
  {
    title: "Get closest public Bulliza screen",
    description:
      "The old /api/screener/curation/{key} endpoint is gone and 투자 종목 발굴 is now PRO. This maps the old keys onto public undervalued/breakout screens.",
    inputSchema: z.object({
      key: z
        .string()
        .default("compound_quality")
        .describe("Legacy curation key: compound_quality, income_safe, chart_breakout, health_quality, industrial_growth, it_stability, consumer_margin."),
    }),
  },
  async ({ key }) => {
    if (!/^[A-Za-z0-9_-]+$/.test(key)) throw new Error("Invalid curation key.");
    return jsonText(withNotice(await getCurationCompat(key)));
  },
);

server.registerTool(
  "richgo_get_breakout",
  {
    title: "Get Richgo breakout/special signals",
    description:
      "Fetch Richgo breakout/special-signal results. The site may return empty arrays for some signal types.",
    inputSchema: z.object({
      type: z.string().default("all").describe("Signal type accepted by Richgo, e.g. all, breakout, confluence."),
      limit: z.number().int().min(1).max(500).default(300),
    }),
  },
  async ({ type, limit }) => freshText(await richgoGet("/api/breakout", { type, limit })),
);

server.registerTool(
  "richgo_get_exports_overview",
  {
    title: "Get Richgo Korea export overview",
    description:
      "Fetch the refreshed Richgo Korea export overview. Use for 한국 수출 데이터, export-driven investment ideas, export/import/trade-balance history, sector-to-stock export mappings, and export/employment momentum quadrants.",
    inputSchema: z.object({}),
  },
  async () => freshText(await richgoGet("/api/exports/overview")),
);

server.registerTool(
  "richgo_get_exports_nations",
  {
    title: "Get Richgo export nations data",
    description:
      "Fetch country-level Korea export/import series from Richgo's export section, including top nation trade balances and recent monthly values.",
    inputSchema: z.object({}),
  },
  async () => freshText(await richgoGet("/api/exports/nations")),
);

server.registerTool(
  "richgo_get_exports_region_ranking",
  {
    title: "Get Richgo export region ranking",
    description:
      "Fetch regional export ranking data from Richgo's Korea export section, including local export totals and change rates.",
    inputSchema: z.object({}),
  },
  async () => freshText(await richgoGet("/api/exports/region-ranking")),
);

server.registerTool(
  "richgo_get_market_ticker",
  {
    title: "Get Richgo market ticker snapshot",
    description:
      "Fetch headline market ticker values from the refreshed Richgo start/market page, such as KOSPI, KOSDAQ, USD/KRW, WTI, and US indices. The response includes freshness metadata and warnings when Korean index dates look stale.",
    inputSchema: z.object({}),
  },
  async () => freshText(annotateMarketTickerFreshness(await richgoGet("/api/market/ticker"))),
);

const marketSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,32}$/)
  .default("kospi")
  .describe("Market key accepted by Richgo, commonly kospi or kosdaq.");

server.registerTool(
  "richgo_get_market_score_history",
  {
    title: "Get Richgo market score history",
    description:
      "Fetch Richgo market environment score history for the market page. Useful for 시장 위험도, 환경 점수, and market timing context.",
    inputSchema: z.object({
      market: marketSchema,
      timeframe: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/).default("W").describe("Timeframe accepted by Richgo, e.g. D, W, M."),
    }),
  },
  async ({ market, timeframe }) => freshText(await richgoGet(`/api/market/${market}/score-history`, { timeframe })),
);

server.registerTool(
  "richgo_get_market_investor_trend",
  {
    title: "Get Richgo market investor trend",
    description:
      "Fetch investor flow trend from Richgo's market page. Use for 수급 현황, 외국인/기관/연기금/개인 누적 수급, and market participation analysis.",
    inputSchema: z.object({
      market: marketSchema,
      period: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/).default("6m").describe("Period accepted by Richgo, commonly 1m, 3m, 6m, or 1y."),
    }),
  },
  async ({ market, period }) => freshText(await richgoGet(`/api/market/${market}/investor-trend`, { period })),
);

server.registerTool(
  "richgo_get_market_valuation_history",
  {
    title: "Get Richgo market valuation history",
    description:
      "Fetch market valuation history from Richgo, such as PER or PBR series. Useful for market dashboard valuation bands and timing analysis.",
    inputSchema: z.object({
      market: marketSchema,
      type: z.enum(["per", "pbr"]).default("per"),
      freq: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/).default("W"),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default("2019-01-01"),
      mode: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).default("forward"),
    }),
  },
  async ({ market, type, freq, from, mode }) =>
    freshText(await richgoGet(`/api/market/${market}/valuation-history`, { type, freq, from, mode })),
);

server.registerTool(
  "richgo_get_market_seasonality",
  {
    title: "Get Richgo market seasonality",
    description:
      "Fetch Richgo seasonality distribution and trajectory. Use for 계절성 점수, 월별 통계, Halloween effect style context, and current-year market comparison.",
    inputSchema: z.object({
      market: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).default("kospi"),
      ref: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Reference date, YYYY-MM-DD. Defaults to Richgo's server-side latest reference when omitted."),
      mode: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).default("month").describe("Mode accepted by Richgo, e.g. month or year."),
    }),
  },
  async ({ market, ref, mode }) => freshText(await richgoGet("/api/market/seasonality", { market, ref, mode })),
);

server.registerTool(
  "richgo_get_market_global_compare",
  {
    title: "Get Richgo global market comparison",
    description:
      "Fetch global market comparison trajectories used by the refreshed Richgo market dashboard. Useful for comparing KOSPI with US and global markets.",
    inputSchema: z.object({
      granularity: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).default("yearly"),
      ref: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Reference date, YYYY-MM-DD."),
    }),
  },
  async ({ granularity, ref }) => freshText(await richgoGet("/api/market/global-compare", { granularity, ref })),
);

server.registerTool(
  "richgo_get_market_dashboard",
  {
    title: "Get refreshed Richgo market dashboard bundle",
    description:
      "Fetch a compact bundle of the new Richgo start/market page data: market ticker, score history, investor trend, valuation history, seasonality, and global comparison.",
    inputSchema: z.object({
      market: marketSchema,
      timeframe: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/).default("W"),
      period: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/).default("6m"),
      ref: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
  },
  async ({ market, timeframe, period, ref }) => {
    const [ticker, scoreHistory, investorTrend, valuationHistory, seasonality, globalCompare] = await Promise.all([
      richgoGet("/api/market/ticker"),
      richgoGet(`/api/market/${market}/score-history`, { timeframe }),
      richgoGet(`/api/market/${market}/investor-trend`, { period }),
      richgoGet(`/api/market/${market}/valuation-history`, { type: "per", freq: timeframe, from: "2019-01-01", mode: "forward" }),
      richgoGet("/api/market/seasonality", { market, ref, mode: "month" }),
      richgoGet("/api/market/global-compare", { granularity: "yearly", ref }),
    ]);
    return jsonText(
      withNotice({
        generatedAt: new Date().toISOString(),
        market,
        sources: {
          ticker: ticker.url,
          scoreHistory: scoreHistory.url,
          investorTrend: investorTrend.url,
          valuationHistory: valuationHistory.url,
          seasonality: seasonality.url,
          globalCompare: globalCompare.url,
        },
        data: {
          ticker: annotateMarketTickerFreshness(ticker).data,
          scoreHistory: scoreHistory.data,
          investorTrend: investorTrend.data,
          valuationHistory: valuationHistory.data,
          seasonality: seasonality.data,
          globalCompare: globalCompare.data,
        },
      }),
    );
  },
);

server.registerTool(
  "richgo_get_market_api",
  {
    title: "Get Richgo market API path",
    description:
      "Generic wrapper for public /api/market/{path} endpoints discovered in the app bundle. Use for market status endpoints not yet promoted to a first-class tool.",
    inputSchema: z.object({
      path: z.string().min(1).describe("Path after /api/market/, e.g. KR/combined-score."),
      params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
    }),
  },
  async ({ path, params }) => {
    const safePath = path.replace(/^\/+/, "");
    if (safePath.includes("..")) throw new Error("Path traversal is not allowed.");
    return freshText(await richgoGet(`/api/market/${safePath}`, params));
  },
);

server.registerTool(
  "richgo_get_public_api",
  {
    title: "Get constrained Richgo public API",
    description:
      "Constrained GET wrapper for public /api/... Richgo endpoints. This is useful while mapping newly discovered site services.",
    inputSchema: z.object({
      path: z.string().min(1).describe("A /api/... path on bulliza.com."),
      params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
    }),
  },
  async ({ path, params }) => freshText(await publicApi(path, params)),
);

server.registerTool(
  "richgo_get_signals",
  {
    title: "Get Bulliza export/company alert signals",
    description:
      "Use for 시그널, 알림, 수출 경보, ranking jump alerts, or when checking whether Bulliza signals are up to date. Returns /api/exports/alerts rows with asOf, ageDays, and explicit stale warnings, plus optional market signals (턴어라운드, 거래량 급증, 갭 변화).",
    inputSchema: z.object({
      staleAfterDays: z.number().int().min(1).max(90).default(7).describe("Warn when the newest alert is older than this many days."),
      limit: z.number().int().min(1).max(500).default(100),
      includeMarketSignals: z.boolean().default(true).describe("Also include /api/signals (turnaround, volume spike, gap change)."),
    }),
  },
  async ({ staleAfterDays, limit, includeMarketSignals }) =>
    jsonText(withNotice(await getSignals({ staleAfterDays, limit, includeMarketSignals }))),
);

server.registerTool(
  "richgo_get_daily_brief",
  {
    title: "Get Bulliza daily home briefing",
    description:
      "Use for '오늘 시장 어때?', 데일리 브리핑, 아침 브리핑, or a one-call home summary. Bundles live indices, AI market issues, combined market score, fear/greed, 국민연금 매매, smart money, economic calendar, and export alerts. Each section reports ok/error separately so partial failures are visible; staleSections lists anything old.",
    inputSchema: z.object({
      watchlist: z.array(z.string()).default([]).describe("Optional stock names/tickers (max 6) for a watchlist quotes section."),
    }),
  },
  async ({ watchlist }) => jsonText(withNotice(await getDailyBrief({ watchlist }))),
);

server.registerTool(
  "richgo_get_fear_greed",
  {
    title: "Get Bulliza fear & greed index",
    description:
      "Use for 공포탐욕지수, 시장 심리, fear and greed. Returns the score history and the latest value with a zone label (extreme_fear..extreme_greed) and freshness metadata.",
    inputSchema: z.object({
      market: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).default("kospi"),
      historyDays: z.number().int().min(1).max(731).default(30),
    }),
  },
  async ({ market, historyDays }) => jsonText(withNotice(await getFearGreed({ market, historyDays }))),
);

server.registerTool(
  "richgo_get_economic_calendar",
  {
    title: "Get economic calendar events",
    description:
      "Use for 경제 일정, 경제 캘린더, CPI/FOMC/금리 발표 일정. Filters Bulliza's economic calendar by date window, importance (1-3), and country.",
    inputSchema: z.object({
      daysAhead: z.number().int().min(0).max(60).default(7),
      daysBack: z.number().int().min(0).max(30).default(0),
      minImportance: z.number().int().min(1).max(3).default(1),
      country: z.string().optional().describe("Filter to one country name as used by Bulliza, e.g. 'United States', 'Korea'."),
      limit: z.number().int().min(1).max(300).default(80),
    }),
  },
  async ({ daysAhead, daysBack, minImportance, country, limit }) =>
    jsonText(withNotice(await getEconomicCalendar({ daysAhead, daysBack, minImportance, country, limit }))),
);

server.registerTool(
  "richgo_get_pension_trades",
  {
    title: "Get pension fund trades",
    description:
      "Use for 국민연금 매매, 연기금 순매수/순매도, pension tracker. Returns top buys/sells, totals, and sector moves with asOf freshness.",
    inputSchema: z.object({
      period: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/).default("daily").describe("Period key accepted by Bulliza, e.g. daily."),
    }),
  },
  async ({ period }) => jsonText(withNotice(await getPensionTrades({ period }))),
);

server.registerTool(
  "richgo_get_smart_money",
  {
    title: "Get smart money accumulation list",
    description:
      "Use for 스마트머니, 외국인+기관 동반 매수, smart money flows. Returns stocks with sustained foreign/institution net buying, health scores, and freshness metadata.",
    inputSchema: z.object({
      top: z.number().int().min(1).max(100).default(30),
    }),
  },
  async ({ top }) => jsonText(withNotice(await getSmartMoney({ top }))),
);

server.registerTool(
  "richgo_get_sector_cycle",
  {
    title: "Get sector cycle phases",
    description:
      "Use for 섹터 사이클, 반도체 사이클, 업황 국면. Returns all sector phase states (11 sectors) and, when sector is given (e.g. semiconductor), detailed cycle signals trimmed to recent history.",
    inputSchema: z.object({
      sector: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional().describe("Sector id from availableSectors, e.g. semiconductor."),
      historyPoints: z.number().int().min(4).max(120).default(24).describe("Max points kept per time series in the sector detail."),
    }),
  },
  async ({ sector, historyPoints }) => jsonText(withNotice(await getSectorCycle({ sector, historyPoints }))),
);

server.registerTool(
  "richgo_get_investment_map",
  {
    title: "Get sector-aggregated investment map",
    description:
      "Use for 투자 지도, 섹터 지도, 어느 섹터가 저평가?, sector heatmap style questions. Aggregates the public rankings board by sector: stock counts, average gap/PER/PBR, and top undervalued stocks per sector.",
    inputSchema: z.object({
      market: z.enum(["all", "kospi", "kosdaq"]).default("all"),
      topSectors: z.number().int().min(1).max(40).default(12),
      stocksPerSector: z.number().int().min(1).max(20).default(5),
    }),
  },
  async ({ market, topSectors, stocksPerSector }) =>
    jsonText(withNotice(await getInvestmentMap({ market, topSectors, stocksPerSector }))),
);

server.registerTool(
  "richgo_compare_stocks",
  {
    title: "Compare stocks side by side",
    description:
      "Use for 'A랑 B 비교해줘', 종목 비교, which is cheaper/better questions. Resolves 2-6 stock names/tickers and compares price, market cap, PER, PBR, ROE, margins, debt, gap, and FCF, marking the best value per metric.",
    inputSchema: z.object({
      stocks: z.array(z.string().min(1)).min(2).max(6).describe("Stock names or six-digit tickers, e.g. ['삼성전자', 'SK하이닉스']."),
    }),
  },
  async ({ stocks }) => jsonText(withNotice(await compareStocks(stocks))),
);

server.registerTool(
  "richgo_audit_surface",
  {
    title: "Audit Bulliza public surface health",
    description:
      "Use for '사이트 상태 점검', 서피스 감시, or automated monitoring of bulliza.com. Checks public page redirects (/flow, /help 등), suspiciously small pages, key API availability, and export alert staleness. Returns a healthy flag and an issues list.",
    inputSchema: z.object({
      pages: z.array(z.string().regex(/^\/[A-Za-z0-9/_-]*$/)).optional().describe("Page paths to audit. Defaults to the main public pages."),
      signalStaleAfterDays: z.number().int().min(1).max(90).default(7),
    }),
  },
  async ({ pages, signalStaleAfterDays }) => jsonText(withNotice(await auditSurface({ pages, signalStaleAfterDays }))),
);

server.registerTool(
  "richgo_get_consensus_picks",
  {
    title: "Pick attractive stocks from Richgo consensus signals",
    description:
      "Use this when the user asks in natural language for today's attractive stocks, best Korean stocks, Richgo recommendations, 투자 매력 높은 종목, 오늘의 추천, 컨센서스 픽, 저평가+AI 랭킹 종합, or '뭐가 좋아?'. It synthesizes Richgo scores, undervalued tabs, gap signals, and AI rankings into one ranked candidate list.",
    inputSchema: z.object({
      market: z.enum(["all", "kospi", "kosdaq", "us"]).default("all"),
      riskProfile: z.enum(["conservative", "balanced", "aggressive"]).default("balanced"),
      limit: z.number().int().min(1).max(50).default(10),
      includePreferred: z.boolean().default(false),
    }),
  },
  async ({ market, riskProfile, limit, includePreferred }) =>
    jsonText(withNotice(await getConsensusPicks({ market, riskProfile, limit, includePreferred }))),
);

server.registerTool(
  "richgo_build_portfolio",
  {
    title: "Build a budget-based Richgo stock portfolio",
    description:
      "Use this when the user says things like '500만원 투자 전략 짜줘', '예산으로 포트폴리오 만들어줘', '몇 주씩 살까?', '초보자 포트폴리오', or asks for a KRW budget-based strategy. It builds an integer-share portfolio from Richgo consensus signals for a budget, risk profile, and position constraints.",
    inputSchema: z.object({
      budget: z.number().positive().default(5_000_000).describe("Portfolio budget in KRW or the selected market currency."),
      riskProfile: z.enum(["conservative", "balanced", "aggressive"]).default("balanced"),
      market: z.enum(["all", "kospi", "kosdaq", "us"]).default("all"),
      maxStocks: z.number().int().min(1).max(10).default(3),
      maxPositionPct: z.number().min(10).max(100).optional(),
      includePreferred: z.boolean().default(false),
      markdown: z.boolean().default(false).describe("Also include an Obsidian-ready Markdown report string."),
    }),
  },
  async ({ budget, riskProfile, market, maxStocks, maxPositionPct, includePreferred, markdown }) => {
    const portfolio = await buildPortfolio({
      budget,
      riskProfile,
      market,
      maxStocks,
      maxPositionPct,
      includePreferred,
    });
    return jsonText(
      withNotice({
        ...portfolio,
        markdown: markdown ? portfolioToMarkdown(portfolio) : undefined,
      }),
    );
  },
);

server.registerTool(
  "richgo_save_obsidian_report",
  {
    title: "Save a Richgo portfolio report to a user-provided Obsidian vault",
    description:
      "Use this when the user asks to save a Richgo report to Obsidian, a vault, or a note. It builds a portfolio report and saves it inside a user-provided Obsidian vault path. No personal vault path is hardcoded; provide vaultPath or set RICHGO_OBSIDIAN_VAULT_PATH locally.",
    inputSchema: z.object({
      budget: z.number().positive().default(5_000_000),
      riskProfile: z.enum(["conservative", "balanced", "aggressive"]).default("balanced"),
      market: z.enum(["all", "kospi", "kosdaq", "us"]).default("all"),
      maxStocks: z.number().int().min(1).max(10).default(3),
      maxPositionPct: z.number().min(10).max(100).optional(),
      includePreferred: z.boolean().default(false),
      vaultPath: z
        .string()
        .optional()
        .describe("Absolute local Obsidian vault path. Omit only when RICHGO_OBSIDIAN_VAULT_PATH is set."),
      noteDir: z.string().default("Richgo").describe("Folder inside the vault. Defaults to a generic Richgo folder."),
      title: z.string().default("리치고 파이낸스 포트폴리오"),
    }),
  },
  async ({ budget, riskProfile, market, maxStocks, maxPositionPct, includePreferred, vaultPath, noteDir, title }) => {
    const portfolio = await buildPortfolio({
      budget,
      riskProfile,
      market,
      maxStocks,
      maxPositionPct,
      includePreferred,
    });
    const saved = await savePortfolioReport({ portfolio, vaultPath, noteDir, title });
    return jsonText(
      withNotice({
        saved,
        portfolio,
      }),
    );
  },
);

server.registerTool(
  "richgo_guided_portfolio",
  {
    title: "Ask beginner-friendly questions before building a Richgo portfolio",
    description:
      "Use this when the user says '초보자용으로 해줘', '질문하면서 도와줘', '마법사 시작', '잘 모르겠으니 물어봐줘', or asks for AskUserQuestion/form-style guidance. It uses MCP form elicitation when the client supports it, then builds and optionally saves a Richgo portfolio report.",
    inputSchema: z.object({
      useElicitation: z.boolean().default(true),
    }),
  },
  async ({ useElicitation }) => {
    if (!useElicitation) {
      return jsonText(
        withNotice({
          status: "needs_input",
          message:
            "Call richgo_build_portfolio with budget, riskProfile, and maxStocks. To save a note, call richgo_save_obsidian_report with vaultPath or set RICHGO_OBSIDIAN_VAULT_PATH locally.",
          suggestedDefaults: {
            budget: 5_000_000,
            riskProfile: "balanced",
            market: "all",
            maxStocks: 3,
            saveToObsidian: false,
          },
        }),
      );
    }

    let content: Record<string, unknown>;
    try {
      const result = await server.server.elicitInput({
        mode: "form",
        message: "리치고 포트폴리오를 만들기 위한 기본 조건을 선택해 주세요.",
        requestedSchema: {
          type: "object",
          properties: {
            budget: {
              type: "number",
              title: "투자 예산",
              description: "예: 5000000",
              minimum: 100000,
              default: 5000000,
            },
            riskProfile: {
              type: "string",
              title: "투자 성향",
              description: "보수형은 건강도/대형주, 공격형은 괴리율/회복 가능성 가중치가 커집니다.",
              oneOf: [
                { const: "balanced", title: "중립형" },
                { const: "conservative", title: "보수형" },
                { const: "aggressive", title: "공격형" },
              ],
              default: "balanced",
            },
            maxStocks: {
              type: "number",
              title: "종목 수",
              minimum: 1,
              maximum: 10,
              default: 3,
            },
            saveToObsidian: {
              type: "boolean",
              title: "Obsidian 저장",
              description: "저장하려면 다음 단계에서 vaultPath 또는 로컬 환경변수가 필요합니다.",
              default: false,
            },
            vaultPath: {
              type: "string",
              title: "Obsidian 볼트 경로",
              description: "선택 사항. 코드에는 저장되지 않습니다.",
            },
            noteDir: {
              type: "string",
              title: "볼트 안 폴더",
              default: "Richgo",
            },
          },
          required: ["budget", "riskProfile", "maxStocks"],
        },
      });

      if (result.action !== "accept" || !result.content) {
        return jsonText(withNotice({ status: "cancelled", message: "포트폴리오 생성을 취소했습니다." }));
      }
      content = result.content as Record<string, unknown>;
    } catch (error) {
      return jsonText(
        withNotice({
          status: "elicitation_unavailable",
          message:
            "현재 MCP 클라이언트가 form elicitation을 지원하지 않습니다. richgo_build_portfolio 또는 richgo_save_obsidian_report를 직접 호출해 주세요.",
          suggestedDefaults: {
            budget: 5_000_000,
            riskProfile: "balanced",
            market: "all",
            maxStocks: 3,
          },
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    const budget = Number(content.budget ?? 5_000_000);
    const riskProfile = String(content.riskProfile ?? "balanced") as RiskProfile;
    const maxStocks = Number(content.maxStocks ?? 3);
    const saveToObsidian = Boolean(content.saveToObsidian);
    const vaultPath = typeof content.vaultPath === "string" && content.vaultPath.trim() ? content.vaultPath : undefined;
    const noteDir = typeof content.noteDir === "string" && content.noteDir.trim() ? content.noteDir : "Richgo";
    const portfolio = await buildPortfolio({ budget, riskProfile, maxStocks });

    if (!saveToObsidian) {
      return jsonText(withNotice({ status: "built", portfolio, markdown: portfolioToMarkdown(portfolio) }));
    }

    const saved = await savePortfolioReport({ portfolio, vaultPath, noteDir });
    return jsonText(withNotice({ status: "saved", saved, portfolio }));
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
