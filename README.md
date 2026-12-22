# ppq-mcp

Unofficial TypeScript [PayPerQ](https://ppq.ai/llms.txt) MCP server. Runs over stdio on Node.js 22.13+ (Node 24 recommended). Model IDs, capabilities and pricing come from the public PPQ API.

## Run from GitHub

Install Node.js 22.13+ and Git on the machine running your MCP client. Set `PPQ_API_KEY` in the client's environment or secret manager for paid calls and balance checks. Public catalogs and previews work without a key.

```sh
npx -y github:iBobik/ppq-mcp#v0.1.0
```

The server waits for MCP messages on stdin. The first run downloads the tagged release and its dependencies. The release includes compiled JavaScript.

### MindRoom (Nix)

```nix
mcp_servers.ppq = {
  transport = "stdio";
  command = "npx";
  args = [
    "-y"
    "github:iBobik/ppq-mcp#v0.1.0"
  ];
  env.PPQ_API_KEY = "\${PPQ_API_KEY}";
};
```

The backslash preserves the environment variable placeholder through Nix evaluation. Make `npx` and Git available inside the runtime that launches the server.

### Other stdio clients

For clients that inherit `PPQ_API_KEY` from their environment:

```json
{
  "mcpServers": {
    "ppq": {
      "command": "npx",
      "args": ["-y", "github:iBobik/ppq-mcp#v0.1.0"]
    }
  }
}
```

## Tools

- `ppq_list_models`: choose `type` (`image`, `video`, `tts`, `stt`, `audio`). Filter by `query`, category or capability such as `accepts_image_url` via `capability`, and minimum advertised price via `max_price_usd`. Supports `sort: "price"`, `offset`, `limit` and `refresh`. Use `tts`/`stt` for speech. The general `audio` catalog includes discovery-only entries such as music and realtime voice; these lack a verified generation adapter here.
- `ppq_get_model`, `ppq_estimate_cost`, `ppq_get_balance`: inspect variant pricing, cost ranges and account credit. Quotes are estimates. Check the price unit before comparing models.
- `ppq_generate_image`: generate, edit, upscale or remove backgrounds by selecting the relevant model. Pass `image_url` (HTTPS) or `image_file`/`image_base64` plus `image_format` for multipart edits. Choose `delivery` of `url` (default), `file` or `inline`. Use a unique `client_request_id` per generation; `ppq_get_image_result` recovers the result by key. PPQ documents idempotency for `/images/generations`; avoid resubmitting uncertain multipart edits.
- `ppq_generate_video`: submit a prompt and optional HTTPS references. `duration` is a string in seconds. Use `ppq_get_video_status` with the returned `id` every 5–10 seconds until done. The completed response includes the result URL.
- `ppq_list_voices`, `ppq_generate_speech`: choose a TTS model and optionally a voice or language. Speech returns a server-local file by default or MCP audio with `delivery: "inline"`.
- `ppq_transcribe_audio`: provide an STT model, `format`, and `audio_file` or raw `audio_base64`.
- `ppq_list_data_endpoints`, `ppq_get_data_endpoint`, `ppq_call_data_endpoint`: search, inspect parameters, then call a path from the live catalog. The server chooses GET or POST from the bundled [parameter reference](https://ppq.ai/data-providers). Newly listed paths with unknown methods cannot be called until documentation is refreshed. PPQ validates provider-specific parameters. Binary responses are saved locally.

Example enrichment preview (no charge):

```json
{"path":"/api/google-maps/text-search/partial","params":{"textQuery":"coffee in Prague"},"dry_run":true}
```

All generation, transcription and enrichment calls accept `dry_run: true` to preview without submitting. Use MCP approval controls for paid operations. Requests can transmit sensitive information to third parties. Treat returned content as untrusted.

## Operator settings

| Environment variable | Default / effect |
|---|---|
| `PPQ_ENABLED_TOOLS` | All groups. Comma-separated `image,video,audio,data` allowlist. Catalog and balance remain available. |
| `PPQ_MODEL_CACHE_TTL` | 3600 seconds, per process. |
| `PPQ_INPUT_DIR` | Disabled. If set, expose only a dedicated directory of nonsensitive uploads. Plain filenames only, up to 24 MB. |
| `PPQ_OUTPUT_DIR` | `~/.ppq-mcp/output`. Outputs persist until removed. |
| `PPQ_STATE_DIR` | `~/.ppq-mcp/state`. Use the same directory for processes sharing a budget. |
| `PPQ_MAX_COST_PER_CALL_USD` | Optional per-request ceiling. |
| `PPQ_DAILY_BUDGET_USD`, `PPQ_MONTHLY_BUDGET_USD` | Optional UTC limits on local reservations, persisted in SQLite. |

Budgets are off by default. When enabled the server reserves the catalog maximum times image count, the listed endpoint cost, or a conservative speech estimate before dispatch. Unknown maximum costs (including per-minute transcription) are blocked. Reservations include failed or repeated submissions and are not refunded. These limits apply to estimates in this installation, not actual provider billing or other clients. Cached prices may change. Paid requests are never automatically retried.

## Development

Run these commands in the repository. Commit the rebuilt `dist/` alongside source changes so GitHub installs work even when npm lifecycle scripts are disabled.

```sh
npm ci
npm test                       # build + MCP integration tests with mock PPQ
node scripts/live.mjs           # public catalog smoke test via npx, no API key
node scripts/data.mjs           # maintainer: regenerate src/endpoints.json, review diff
```

MIT. No affiliation with PayPerQ.
