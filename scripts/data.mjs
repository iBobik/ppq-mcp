// Generate the parameter reference separately; prices and availability stay live.
import { writeFile } from "node:fs/promises";
const html = await (await fetch("https://ppq.ai/data-providers")).text();
const { endpoints } = await (
  await fetch("https://api.ppq.ai/v1/data/endpoints")
).json();
const sections = html.split(
  />(GET|POST)<\/span><code[^>]*>(\/(?:api|x)\/[^<]+)<\/code>/,
);
const docs = {};
for (let i = 1; i < sections.length; i += 3) {
  const [method, path, body] = sections.slice(i, i + 3);
  const parameters = [...body.matchAll(/<tr>(.*?)<\/tr>/gs)]
    .map(([_, row]) =>
      [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)]
        .map(([, cell]) =>
          cell
            .replace(/<[^>]+>/g, "")
            .replaceAll("&quot;", '"')
            .replaceAll("&#x27;", "'")
            .replaceAll("&amp;", "&"),
        )
        .join(" | "),
    )
    .filter(Boolean);
  docs[path] = { method, parameters };
}
const missing = endpoints.filter(({ path }) => !docs[path]);
if (!endpoints.length || missing.length)
  throw Error(`Missing docs: ${JSON.stringify(missing)}`);
await writeFile("src/endpoints.json", JSON.stringify(docs, null, 2) + "\n");
