// 한국은행 경제통계시스템(ECOS) Open API.
// Native tools instead of a relayed MCP: the "Korean Finance MCP" listed on
// Glama ships no package and is marked as not deployable, so the macro part it
// offered (기준금리·환율·물가) is implemented here directly.
//
// API shape: https://ecos.bok.or.kr/api/{Service}/{KEY}/json/kr/{start}/{end}/...
// The key sits in the URL path, so every error message is redacted.
import { buildFreshness } from "./richgo.js";

const ECOS_BASE = process.env.ECOS_BASE_URL ?? "https://ecos.bok.or.kr/api";
const TIMEOUT_MS = Number(process.env.RICHGO_TIMEOUT_MS ?? 15000);

export type EcosCycle = "A" | "S" | "Q" | "M" | "SM" | "D";

/** Common indicators. Stat/item codes are ECOS table codes; verify with ecos_list_tables if a call returns nothing. */
export const ECOS_PRESETS = {
  base_rate: { statCode: "722Y001", cycle: "M", items: ["0101000"], label: "한국은행 기준금리 (%)" },
  usd_krw: { statCode: "731Y001", cycle: "D", items: ["0000001"], label: "원/미국달러 매매기준율 (원)" },
  cpi: { statCode: "901Y009", cycle: "M", items: ["0"], label: "소비자물가지수 총지수 (2020=100)" },
} as const satisfies Record<string, { statCode: string; cycle: EcosCycle; items: string[]; label: string }>;

export type EcosPreset = keyof typeof ECOS_PRESETS;

export function ecosKey(env: NodeJS.ProcessEnv = process.env) {
  const key = env.ECOS_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "ECOS_API_KEY가 없습니다. https://ecos.bok.or.kr/api/ → 인증키 신청(무료) 후 MCP 설정의 env에 ECOS_API_KEY로 넣으세요.",
    );
  }
  return key;
}

export function ecosUrl(service: string, key: string, segments: Array<string | number>) {
  const parts = [service, key, "json", "kr", ...segments].map((part) => encodeURIComponent(String(part)));
  return `${ECOS_BASE}/${parts.join("/")}`;
}

export function redactKey(text: string, key: string) {
  return key ? text.split(key).join("<ECOS_API_KEY>").split(encodeURIComponent(key)).join("<ECOS_API_KEY>") : text;
}

