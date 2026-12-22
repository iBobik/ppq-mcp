import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
const client = new Client({ name: "public-only", version: "1" });
await client.connect(
  new StdioClientTransport({
    command: "npx",
    args: ["--offline", "--yes", process.argv[2] ?? "."],
    env: { PPQ_API_KEY: "" },
  }),
);
try {
  for (const type of ["image", "video", "tts", "stt", "audio", "data"]) {
    const r = await client.callTool({
      name: type === "data" ? "ppq_list_data_endpoints" : "ppq_list_models",
      arguments: type === "data" ? {} : { type },
    });
    assert(!r.isError, r.content[0].text);
    const { total } = JSON.parse(r.content[0].text);
    assert(total > 0);
    console.log(type, total);
  }
} finally {
  await client.close();
}
