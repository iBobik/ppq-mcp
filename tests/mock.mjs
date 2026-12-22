import assert from "node:assert/strict";

globalThis.fetch = async (url, init) => {
  const { pathname, searchParams } = new URL(url);
  assert.equal(new URL(url).origin, "https://api.ppq.ai");
  const json = Response.json;
  const m = {
    id: "new-model",
    name: "New",
    type: "image",
    pricing: { min_price: 0.1, max_price: 0.2 },
  };
  if (pathname === "/v1/models")
    return json({ data: [{ ...m, type: searchParams.get("type") }] });
  if (pathname === "/v1/audio/models")
    return json({
      data: {
        tts: [
          {
            ...m,
            type: "tts",
            pricing: { unit: "per_1k_chars", api_price: 0.05 },
          },
        ],
        stt: [m],
      },
    });
  if (pathname === "/v1/data/endpoints")
    return json({
      endpoints: [
        { path: "/x/tweets/search", display_name: "Search", price_usd: 0.1 },
        { path: "/api/reddit/search", display_name: "Reddit", price_usd: 0.1 },
      ],
    });
  assert.equal(init.headers.get("authorization"), "Bearer test");
  if (pathname === "/v1/data/x/tweets/search")
    return json({ q: searchParams.get("q"), method: init.method });
  if (pathname === "/v1/data/api/reddit/search")
    return json(JSON.parse(init.body));
  if (pathname === "/v1/images/generations")
    return json({
      data: [{ b64_json: "iVBORw==" }],
      id: JSON.parse(init.body).client_request_id,
    });
  if (pathname === "/v1/images/edits")
    return json({ data: [{ name: init.body.get("image").name }] });
  if (pathname === "/v1/videos")
    return json({ id: "job", status: "pending" }, { status: 202 });
  if (pathname === "/v1/videos/job") return json({ status: "completed" });
  if (pathname === "/v1/audio/speech")
    return new Response(new Uint8Array([0]), {
      headers: { "Content-Type": "audio/mpeg" },
    });
  if (pathname === "/v1/audio/transcriptions")
    return json({ file: init.body.get("file").name });
  throw Error("Unexpected request");
};