/** Format a Date as an ECOS period for the given cycle. */
export function ecosPeriod(date: Date, cycle: EcosCycle) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  switch (cycle) {
    case "A":
      return `${y}`;
    case "S":
      return `${y}S${date.getUTCMonth() < 6 ? 1 : 2}`;
    case "Q":
      return `${y}Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
    case "M":
      return `${y}${m}`;
    case "SM":
      return `${y}${m}S${date.getUTCDate() <= 15 ? 1 : 2}`;
    case "D":
      return `${y}${m}${d}`;
  }
}

/** Sensible default window: ~2 years for monthly+, ~90 days for daily. */
export function defaultRange(cycle: EcosCycle, now = new Date()) {
  const start = new Date(now);
  if (cycle === "D") start.setUTCDate(start.getUTCDate() - 90);
  else if (cycle === "M" || cycle === "SM") start.setUTCMonth(start.getUTCMonth() - 24);
  else start.setUTCFullYear(start.getUTCFullYear() - 5);
  return { start: ecosPeriod(start, cycle), end: ecosPeriod(now, cycle) };
}

/** ECOS TIME ("202411", "20241105", "2024Q3", "2024") -> ISO-ish date for freshness. */
export function ecosTimeToDate(time: string | undefined) {
  if (!time) return undefined;
  if (/^\d{8}$/.test(time)) return `${time.slice(0, 4)}-${time.slice(4, 6)}-${time.slice(6, 8)}`;
  if (/^\d{6}$/.test(time)) return `${time.slice(0, 4)}-${time.slice(4, 6)}-01`;
  const q = /^(\d{4})Q([1-4])$/.exec(time);
  if (q) return `${q[1]}-${String((Number(q[2]) - 1) * 3 + 1).padStart(2, "0")}-01`;
  if (/^\d{4}$/.test(time)) return `${time}-01-01`;
  return undefined;
}

async function ecosFetch(service: string, segments: Array<string | number>) {
  const key = ecosKey();
  const url = ecosUrl(service, key, segments);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`ECOS HTTP ${response.status}: ${text.slice(0, 300)}`);
    const json = JSON.parse(text) as Record<string, any>;
    // Errors come back as {"RESULT":{"CODE":"INFO-200","MESSAGE":"해당하는 데이터가 없습니다."}}
    if (json.RESULT) {
      return { url: redactKey(url, key), rows: [] as Record<string, string>[], result: json.RESULT };
    }
    const body = json[service] ?? {};
    return {
      url: redactKey(url, key),
      rows: (Array.isArray(body.row) ? body.row : []) as Record<string, string>[],
      total: body.list_total_count as number | undefined,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(redactKey(`ECOS 요청 실패 (${service}): ${message}`, key));
  } finally {
    clearTimeout(timeout);
  }
}

function slimRow(row: Record<string, string>) {
  return {
    time: row.TIME,
    value: row.DATA_VALUE === undefined || row.DATA_VALUE === "" ? null : Number(row.DATA_VALUE),
    unit: row.UNIT_NAME,
    item: [row.ITEM_NAME1, row.ITEM_NAME2, row.ITEM_NAME3].filter(Boolean).join(" / ") || undefined,
    table: row.STAT_NAME,
  };
}

export async function getEcosSeries({
  statCode,
  cycle,
  start,
  end,
  items = [],
  limit = 1000,
}: {
  statCode: string;
  cycle: EcosCycle;
  start?: string;
  end?: string;
  items?: string[];
  limit?: number;
}) {
  const range = defaultRange(cycle);
  const from = start || range.start;
  const to = end || range.end;
  const result = await ecosFetch("StatisticSearch", [1, Math.min(Math.max(limit, 1), 100000), statCode, cycle, from, to, ...items]);
  const rows = result.rows.map(slimRow);
  const latest = rows.at(-1);
  return {
    source: "한국은행 ECOS StatisticSearch",
    request: { statCode, cycle, start: from, end: to, items },
    url: result.url,
    result: "result" in result ? result.result : undefined,
    count: rows.length,
    latest,
    rows,
    freshness: buildFreshness("ecos.bok.or.kr", ecosTimeToDate(latest?.time)),
  };
}

export async function getEcosIndicator(indicator: EcosPreset, start?: string, end?: string) {
  const preset = ECOS_PRESETS[indicator];
  const series = await getEcosSeries({
    statCode: preset.statCode,
    cycle: preset.cycle,
    start,
    end,
    items: [...preset.items],
  });
  return { indicator, label: preset.label, ...series };
}

export async function getEcosKeyStatistics(keyword?: string) {
  const result = await ecosFetch("KeyStatisticList", [1, 200]);
  const rows = result.rows
    .map((row) => ({
      group: row.CLASS_NAME,
      name: row.KEYSTAT_NAME,
      value: row.DATA_VALUE === undefined || row.DATA_VALUE === "" ? null : Number(row.DATA_VALUE),
      time: row.CYCLE,
      unit: row.UNIT_NAME,
    }))
    .filter((row) => !keyword || `${row.group} ${row.name}`.includes(keyword));
  return { source: "한국은행 ECOS 100대 통계지표", url: result.url, count: rows.length, rows };
}

export async function listEcosTables(keyword?: string) {
  const result = await ecosFetch("StatisticTableList", [1, 10000]);
  const rows = result.rows
    .map((row) => ({
      statCode: row.STAT_CODE,
      name: row.STAT_NAME,
      cycle: row.CYCLE,
      searchable: row.SRCH_YN === "Y",
      parent: row.P_STAT_CODE,
    }))
    .filter((row) => row.searchable && (!keyword || row.name?.includes(keyword)));
  return { source: "한국은행 ECOS 통계표 목록", count: rows.length, rows: rows.slice(0, 200) };
}

export async function listEcosItems(statCode: string) {
  const result = await ecosFetch("StatisticItemList", [1, 2000, statCode]);
  const rows = result.rows.map((row) => ({
    itemCode: row.ITEM_CODE,
    name: row.ITEM_NAME,
    cycle: row.CYCLE,
    start: row.START_TIME,
    end: row.END_TIME,
    unit: row.UNIT_NAME,
  }));
  return { source: "한국은행 ECOS 통계 세부항목", statCode, count: rows.length, rows: rows.slice(0, 500) };
}
