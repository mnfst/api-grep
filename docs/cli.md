# Command line

```sh
api-grep scan <dir>                                # table
api-grep scan <dir> --json                         # JSON report on stdout
api-grep scan <dir> --curl                         # one curl command per example request
api-grep scan <dir> --changed-since origin/main    # only files changed since a git ref
api-grep scan <dir> --language python,php          # some languages only
api-grep providers                                 # known providers, their hosts and SDK packages
api-grep schema                                    # JSON Schema of the report
api-grep serve --port 8080                         # HTTP server that scans uploaded archives
```

| option | description |
|---|---|
| `--language <ids>` | `typescript`, `javascript`, `html`, `python`, `php`, `kotlin`, `java`, `go`, `shell`, `rust`, `dart`, `mcp-config`, comma-separated (default: all with files) |
| `--json` | print the JSON report instead of the table |
| `--out <file>` | write the JSON report to a file |
| `--curl` | print example requests as curl commands |
| `--examples <n>` | example requests per call (default 3, `0` turns them off) |
| `--changed-since <ref>` | only scan files changed since a git ref, plus their direct importers |
| `--include <glob>` / `--exclude <glob>` | filter scanned files (repeatable); excluded files are still read to resolve imports |
| `--tsconfig <path>` | tsconfig to load (default: the nearest one, up to the repository root) |
| `--no-wrappers` | don't report calls to helper functions at their call sites |
| `--threads <n>` | threads to scan with (default: `API_GREP_THREADS`, else one per core; `1` scans in one thread) |

Exit codes: `0` complete scan, `2` partial scan (the report is still written, see
[diagnostics](report.md#diagnostics)), `1` fatal error.

Large TypeScript monorepos are scanned in batches and fit in a 2 GB heap. The CLI asks for 8 GB to go faster; set
`API_GREP_HEAP_MB` to change that, or `0` to keep Node's default. A repository with more than about 2 MB of source is
scanned on worker threads, one per core: the report is the same as on one thread, and each thread working on a
TypeScript batch holds its own copy of it ([docs/languages.md](languages.md#typescript-javascript-and-html)).

api-grep is also a library: `scan`, `finalizeReport`, `toJson`, `toTable`, `toCurl` and the report schema are
exported from [`src/index.ts`](../src/index.ts).

## What it reads

| language | HTTP clients |
|---|---|
| TypeScript, JavaScript | `fetch`, axios, got, ky, Node `http`, jQuery, `XMLHttpRequest`, node-soap, the Vercel AI SDK |
| HTML | inline `<script>` blocks and `<form>` actions; the scripts of Vue, Svelte and Astro components |
| Python | requests, httpx, aiohttp, urllib, urllib3, zeep, also in Jupyter notebooks |
| PHP | Guzzle, Laravel `Http`, Symfony HttpClient, curl, PSR-18, streams, WordPress, `SoapClient` |
| Kotlin, Java | OkHttp, `java.net.http`, `HttpURLConnection`, Ktor, Spring `RestTemplate` / `WebClient` / `RestClient`, Feign, Retrofit, Apache HttpClient, JAX-RS, AsyncHttpClient, Unirest, Vert.x |
| Go | `net/http` (`http.Get` / `Post` / `PostForm`, `http.NewRequest` sent by any client), go-retryablehttp, fhttp, Resty |
| Shell | curl, wget and HTTPie command lines in `.sh` / `.bash` / `.zsh` files and `#!` scripts, with the script's variables and wrapper functions |
| Rust | reqwest (async and blocking), ureq, awc, surf, isahc |
| Dart | package:http (functions, `Client`, `Request` / `MultipartRequest`), Dio (`BaseOptions`, `Options`, interceptors) |
| MCP configuration | the remote servers of `.mcp.json`, `mcp.json` (Cursor, VS Code, Roo, Kiro, Amazon Q), Claude Desktop, Windsurf, Cline, Gemini CLI, opencode, Codex and Zed configurations, and the `mcp-remote` / `supergateway` / `mcp-proxy` bridges to one |

GraphQL clients (Apollo, urql, Relay, graphql-request, gql), JSON-RPC clients (viem, ethers, web3, Solana), MCP
clients and Shopify's SDKs report the operation they send. The full list of SDKs per language is in
[sdk-support.md](sdk-support.md), and the patterns each front end follows are in
[detection.md](detection.md).

## Limitations

It's static analysis, so some things stay out of reach. A URL built from runtime data shows up as a placeholder
(`https://{baseUrl}/users`). A conditional between two static URLs reports the first one. An SDK without a registry
is listed in `coverage`, not as calls. Python and PHP have no type checker, so an HTTP client passed around without a
type is listed in `diagnostics` instead of guessed. The full list is in
[detection.md](detection.md#limitations).
