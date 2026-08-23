# Richgo Finance MCP

Model Context Protocol (MCP) server for public data from
[Bulliza](https://bulliza.com) (formerly Richgo Finance / `finance.richgo.ai`).

The public API now lives at `https://bulliza.com`. The old host
`finance.richgo.ai` 308-redirects there. `bulliza.richgo.ai` is the same product
under the Richgo subdomain.

It lets MCP clients search Korean stocks, fetch stock detail, and use Bulliza
ranking, undervaluation, market dashboard, and Korea export-data screens.

> This project only calls public Bulliza endpoints by default. It does
> not bypass authentication or scrape private account data.

## Tools

- `richgo_search_stock`: search by Korean stock name or ticker.
- `richgo_get_stock_detail`: fetch public detail for a ticker.
- `richgo_analyze_stock`: search/alias resolve, then fetch compact analysis.
- `richgo_get_scores`: score ranking table.
- `richgo_get_undervalued`: undervalued stock tabs.
- `richgo_health`: version, `bulliza.com` base URL, and live API probes.
- `richgo_get_rankings`: Bulliza 주식 랭킹 (`momentum`, `yield_premium`, `flow`).
- `richgo_get_ai_rankings`: compatibility wrapper; now returns KR momentum rankings.
- `richgo_get_curation`: maps retired screener keys onto public undervalued/breakout screens.
- `richgo_get_breakout`: breakout/special signal endpoint.
- `richgo_get_exports_overview`: Korea export overview, monthly export/import/trade balance history, sector-stock mappings, and export/employment momentum.
- `richgo_get_exports_nations`: country-level export/import series and trade balances.
- `richgo_get_exports_region_ranking`: regional export rankings and change rates.
- `richgo_get_market_ticker`: headline market ticker snapshot, with freshness metadata for Korean index dates.
- `richgo_get_market_score_history`: market environment score history.
- `richgo_get_market_investor_trend`: foreign/institution/pension/individual investor flow trends.
- `richgo_get_market_valuation_history`: market PER/PBR valuation history.
- `richgo_get_market_seasonality`: market seasonality distribution and trajectory.
- `richgo_get_market_global_compare`: global market comparison trajectories.
- `richgo_get_market_dashboard`: bundled refreshed start/market page data.
- `richgo_get_market_api`: generic `/api/market/...` wrapper.
- `richgo_get_public_api`: constrained generic `/api/...` wrapper.
- `richgo_get_consensus_picks`: merge scores, undervaluation, momentum, and foreign-flow ranks.
- `richgo_build_portfolio`: build an integer-share portfolio from Richgo consensus signals for a budget and risk profile.
- `richgo_save_obsidian_report`: save a generated portfolio report to a user-provided Obsidian vault path.
- `richgo_guided_portfolio`: beginner-friendly portfolio wizard that uses MCP form elicitation when the client supports it.
- `richgo_service_catalog`: list exposed services.

### New in 1.2.0

- `richgo_get_signals`: export/company alerts from `/api/exports/alerts` with `asOf`, `ageDays`, and stale warnings, plus market signals (턴어라운드, 거래량 급증, 갭 변화).
- `richgo_get_daily_brief`: one-call home briefing — live indices, AI market issues, market score, fear/greed, 국민연금 매매, smart money, economic calendar, alerts, optional watchlist. Sections fail independently and stale sections are listed.
- `richgo_get_fear_greed`: 공포·탐욕 지수 history with zone labels.
- `richgo_get_economic_calendar`: economic events filtered by window/importance/country.
- `richgo_get_pension_trades`: 연기금 순매수/순매도 상위와 섹터 이동.
- `richgo_get_smart_money`: 외국인+기관 동반 순매수 종목.
- `richgo_get_sector_cycle`: 11개 섹터 사이클 국면 + 섹터별 상세 신호.
- `richgo_get_investment_map`: rankings board를 섹터별로 집계한 저평가 지도.
- `richgo_compare_stocks`: 2–6개 종목의 가격/밸류에이션/수익성 비교(지표별 best 표시).
- `richgo_audit_surface`: 공개 페이지 리다이렉트·빈 화면·신호 노후화 자동 감시.

Every raw-data tool response now carries a common freshness contract:
`freshness: { source, asOf, fetchedAt, ageDays, freshnessStatus, warnings }`.
`richgo_search_stock` also re-ranks results so exact-name matches and six-digit
main listings come before ETFs and preferred shares.

## Update an existing install

Bulliza moved off `finance.richgo.ai`. If this MCP is already cloned locally:

```bash
cd /path/to/rfmcp
npm run update
```

That runs `git pull --ff-only`, reinstalls dependencies, and rebuilds `dist/`.
Restart Cursor / Claude / Codex after the rebuild so the client reloads the
server.

If the client config points at a local `dist/index.js`, you do **not** need to
edit that path. The new default base URL is baked into the rebuilt server.

To always pick up the latest GitHub commit on restart:

```json
{
  "mcpServers": {
    "richgo-finance": {
      "command": "npx",
      "args": ["-y", "github:reallygood83/rfmcp"]
    }
  }
}
```

Then ask `이 MCP 최신이야?` so the client calls `richgo_health`.

## Install

### Easiest: npx from GitHub

The npm package name is reserved for a later publish. Until then, run the
repo directly:

```json
{
  "mcpServers": {
    "richgo-finance": {
      "command": "npx",
      "args": ["-y", "github:reallygood83/rfmcp"]
    }
  }
}
```

Restart your MCP client, then ask naturally:

```text
셀트리온 리치고 데이터로 분석해줘
```

### Developer install

```bash
git clone https://github.com/reallygood83/rfmcp.git
cd rfmcp
npm install
npm run build
```

## Run Locally

```bash
npm start
```

## Codex or Claude MCP config for local clone

```json
{
  "mcpServers": {
    "richgo-finance": {
      "command": "node",
      "args": ["/absolute/path/to/rfmcp/dist/index.js"]
    }
  }
}
```

## Example Prompts

You do not need to know the MCP tool names. Ask naturally:

- `아이티센글로벌 리치고 데이터로 분석해줘`
- `/rf 셀트리온 분석해줘`
- `삼성전자와 SK하이닉스 리치고 상세 지표 비교해줘`
- `리치고 저평가 total 상위 10개 보여줘`
- `주식 랭킹 상위 종목을 요약해줘`
- `리치고 시작페이지에 새로 생긴 시장 현황 데이터를 요약해줘`
- `한국 수출 데이터 기준으로 섹터와 관련 종목을 뽑아줘`
- `외국인과 기관 수급 흐름을 리치고 시장 데이터로 보여줘`
- `리치고 컨센서스 기준으로 오늘 투자 매력 높은 종목 10개 뽑아줘`
- `500만원 중립형 포트폴리오 만들어줘`
- `초보자용 리치고 포트폴리오 마법사 시작해줘`
- `나는 잘 모르니까 질문하면서 300만원 투자 전략 만들어줘`
- `오늘 리치고 기준으로 뭐가 제일 좋아?`
- `1000만원이면 몇 종목을 몇 주씩 사면 좋을까?`
- `이 결과를 내 Obsidian 볼트에 보고서로 저장해줘`

## Natural Language Routing

Most MCP clients choose tools from the descriptions below. These are the
intended natural-language routes:

| User says | Preferred tool | What happens |
| --- | --- | --- |
| `삼성전자 분석해줘`, `005930 리치고로 봐줘` | `richgo_analyze_stock` | Resolves the stock and returns compact Richgo detail. |
| `저평가 상위 10개`, `주식 랭킹 보여줘` | `richgo_get_undervalued` / `richgo_get_rankings` | Returns the requested screen. |
| `수출 데이터로 투자 전략`, `한국 수출 데이터 보여줘` | `richgo_get_exports_overview` / `richgo_get_exports_nations` | Returns export/import/trade-balance history and sector-stock export mappings. |
| `시장 현황`, `시장 위험도`, `계절성`, `수급 흐름` | `richgo_get_market_dashboard` / market-specific tools | Returns the refreshed Richgo start/market page data bundle or focused market series. |
| `오늘 투자 매력 높은 종목`, `뭐가 좋아?`, `컨센서스 픽` | `richgo_get_consensus_picks` | Combines scores, undervaluation, gap, and AI ranking into one candidate list. |
| `500만원 포트폴리오`, `몇 주씩 살까?`, `예산으로 전략 짜줘` | `richgo_build_portfolio` | Builds an integer-share portfolio with cash balance and risks. |
| `초보자용`, `질문하면서 도와줘`, `마법사 시작` | `richgo_guided_portfolio` | Uses form elicitation when supported, then builds the portfolio. |
| `Obsidian에 저장`, `볼트에 보고서로 저장` | `richgo_save_obsidian_report` | Saves only when a vault path is provided or configured privately. |

### Market ticker freshness

`richgo_get_market_ticker` and the ticker section inside
`richgo_get_market_dashboard` add a `freshness` object. Check it before writing
KOSPI/KOSDAQ values as "current" market levels.

- `status: "verify_before_current_use"` means the Korean index ticker date is
  older than the estimated latest Korea regular-session close.
- `expectedLatestKoreaCloseDate` is estimated in Asia/Seoul time: after 16:00
  KST on weekdays it expects today's close; before then it expects the previous
  weekday; weekends roll back to Friday.
- Korean public holidays are not modeled, so treat the warning as a guardrail,
  not as an exchange-calendar substitute.

## Optional Slash Command

This repo includes a Claude-style slash command template at `commands/rf.md`.
Install it as `/rf` with:

```bash
mkdir -p ~/.claude/commands
cp commands/rf.md ~/.claude/commands/rf.md
```

After that, use prompts like:

```text
/rf 셀트리온 분석해줘
```

The `/rf` command is tuned to produce data-backed Korean reports, not just a
metric dump. It should connect revenue, profitability, cash flow, financial
safety, valuation, and Richgo percentile signals into a concrete story that is
easy to understand.

## Portfolio and Obsidian reports

The portfolio tools intentionally do not hardcode a personal vault path. This
keeps the published MCP reusable for other users.

Recommended natural-language flow:

```text
초보자용 리치고 포트폴리오 마법사 시작해줘
```

If your MCP client supports form elicitation, the server asks for budget, risk
profile, number of stocks, and whether to save to Obsidian. If the client does
not support elicitation, call:

```text
500만원 중립형 포트폴리오 만들어줘
```

To save Obsidian reports, either pass `vaultPath` in the tool call:

```json
{
  "budget": 5000000,
  "riskProfile": "balanced",
  "vaultPath": "/absolute/path/to/your/vault",
  "noteDir": "Richgo"
}
```

Or keep the path in your private shell/MCP environment:

```bash
export RICHGO_OBSIDIAN_VAULT_PATH='/absolute/path/to/your/vault'
```

Do not commit personal vault paths to this repository.

## Optional login (your own cookie)

Public tools work without login. If you have your own Bulliza / PRO session and
want the server to call APIs as you, add **your** cookie on **your** machine.
This project never ships a cookie, and it does not bypass login or payment.

**Do not commit cookies.** Do not put real cookie values in this repo, in a
pull request, or in chat. Keep the file outside the clone, for example
`~/.rfmcp/cookies.json`. `.gitignore` already blocks `.env`, `.rfmcp/`, and
`*cookie*` files.

### 1. Get your cookie

**Chrome / Edge / Arc**

1. Open [https://bulliza.com](https://bulliza.com) and sign in.
2. Open DevTools (`F12` or `⌥⌘I`) → **Application** → **Cookies** → `https://bulliza.com`.
3. Find the login cookie. The name often looks like `sb-…-auth-token`.
4. Build a header: `cookieName=cookieValue`. If there are several login cookies, join them with `; `.
5. `document.cookie` in the Console can miss `HttpOnly` cookies. Prefer the Application panel.

**Aside / other cookie export**

If your browser tool saved JSON, it can be either:

```json
{
  "cookieHeader": "name=value; other=value",
  "cookies": [{ "name": "name", "value": "value" }]
}
```

or a raw `name=value; other=value` text file. Copy that file **out of** any
temporary session folder, then point `RICHGO_COOKIE_FILE` at the copy.

### 2. Put it only in local MCP config

Use the template in [`mcp.example.json`](mcp.example.json). Copy it into your
client config (`~/.cursor/mcp.json`, Claude Desktop, Codex, etc.) and replace
the placeholder path. Do not copy a real cookie into the example file.

```json
{
  "mcpServers": {
    "richgo-finance": {
      "command": "npx",
      "args": ["-y", "github:reallygood83/rfmcp"],
      "env": {
        "RICHGO_COOKIE_FILE": "/absolute/path/to/your/bulliza-cookies.json"
      }
    }
  }
}
```

Or set a raw header in env (still local only):

```bash
export RICHGO_COOKIE='name=value; other=value'
```

Restart the MCP client. Ask `이 MCP 로그인됐어?` so `richgo_health` can confirm
a cookie file is configured. It reports names/role hints only, never cookie
values.

Cookies expire. If calls start looking logged-out, export a fresh cookie and
replace the local file. Never publish that file to GitHub.

## Disclaimer

Bulliza data is informational only and is not investment advice. Final
investment decisions and responsibility belong to the user.
