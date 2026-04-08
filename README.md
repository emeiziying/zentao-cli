# zentao-cli

`zentao-cli` is a Node.js 22 TypeScript CLI for Zentao RESTful API v1. Install the npm package as `zentao-cli`, then use the command `zentao`.

## Requirements

- macOS for local secret storage via Keychain
- Node.js 22 or newer
- A Zentao instance with `/api.php/v1` enabled

## Install

Install from npm:

```bash
npm install -g zentao-cli
```

Verify the command is available:

```bash
zentao --help
```

## Quick Start

Login and store credentials:

```bash
printf '%s' 'your-password' | zentao login \
  --base-url https://zentao.example.com \
  --account admin \
  --password-stdin \
  --pretty
```

Run a basic query:

```bash
zentao products list --page 1 --limit 20 --pretty
```

## Configuration

`zentao-cli` stores:

- `baseUrl` and `account` in the config file
- `password` and `token` in macOS Keychain

Config file path:

- `$XDG_CONFIG_HOME/zentao-cli/config.json`
- macOS default: `~/Library/Application Support/zentao-cli/config.json`

Environment variable overrides:

- `ZENTAO_BASE_URL`
- `ZENTAO_ACCOUNT`
- `ZENTAO_PASSWORD`
- `ZENTAO_TOKEN`

Priority order is command flags, then environment variables, then local config or Keychain.

## Commands

```text
zentao login --base-url <url> --account <account> [--password-stdin]
zentao logout
zentao whoami
zentao config show
zentao products list|get
zentao projects list|get
zentao executions list --project <id>
zentao executions get <id>
zentao stories list --product <id>
zentao stories get <id>
zentao bugs list --product <id>
zentao bugs get <id>
zentao tasks list --execution <id>
zentao tasks get <id>
zentao users list|get
zentao request <path> [--method GET] [--param key=value] [--body <json-or-@file>]
```

Shared flags:

```text
--pretty
--raw
--base-url <url>
--account <name>
--token <token>
--param key=value
--help
```

## Examples

List products:

```bash
zentao products list --page 1 --limit 20 --pretty
```

List stories for a product:

```bash
zentao stories list --product 3 --param status=unclosed --pretty
```

Call an unwrapped endpoint directly:

```bash
zentao request /products/1/stories --param status=unclosed --pretty
```

## Output contract

Wrapped `list` commands return:

```json
{
  "ok": true,
  "resource": "products",
  "scope": null,
  "page": 1,
  "total": 2,
  "limit": 20,
  "items": []
}
```

Wrapped `get` commands return:

```json
{
  "ok": true,
  "resource": "products",
  "id": 1,
  "item": {}
}
```

Errors return:

```json
{
  "ok": false,
  "error": {
    "code": "NOT_AUTHENTICATED",
    "message": "No saved token is available. Run `zentao login` or provide ZENTAO_TOKEN."
  }
}
```

## Development

Install dependencies:

```bash
pnpm install
```

Run the CLI from this repository:

```bash
node ./src/cli.ts --help
```

Link the current checkout globally for local development:

```bash
pnpm link --global
```

Run the test suite:

```bash
pnpm test
```
