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

## 빠른 설치

**수강생은 [docs/STUDENT_GUIDE.md](docs/STUDENT_GUIDE.md)만 보면 됩니다.**

- **Claude Desktop:** [Releases](https://github.com/reallygood83/ipac-mcp/releases)에서 `ipac-mcp-<버전>.mcpb`를 내려받아 더블클릭 → 설정 화면에서 API 키 입력. 끝.
- **Claude Code:** `claude mcp add ipac --env DART_API_KEY=... -- npx -y ipac-mcp`

### 배포하는 방법 (관리자용)

태그 하나로 모든 채널에 동시에 배포됩니다 (`.github/workflows/release.yml`).

1. `package.json`과 `manifest.json`의 `version`을 같은 값으로 올립니다.
2. `git tag v1.3.0 && git push origin v1.3.0`
3. GitHub Actions가 테스트 → Claude Desktop 확장(`.mcpb`)을 GitHub Release에 첨부 → npm 배포까지 합니다.
   npm 배포는 저장소 Secrets에 `NPM_TOKEN`이 있을 때만 실행됩니다.

로컬에서 확장 파일만 만들려면 `npm run pack:mcpb` → `build/ipac-mcp.mcpb`.

> **저장소 이름이 `rfmcp`에서 `ipac-mcp`로 바뀌었습니다.** GitHub가 옛 주소를
> 새 주소로 자동 연결하므로 기존 설정(`github:reallygood83/rfmcp`)도 계속 동작하지만,
> 새 주소로 바꿔 두기를 권합니다. 환경변수 이름(`RFMCP_*`)과 MCP 서버 이름
> (`richgo-finance`)은 기존 설정이 깨지지 않도록 그대로 둡니다.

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
- `rf_sources_status`: connection status of every data source in the gateway (see 1.3.0 below).
- `ecos_get_indicator`, `ecos_key_statistics`, `ecos_list_tables`, `ecos_list_items`, `ecos_get_series`: Bank of Korea ECOS macro data.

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

## 1.3.0: 통합 게이트웨이 (한국·미국 주식 MCP를 하나로)

ipac-mcp 하나만 등록하면 아래 MCP 서버들이 함께 붙습니다. ipac-mcp가 각 서버를
자식 프로세스(또는 원격 주소)로 띄우고, 그 도구에 접두어를 붙여 그대로
중계합니다. 다른 프로젝트의 코드를 복사하지 않고, 버전을 고정해서 실행합니다.

| 접두어 | 데이터 | 실제 실행되는 MCP | 필요한 키 (모두 무료) |
| --- | --- | --- | --- |
| `richgo_` | 불리자 점수·랭킹·시장 | 이 저장소 | 없음 |
| `dart_` | 금융감독원 공시·재무·배당·최대주주 (87개 중 21개 기본 노출) | [opendart-mcp-server](https://github.com/gyeongmin100/Open-Dart-Plugin) 1.4.12 | `DART_API_KEY` |
| `krx_` | KRX 일별 시세, PER/PBR, 시가총액, 투자자별 거래대금, ETF | [pykrx-mcp](https://github.com/sharebook-kr/pykrx-mcp) 0.1.3 | 없음 |
| `kis_` | 한국투자증권 현재가·호가·차트·잔고, 공모주 일정 (주문 기능 없음) | [kstock-mcp](https://github.com/ez2sarang/kstock-mcp) 0.1.0 | `KIS_APP_KEY`+`KIS_APP_SECRET` 또는 `DART_API_KEY` |
| `hold_` | 5% 대량보유, 국민연금 매매, 내부자 평균단가 | [HOLD!](https://github.com/oon4am-eng/hold-mcp) 원격 서버 `whohold.com/mcp` | 없음 |
| `us_` | 미국 주식 시세·재무·뉴스 등 100여 개 API | Alpha Vantage [av-mcp](https://mcp.alphavantage.co) 0.3.1 | `ALPHA_VANTAGE_API_KEY` |
| `ecos_` | 한국은행 기준금리·환율·물가·100대 지표 | 이 저장소에 직접 구현 | `ECOS_API_KEY` |

- **키가 있는 소스만 켜집니다.** 키 없이 설치해도 불리자, KRX, HOLD!는 바로 동작합니다.
- **따로 설치할 것이 없습니다.** dart/krx/kis/us는 Python MCP라서 uv로 실행되는데, uv가 없으면 처음 실행할 때 공식 uv(버전 고정, SHA-256 확인)를 자동으로 내려받습니다. 처음 한 번은 1~2분 걸리고, 그동안 도구가 차례로 나타납니다. `npx -y ipac-mcp setup`을 미리 실행하면 첫 대화가 빨라집니다.
- **키는 그 키를 쓰는 서버에만 전달됩니다.** 예를 들어 KIS 시크릿은 kstock-mcp에만 가고 pykrx에는 가지 않습니다.
- HOLD!는 원격 서버라 질문한 종목·보유자 이름이 whohold.com으로 전송됩니다. 원치 않으면 `RFMCP_DISABLE=hold`.
- 무엇이 연결됐는지는 `이 MCP 데이터 소스 상태 보여줘`라고 물으면 `rf_sources_status`가 알려 줍니다.

Alpha Vantage 도구는 `us_TOOL_LIST`(API 목록) → `us_TOOL_GET`(사용법) → `us_TOOL_CALL`(실행) 순서로 씁니다.
Glama에 올라온 "Korean Finance MCP"는 설치할 수 있는 패키지가 없어 붙이지 않았고, 그중 한국은행 ECOS 부분을 `ecos_*` 도구로 직접 넣었습니다.

### 설정 예시

```json
{
  "mcpServers": {
    "richgo-finance": {
      "command": "npx",
      "args": ["-y", "github:reallygood83/ipac-mcp"],
      "env": {
        "DART_API_KEY": "발급받은-DART-키",
        "KIS_ENV": "paper",
        "KIS_APP_KEY": "발급받은-앱키",
        "KIS_APP_SECRET": "발급받은-시크릿",
        "ALPHA_VANTAGE_API_KEY": "발급받은-키",
        "ECOS_API_KEY": "발급받은-키"
      }
    }
  }
}
```

### 게이트웨이 옵션

| 환경변수 | 의미 |
| --- | --- |
| `RFMCP_DISABLE` | 끌 소스 목록. 예: `hold,us` |
| `RFMCP_DART_TOOLS=all` | OpenDART 도구 87개 전부 노출 (엑셀 파일을 쓰는 `dart_create_financial_workbook` 포함) |
| `RFMCP_UPSTREAMS_FILE` | 내 MCP 서버를 더 붙일 JSON 파일 경로 (아래 형식) |
| `RFMCP_STARTUP_WAIT_MS` | 시작할 때 다른 MCP를 기다리는 시간 (기본 8000) |
| `RFMCP_UPSTREAM_TIMEOUT_MS` / `RFMCP_UPSTREAM_CALL_TIMEOUT_MS` | 연결/호출 제한 시간 |

```json
[
  {
    "id": "mytool",
    "prefix": "my",
    "label": "내 MCP",
    "transport": { "type": "stdio", "command": "uvx", "args": ["some-mcp==1.0.0"] },
    "envKeys": ["SOME_API_KEY"],
    "requiresAnyEnv": ["SOME_API_KEY"]
  }
]
```

### 이렇게 물어보세요

- `삼성전자를 불리자 점수, DART 재무, KRX 밸류에이션, 국민연금 지분까지 합쳐서 분석해줘`
- `최근 일주일 셀트리온 공시 요약해줘`
- `이번 주 국민연금이 판 종목 보여줘`
- `다음 달 공모주 일정과 균등배정 예상 알려줘`
- `엔비디아 최근 실적과 주가 흐름 보여줘`
- `기준금리와 원/달러 환율 최근 2년 추이 보여줘`

### 직접 확인한 것과 못 한 것

- 확인함: opendart·pykrx·kstock·av-mcp를 실제로 띄워 도구 목록을 받고, 테스트용 서버로 호출 중계·입력 검사·키 격리를 자동 테스트로 확인 (`npm test`).
- 확인함: pykrx-mcp 0.1.3과 av-mcp 0.3.1은 Python `mcp` 2.x와 호환되지 않아 그대로 설치하면 실행이 안 됩니다. 이 게이트웨이는 `--with "mcp<2"`로 고정해서 실행합니다.
- 못 함: 개발 환경의 네트워크 제한으로 실제 키를 넣은 DART/KIS/Alpha Vantage/ECOS 호출과 whohold.com 연결은 시험하지 못했습니다. ECOS의 기준금리·환율·물가 통계 코드도 실제 응답으로 확인이 필요합니다.

## Update an existing install

Bulliza moved off `finance.richgo.ai`. If this MCP is already cloned locally:

```bash
cd /path/to/ipac-mcp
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
      "args": ["-y", "github:reallygood83/ipac-mcp"]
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
      "args": ["-y", "github:reallygood83/ipac-mcp"]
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
git clone https://github.com/reallygood83/ipac-mcp.git
cd ipac-mcp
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
      "args": ["/absolute/path/to/ipac-mcp/dist/index.js"]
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
      "args": ["-y", "github:reallygood83/ipac-mcp"],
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
