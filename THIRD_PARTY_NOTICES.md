# Third-party MCP servers

ipac-mcp starts the MCP servers below as separate processes and relays their
tools. It does not copy or bundle their code: on first use, uv downloads each
pinned package from PyPI into its own environment. If uv is missing, ipac-mcp
downloads the official uv release (pinned version, SHA-256 checked) from
github.com/astral-sh/uv.

| Prefix | Package (pinned) | Author | License | Source |
| --- | --- | --- | --- | --- |
| `dart_` | opendart-mcp-server 1.4.12 | gyeongmin100 | MIT | https://github.com/gyeongmin100/Open-Dart-Plugin |
| `krx_` | pykrx-mcp 0.1.3 | sharebook-kr | MIT | https://github.com/sharebook-kr/pykrx-mcp |
| `kis_` | kstock-mcp 0.1.0 | ez2sarang | MIT | https://github.com/ez2sarang/kstock-mcp |
| `us_` | av-mcp 0.3.1 | Alpha Vantage | MIT | https://mcp.alphavantage.co |
| `hold_` | HOLD! remote server `https://whohold.com/mcp` | HOLD! | server code not public; nothing is bundled | https://github.com/oon4am-eng/hold-mcp |

Data comes from the services behind them (OpenDART, KRX, Korea Investment &
Securities, Alpha Vantage, whohold.com, Bank of Korea ECOS). Their terms of use
apply. ipac-mcp is not affiliated with any of these providers.
