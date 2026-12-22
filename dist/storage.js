import { randomUUID } from "node:crypto";
import { constants, mkdirSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
export async function upload(file, base64, mime = "application/octet-stream") {
    if (file && base64)
        throw Error("Choose either a file or base64");
    if (base64)
        return new Blob([Buffer.from(base64, "base64")], { type: mime });
    const dir = process.env.PPQ_INPUT_DIR;
    if (!file || !dir || !/^[\p{L}\p{N}_-][\p{L}\p{N}_ .-]*$/u.test(file))
        throw Error("Provide base64 or a plain filename in PPQ_INPUT_DIR");
    const f = await open(join(dir, file), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const stat = await f.stat();
        if (!stat.isFile() || stat.size > 24_000_000)
            throw Error("Expected a regular file up to 24 MB");
        return new Blob([await f.readFile()], { type: mime });
    }
    finally {
        await f.close();
    }
}
function directory(variable, fallback) {
    const dir = resolve(process.env[variable] || join(homedir(), ".ppq-mcp", fallback));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
}
export function save(data, ext) {
    const file = join(directory("PPQ_OUTPUT_DIR", "output"), randomUUID() + "." + ext);
    writeFileSync(file, data, { flag: "wx", mode: 0o600 });
    return file;
}
function limit(name) {
    if (process.env[name] === undefined)
        return Infinity;
    const n = Number(process.env[name]);
    if (!Number.isFinite(n) || n < 0)
        throw Error(`Invalid ${name}`);
    return n;
}
// Reserve before dispatch, including ambiguous failures. Separate npx processes share the ledger.
export async function reserve(cost) {
    if (!process.env.PPQ_API_KEY)
        throw Error("Set PPQ_API_KEY");
    const call = limit("PPQ_MAX_COST_PER_CALL_USD");
    const daily = limit("PPQ_DAILY_BUDGET_USD");
    const monthly = limit("PPQ_MONTHLY_BUDGET_USD");
    if (Math.min(call, daily, monthly) === Infinity)
        return;
    if (cost == null || !Number.isFinite(cost) || cost < 0)
        throw Error("No price ceiling; budget blocks this operation");
    if (cost > call)
        throw Error("Per-call budget exceeded");
    if (Math.min(daily, monthly) === Infinity)
        return;
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(directory("PPQ_STATE_DIR", "state"), "budget.sqlite"));
    const day = new Date().toISOString().slice(0, 10);
    try {
        db.exec(`PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS spend(day TEXT PRIMARY KEY, usd REAL NOT NULL)`);
        const sum = db.prepare("SELECT coalesce(sum(usd),0) AS total FROM spend WHERE day LIKE ?");
        for (const [prefix, max] of [
            [day, daily],
            [day.slice(0, 7), monthly],
        ]) {
            if (Number(sum.get(prefix + "%").total) + cost > max + 1e-12)
                throw Error("Period budget exceeded");
        }
        db.prepare(`INSERT INTO spend VALUES(?,?) ON CONFLICT(day) DO UPDATE SET usd=usd+excluded.usd`).run(day, cost);
        db.exec("COMMIT");
    }
    finally {
        db.close();
    }
}
