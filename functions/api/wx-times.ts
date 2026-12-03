// Time ranges for the Environment Canada GeoMet layers the 3D view animates, shared by all visitors.
// GeoMet rate-limits bursts of GetCapabilities requests, so each layer is looked up at most every 5 minutes
// per isolate, one at a time, and the last good answer is served if a lookup fails.
// GET /api/wx-times?layers=A,B  ->  { ranges: { A: { start, end, stepMs } | null, ... } }

const ALLOWED = new Set([
  'GOES-East_1km_NaturalColor',
  'GOES-East_2km_NightMicrophysics',
  'Lightning_2.5km_Density',
  'HRDPS.CONTINENTAL_UU',
  'RADAR_1KM_RRAI',
]);
const FRESH_MS = 5 * 60_000;

interface TimeRange {
  start: number;
  end: number;
  stepMs: number;
}
const cache = new Map<string, { at: number; range: TimeRange | null }>();

async function lookup(layer: string): Promise<TimeRange | null> {
  const hit = cache.get(layer);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.range;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layer=${encodeURIComponent(layer)}`,
      { signal: controller.signal }
    );
    if (!res.ok) throw new Error(`GeoMet HTTP ${res.status}`);
    const xml = await res.text();
    const m = xml.match(/<Dimension name="time"[^>]*>\s*([^/<\s]+)\/([^/<\s]+)\/PT(\d+)([MH])\s*<\/Dimension>/);
    const range = m
      ? { start: Date.parse(m[1]), end: Date.parse(m[2]), stepMs: Number(m[3]) * (m[4] === 'H' ? 3_600_000 : 60_000) }
      : null;
    cache.set(layer, { at: Date.now(), range });
    return range;
  } catch {
    return hit?.range ?? null;
  } finally {
    clearTimeout(timeout);
  }
}

export const onRequestGet: PagesFunction = async ({ request }) => {
  const wanted = (new URL(request.url).searchParams.get('layers') ?? '')
    .split(',')
    .filter((l) => ALLOWED.has(l))
    .slice(0, ALLOWED.size);
  const ranges: Record<string, TimeRange | null> = {};
  for (const l of wanted) {
    const fresh = cache.get(l);
    // Space out uncached lookups so GeoMet doesn't see a burst
    if (Object.keys(ranges).length > 0 && !(fresh && Date.now() - fresh.at < FRESH_MS)) {
      await new Promise((r) => setTimeout(r, 400));
    }
    ranges[l] = await lookup(l);
  }
  return new Response(JSON.stringify({ ranges }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=120',
    },
  });
};
