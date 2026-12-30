<h1 align="center">api-grep</h1>

<p align="center"><b>Find every API your code calls, without running it.</b></p>

<p align="center">
  <a href="https://github.com/okapi-hq/api-grep/actions/workflows/ci.yml"><img src="https://github.com/okapi-hq/api-grep/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/okapi-hq/api-grep/releases"><img src="https://img.shields.io/github/v/release/okapi-hq/api-grep?color=202eea" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/okapi-hq/api-grep?color=202eea" alt="MIT license"></a>
</p>

<p align="center">
  <img src=".github/assets/terminal.png" width="900" alt="api-grep scan . lists ten API calls to Stripe, GitHub, Slack, OpenAI and Anthropic in four files, with the method, path and body fields of each">
</p>

Your `package.json` says you use `axios`. It doesn't say you post user emails to a CRM. api-grep reads the code and
lists each outbound HTTP and SDK call: the provider, the method and path, the fields it sends and how it authenticates.

- **Static.** No AI, no network access, and your code is never executed. The same code gives the same report.
- **Reads SDKs.** `stripe.customers.create()` is reported as the request it sends, `POST /v1/customers`. About 250 SDK
  packages are [supported](docs/sdk-support.md).
- **Says what it missed.** Files it could not read and SDKs it does not know are listed, so "0 calls" is never a guess.

## Quick start

In the repository to scan:

```sh
docker run --rm -t -v "$PWD:/repo:ro" ghcr.io/okapi-hq/api-grep scan /repo
```

<details>
<summary>From source, with Node.js 24+ and pnpm</summary>

```sh
git clone https://github.com/okapi-hq/api-grep.git && cd api-grep
pnpm install && pnpm build
node dist/cli.js scan path/to/your-repo
```

</details>

## Languages

<table align="center">
  <tr>
    <td align="center" width="80"><a href="docs/languages.md#typescript-javascript-and-html"><img src="https://cdn.simpleicons.org/typescript" width="32" height="32" alt="TypeScript"><br><sub><b>TypeScript</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#javascript-and-html"><img src="https://cdn.simpleicons.org/javascript" width="32" height="32" alt="JavaScript"><br><sub><b>JavaScript</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#javascript-and-html"><img src="https://cdn.simpleicons.org/html5" width="32" height="32" alt="HTML"><br><sub><b>HTML</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#python"><img src="https://cdn.simpleicons.org/python" width="32" height="32" alt="Python"><br><sub><b>Python</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#php"><img src="https://cdn.simpleicons.org/php" width="32" height="32" alt="PHP"><br><sub><b>PHP</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#kotlin"><img src="https://cdn.simpleicons.org/kotlin" width="32" height="32" alt="Kotlin"><br><sub><b>Kotlin</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#java"><img src="https://cdn.simpleicons.org/openjdk/ED8B00" width="32" height="32" alt="Java"><br><sub><b>Java</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#go"><img src="https://cdn.simpleicons.org/go" width="32" height="32" alt="Go"><br><sub><b>Go</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#rust"><img src="https://cdn.simpleicons.org/rust/CE422B" width="32" height="32" alt="Rust"><br><sub><b>Rust</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#dart"><img src="https://cdn.simpleicons.org/dart" width="32" height="32" alt="Dart"><br><sub><b>Dart</b></sub></a></td>
    <td align="center" width="80"><a href="docs/languages.md#shell"><img src="https://cdn.simpleicons.org/gnubash" width="32" height="32" alt="Shell"><br><sub><b>Shell</b></sub></a></td>
  </tr>
</table>

It also reads Vue, Svelte and Astro components, Jupyter notebooks, and the remote MCP servers declared in coding agents'
configuration files.

## Use it for

| | |
|---|---|
| **Audit a codebase** | `api-grep scan .` |
| **Review a pull request** | `api-grep scan . --changed-since origin/main` |
| **Try the endpoints** | `api-grep scan . --curl` |
| **Feed another tool** | `api-grep scan . --json` ([JSON Schema](schema/report.v1.json)) |
| **Scan over HTTP** | `api-grep serve` ([server guide](docs/server.md)) |

All options and exit codes are in [docs/cli.md](docs/cli.md).

## Privacy

Reports hold shapes, not data. Values that look like secrets become `<redacted>`, and credential headers keep their name
only. The scanned repository is treated as hostile input: see the [security model](docs/security-model.md).

## Documentation

[Command line](docs/cli.md) · [Report format](docs/report.md) · [How calls are detected](docs/detection.md) ·
[Supported SDKs](docs/sdk-support.md) · [Architecture](docs/languages.md) · [Server](docs/server.md) ·
[Accuracy](scripts/eval/README.md)

## Contributing

Missed a call? [Open an issue](https://github.com/okapi-hq/api-grep/issues/new/choose) with a few lines that reproduce
it. New SDKs and languages are welcome too: [CONTRIBUTING.md](.github/CONTRIBUTING.md) shows how to add one.

## License

[MIT](LICENSE). Built by [Okapi](https://www.okapi.bot), which opens a pull request when an API you call is about to
break.
