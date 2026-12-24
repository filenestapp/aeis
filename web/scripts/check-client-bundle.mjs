import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// A loopback address with a port in browser code means a visitor's browser is
// told to call its own machine. Next.js itself uses port-less placeholders
// such as "http://localhost", which are never requested.
const LOOPBACK = /https?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\]):\d+[^\s"'`\\]*/gi;

/** Internal addresses found in a piece of browser code. */
export function findInternalAddresses(source, internalURL = "") {
  const found = new Set(source.match(LOOPBACK) ?? []);
  const configured = internalURL.replace(/\/$/, "");
  if (configured && source.includes(configured)) found.add(configured);
  return [...found];
}

export async function scanClientBundle(directory, internalURL) {
  const problems = [];
  let files = 0;
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|mjs|css|json|html)$/.test(entry.name)) continue;
    files += 1;
    const path = join(entry.parentPath, entry.name);
    for (const address of findInternalAddresses(await readFile(path, "utf8"), internalURL)) problems.push({ path, address });
  }
  return { files, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = resolve(process.cwd(), ".next/static");
  const { files, problems } = await scanClientBundle(directory, process.env.API_INTERNAL_URL);
  if (!files) {
    console.error(`No client files found in ${directory}`);
    process.exit(1);
  }
  if (problems.length) {
    console.error("Browser code contains an internal API address:");
    for (const { path, address } of problems) console.error(`  ${address}  in ${path}`);
    process.exit(1);
  }
  console.log(`Checked ${files} client files: no loopback or internal API address`);
}
