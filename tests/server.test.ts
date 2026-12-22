import { afterAll, beforeAll, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reserve } from "../dist/storage.js";

const client = new Client({ name: "test", version: "1" });
beforeAll(async () =>
  client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "./tests/mock.mjs", "./dist/index.js"],
      env: { PPQ_API_KEY: "test", PPQ_MAX_COST_PER_CALL_USD: "0.25" },
    }),
  ),
);
afterAll(() => client.close());
async function call(name: string, args: object = {}, error = false) {
  const r = await client.callTool({
    name: `ppq_${name}`,
    arguments: { ...args },
  });
  expect(Boolean(r.isError), JSON.stringify(r.content)).toBe(error);
  return r.content as { type: string; text: string }[];
}
const model = "new-model";
it("discovers tools and models", async () => {
  expect((await client.listTools()).tools.length).toBeGreaterThan(10);
  expect(
    JSON.parse((await call("list_models", { type: "image" }))[0].text).items[0]
      .id,
  ).toBe(model);
  await call("generate_image", { model: "missing" }, true);
});
it("returns image and respects price limits", async () => {
  const result = await call("generate_image", {
    model,
    delivery: "inline",
    client_request_id: "demo",
  });
  expect(result[1].type).toBe("image");
  expect(JSON.parse(result[0].text).id).toBe("demo");
  await call("generate_image", { model, n: 2 }, true);
  await call("generate_image", { model, n: 2, dry_run: true });
});
it("returns job IDs and polls separately", async () => {
  expect(
    JSON.parse(
      (await call("generate_video", { model, prompt: "test" }))[0].text,
    ).id,
  ).toBe("job");
  await call("get_video_status", { id: "job" });
});
it("uses multipart for uploaded edits and rejects path traversal", async () => {
  const result = await call("generate_image", {
    model,
    image_base64: "iVBORw==",
    image_format: "png",
  });
  expect(JSON.parse(result[0].text).data[0].name).toBe("input.png");
  await call(
    "generate_image",
    { model, image_file: "../secret", image_format: "png" },
    true,
  );
});
it("supports multipart transcription without strict limits", async () => {
  const free = new Client({ name: "fixture", version: "1" });
  await free.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "./tests/mock.mjs", "./dist/index.js"],
      env: { PPQ_API_KEY: "test" },
    }),
  );
  try {
    const r = await free.callTool({
      name: "ppq_transcribe_audio",
      arguments: { model, audio_base64: "YQ==", format: "wav" },
    });
    expect(r.content).toEqual([{ type: "text", text: '{"file":"audio.wav"}' }]);
  } finally {
    await free.close();
  }
});
it("enforces catalog paths and method", async () => {
  const args = { params: { q: "a&b" } };
  const get = await call("call_data_endpoint", {
    ...args,
    path: "/x/tweets/search",
  });
  expect(JSON.parse(get[0].text)).toEqual({ q: "a&b", method: "GET" });
  await call("call_data_endpoint", { ...args, path: "/api/reddit/search" });
  await call(
    "call_data_endpoint",
    { ...args, path: "/../credits/balance" },
    true,
  );
});
it("speaks and blocks unbounded audio charges", async () => {
  expect(
    (
      await call("generate_speech", {
        model,
        input: "ahoj",
        delivery: "inline",
      })
    )[0].type,
  ).toBe("audio");
  await call(
    "transcribe_audio",
    { model, audio_base64: "YQ==", format: "wav" },
    true,
  );
});
it("shares period reservations across connections", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ppq-"));
  const env = { ...process.env };
  try {
    Object.assign(process.env, {
      PPQ_STATE_DIR: dir,
      PPQ_API_KEY: "test",
      PPQ_DAILY_BUDGET_USD: "1",
      PPQ_MAX_COST_PER_CALL_USD: "1",
    });
    await reserve(0.6);
    await expect(reserve(0.5)).rejects.toThrow("Period budget");
  } finally {
    process.env = env;
    rmSync(dir, { recursive: true, force: true });
  }
});
