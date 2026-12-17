# /rf

Use the `richgo-finance` MCP server to search and analyze stocks through Bulliza (`https://bulliza.com`, formerly Richgo Finance) public data.

## Input

Treat the user's arguments after `/rf` as a Korean stock name, ticker, or Richgo Finance screening request.

Examples:

- `/rf 셀트리온 분석해줘`
- `/rf 068270 분석`
- `/rf 저평가 total 상위 10개`
- `/rf 주식 랭킹 상위 종목 요약`
- `/rf 500만원 포트폴리오`
- `/rf 초보자용 포트폴리오 마법사`
- `/rf 오늘 뭐가 제일 좋아?`
- `/rf 나는 잘 모르니까 질문하면서 300만원 투자 전략 만들어줘`
- `/rf 이 결과를 Obsidian 볼트에 저장해줘`

## Workflow

1. Prefer MCP tools from the `richgo-finance` server.
2. For a single stock, call `richgo_search_stock` first when the input is a name.
3. If the name is ambiguous, show candidates briefly and choose the most likely main listed company when the user clearly meant it. For example, "셀트리온" usually means `068270` on KOSPI, not `068760` 셀트리온제약.
4. For analysis, call `richgo_analyze_stock` with the resolved ticker and use `richgo_get_stock_detail` when richer trend, score, or health data is needed.
5. Route natural language generously:
   - "뭐가 좋아?", "오늘의 추천", "투자 매력", "컨센서스", "상위 종목" -> `richgo_get_consensus_picks`
   - "500만원", "예산", "포트폴리오", "몇 주", "투자 전략" -> `richgo_build_portfolio`
   - "초보자", "질문하면서", "마법사", "잘 모르겠어" -> `richgo_guided_portfolio`
   - "저장", "Obsidian", "볼트", "노트" -> `richgo_save_obsidian_report` only if a vault path is provided or privately configured
6. For screens, use the matching tool:
   - `richgo_get_undervalued`
   - `richgo_get_rankings` (momentum / yield_premium / flow)
   - `richgo_get_ai_rankings` (compat → momentum)
   - `richgo_get_curation`
   - `richgo_get_scores`
7. For "오늘의 추천", "투자 매력", or "컨센서스" requests, prefer `richgo_get_consensus_picks`.
8. For budget-based portfolio requests, prefer `richgo_build_portfolio`.
9. For beginner wizard requests, prefer `richgo_guided_portfolio` so the client can ask for budget/risk profile through form elicitation when supported.
10. For Obsidian saves, use `richgo_save_obsidian_report` only when the user provides `vaultPath` or the local private env var `RICHGO_OBSIDIAN_VAULT_PATH` is configured. Never invent or hardcode a personal vault path.
11. Never invent, print, or commit Bulliza cookies. If the user has a PRO session, they must set `RICHGO_COOKIE_FILE` or `RICHGO_COOKIE` locally. If auth is missing, use public tools and tell them how to add their own cookie.
12. This MCP is also a gateway. Combine sources instead of relying on Bulliza alone (call `rf_sources_status` to see which are connected):
   - 공시·재무제표·배당·최대주주 원본 → `dart_*` (e.g. `dart_search_disclosures`, `dart_get_single_company_account`, `dart_get_single_financial_index`)
   - 일별 시세, PER/PBR/배당수익률, 시가총액, 투자자별 거래대금 → `krx_*`
   - 실시간 현재가·호가·차트, 공모주 일정 → `kis_*`
   - 5% 보유자, 국민연금 매매, 내부자 평균단가 → `hold_*`
   - 미국 주식 → `us_TOOL_LIST` → `us_TOOL_GET` → `us_TOOL_CALL`
   - 기준금리·환율·물가 → `ecos_*`
   When Bulliza scores and DART/KRX numbers disagree, say so and trust the official source (DART, KRX, ECOS).
13. Answer in Korean unless the user asks otherwise.

## Output

Make the report data-driven, concrete, and easy to follow. Do not list numbers
as a table only; turn the numbers into a short story about the company.

Preferred structure:

1. 한 줄 결론: "이 회사는 지금 어떤 상태인가?"
2. 기본 정보: 종목명, 코드, 시장, 기준일, 현재가, 시가총액.
3. 데이터 스토리:
   - 매출/이익: "얼마나 벌고 있고, 좋아지는 중인가?"
   - 수익성: "돈을 남기는 힘이 강한가?"
   - 현금흐름: "회계상 이익이 실제 현금으로 이어지는가?"
   - 재무안전성: "무리해서 성장하는 중인가, 버틸 힘이 있는가?"
   - 밸류에이션: "좋은 회사라는 점이 가격에 얼마나 반영됐는가?"
4. 쉬운 해석: 어려운 지표는 한 문장으로 풀어쓴다. Example: "PER 32.8은 투자자가 현재 이익의 32.8년치를 미리 지불하는 수준으로 볼 수 있습니다."
5. 투자 포인트와 리스크를 분리.
6. 다음에 확인할 질문 2-3개를 제안.
7. End with: "리치고 데이터는 참고용이며 투자 조언이 아닙니다."

When percentiles are available, explain them plainly. Example: "영업이익률 상위 5%는 코스피 기업 중 이익을 남기는 힘이 매우 강한 편이라는 뜻입니다."

If MCP tools are unavailable, say that the `richgo-finance` MCP server may need to be registered or restarted.
