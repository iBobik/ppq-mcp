import { z } from "zod";
import docs from "./endpoints.json" with { type: "json" };
export async function request(path, body, auth = true) {
    const headers = new Headers();
    if (auth) {
        if (!process.env.PPQ_API_KEY)
            throw Error("Set PPQ_API_KEY");
        headers.set("Authorization", `Bearer ${process.env.PPQ_API_KEY}`);
    }
    if (body && !(body instanceof FormData))
        headers.set("Content-Type", "application/json");
    const r = await fetch("https://api.ppq.ai" + path, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(240000),
        method: body ? "POST" : "GET",
        body: body instanceof FormData ? body : JSON.stringify(body),
    });
    if (!r.ok) {
        await r.body?.cancel();
        throw Error(`PPQ HTTP ${r.status}; check credentials, balance and parameters before retrying`);
    }
    return r;
}
const cache = new Map();
export function clearCache() {
    cache.clear();
}
async function catalog(path) {
    const item = cache.get(path);
    if (item && item.until > Date.now())
        return item.value;
    const value = request("/v1/" + path, undefined, false).then((r) => r.json());
    cache.set(path, {
        until: Date.now() + 1000 * Number(process.env.PPQ_MODEL_CACHE_TTL ?? 3600),
        value,
    });
    try {
        return await value;
    }
    catch (e) {
        cache.delete(path);
        throw e;
    }
}
export const kind = z.enum(["image", "video", "tts", "stt", "audio"]);
const schema = z.looseObject({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    category: z.string().optional(),
    pricing: z.looseObject({
        api_price: z.number().optional(),
        min_price: z.number().optional(),
        max_price: z.number().optional(),
        per_generation: z.number().optional(),
        min_per_request: z.object({ api_price: z.number() }).optional(),
    }),
    voices: z
        .array(z.looseObject({ language: z.string().optional() }))
        .optional(),
    capabilities: z.record(z.string(), z.unknown()).optional(),
});
export async function models(type) {
    const audio = type === "tts" || type === "stt";
    const raw = await catalog(audio ? "audio/models" : `models?type=${type}`);
    const { data } = z.object({ data: z.unknown() }).parse(raw);
    return schema
        .array()
        .parse(audio ? z.record(z.string(), z.unknown()).parse(data)[type] : data);
}
export async function model(type, id) {
    const m = (await models(type)).find((x) => x.id === id);
    if (!m)
        throw Error(`Unknown ${type} model. Refresh ppq_list_models.`);
    return m;
}
export async function endpoints() {
    const { endpoints } = z
        .object({
        endpoints: z.array(z.object({
            path: z.string().regex(/^\/(api|x)\/[\w/-]+$/),
            display_name: z.string(),
            price_usd: z.number().nonnegative(),
        })),
    })
        .parse(await catalog("data/endpoints"));
    return endpoints.map((e) => ({ ...e, ...docs[e.path] }));
}
export function price(m, count = 1, chars) {
    const p = m.pricing;
    if (m.type === "tts" &&
        chars &&
        p.unit === "per_1k_chars" &&
        p.api_price != null) {
        // Conservative: each character can incur at most one chunk minimum.
        const min = p.min_per_request?.api_price ?? 0;
        return {
            estimated_usd: Math.max(min, (chars * p.api_price) / 1000),
            ceiling_usd: chars * Math.max(min, p.api_price / 1000),
        };
    }
    const upper = p.max_price ?? p.per_generation;
    return {
        min_usd: (p.min_price ?? p.per_generation ?? 0) * count,
        ceiling_usd: upper == null ? undefined : upper * count,
        unit_price: p.api_price,
        unit: p.unit,
    };
}
