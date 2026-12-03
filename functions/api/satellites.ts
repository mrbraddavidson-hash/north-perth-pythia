// Orbital elements (OMM JSON) for a few CelesTrak satellite groups, for SGP4 in the browser.
// CelesTrak asks clients not to download the same data more than once every 2 hours, so each group is cached
// at the edge (Cache API) and per isolate for 2 hours, and the last good copy is served if CelesTrak fails.
// GET /api/satellites?group=stations|visual|gps-ops|weather|starlink

const GROUPS = new Set(['stations', 'visual', 'gps-ops', 'weather', 'starlink']);
const FRESH_MS = 2 * 60 * 60_000;
const memory = new Map<string, { at: number; body: string }>();

// Only the fields SGP4 (satellite.js json2satrec) needs
const KEEP = [
  'OBJECT_NAME',
  'OBJECT_ID',
  'EPOCH',
  'MEAN_MOTION',
  'ECCENTRICITY',
  'INCLINATION',
  'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER',
  'MEAN_ANOMALY',
  'EPHEMERIS_TYPE',
  'CLASSIFICATION_TYPE',
  'NORAD_CAT_ID',
  'ELEMENT_SET_NO',
  'REV_AT_EPOCH',
  'BSTAR',
  'MEAN_MOTION_DOT',
  'MEAN_MOTION_DDOT',
];

const respond = (body: string, status: number, cache: string) =>
  new Response(body, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': status === 200 ? 'public, max-age=3600' : 'no-store',
      'X-Proxy-Cache': cache,
    },
  });

export const onRequestGet: PagesFunction = async ({ request, waitUntil }) => {
  const group = new URL(request.url).searchParams.get('group') ?? '';
  if (!GROUPS.has(group)) return respond(JSON.stringify({ error: 'Unknown group' }), 400, 'NONE');

  const hit = memory.get(group);
  if (hit && Date.now() - hit.at < FRESH_MS) return respond(hit.body, 200, 'HIT');

  // Shared edge cache across isolates
  const edge = (caches as unknown as { default: Cache }).default;
  const cacheKey = new Request(`https://celestrak-cache.internal/${group}`);
  const cached = await edge.match(cacheKey);
  if (cached) {
    const body = await cached.text();
    memory.set(group, { at: Date.now(), body });
    return respond(body, 200, 'EDGE');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`CelesTrak HTTP ${res.status}`);
    const rows = (await res.json()) as Record<string, unknown>[];
    if (!Array.isArray(rows)) throw new Error('Unexpected CelesTrak response');
    const slim = rows.map((r) => Object.fromEntries(KEEP.filter((k) => k in r).map((k) => [k, r[k]])));
    const body = JSON.stringify({ group, fetchedAt: new Date().toISOString(), satellites: slim });
    memory.set(group, { at: Date.now(), body });
    waitUntil(
      edge.put(cacheKey, new Response(body, { headers: { 'Cache-Control': `public, max-age=${FRESH_MS / 1000}` } }))
    );
    return respond(body, 200, 'MISS');
  } catch (err: any) {
    if (hit) return respond(hit.body, 200, 'STALE');
    return respond(JSON.stringify({ error: err?.message ?? 'Upstream error' }), 502, 'NONE');
  } finally {
    clearTimeout(timeout);
  }
};
