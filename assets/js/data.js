const DATA_URL = "./data/draws.json";
const LOCAL_CACHE_KEY = "lottery-assistant-ssq-draws-cache-v1";

function readLocalCache() {
  try {
    const value = JSON.parse(localStorage.getItem(LOCAL_CACHE_KEY) || "null");
    return value && Array.isArray(value.draws) ? normalise(value) : null;
  } catch (_) { return null; }
}

function mergeCached(base, cached) {
  if (!cached) return base;
  const byIssue = new Map(base.draws.map((draw) => [String(draw.issue), draw]));
  for (const draw of cached.draws) byIssue.set(String(draw.issue), draw);
  const draws = [...byIssue.values()].sort((a, b) => String(a.issue).localeCompare(String(b.issue)));
  return { meta: { ...base.meta, ...cached.meta, count: draws.length }, draws };
}

function normalise(json) {
  const meta = json?.meta || {};
  const draws = (json?.draws || []).filter((d) => d && Array.isArray(d.reds) && d.reds.length === 6 && d.blue);
  draws.sort((a, b) => String(a.issue).localeCompare(String(b.issue)));
  return { meta, draws };
}

export async function fetchRemote(noCache = false) {
  const url = noCache ? `${DATA_URL}?t=${Date.now()}` : DATA_URL;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return normalise(await res.json());
}

export function readEmbedded() {
  if (typeof window === "undefined") return null;
  if (window.__SSQ_DATA__ && Array.isArray(window.__SSQ_DATA__.draws)) {
    return normalise(window.__SSQ_DATA__);
  }
  return null;
}

export async function loadDraws({ noCache = false } = {}) {
  try {
    const remote = await fetchRemote(noCache);
    const merged = mergeCached(remote, readLocalCache());
    return { ...merged, source: "remote" };
  } catch (err) {
    const cached = readLocalCache();
    if (cached) return { ...cached, source: "local-cache", fetchError: err };
    const embedded = readEmbedded();
    if (embedded) return { ...embedded, source: "embedded", fetchError: err };
    throw err;
  }
}
