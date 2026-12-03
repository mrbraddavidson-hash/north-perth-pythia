// "4D" weather for the 3D view: Environment Canada GeoMet layers on one timeline (observed satellite clouds and
// lightning for the last few hours, HRDPS model wind for the next day) plus CWFIS wildfire hotspots.
// GeoMet sends Access-Control-Allow-Origin: *; it rate-limits bursts, so time ranges are cached.

export const GEOMET_LAYERS = {
  cloudsDay: 'GOES-East_1km_NaturalColor',
  cloudsNight: 'GOES-East_2km_NightMicrophysics',
  lightning: 'Lightning_2.5km_Density',
  windArrows: 'HRDPS.CONTINENTAL_UU',
  windSpeed: 'HRDPS.CONTINENTAL_WSPD',
} as const;

export const geometTiles = (layer: string, time: string, style = '') =>
  `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=${style}` +
  `&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true&time=${time}`;

export interface TimeRange {
  start: number; // ms
  end: number; // ms
  stepMs: number;
}

// Time ranges ("start/end/PTnM") for several layers at once, looked up and cached by /api/wx-times so
// visitors don't each hit GeoMet's GetCapabilities (it rate-limits bursts)
export async function fetchGeometTimeRanges(layers: string[]): Promise<Record<string, TimeRange | null> | null> {
  if (layers.length === 0) return {};
  try {
    const res = await fetch(`/api/wx-times?layers=${layers.map(encodeURIComponent).join(',')}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json?.ranges ?? null;
  } catch {
    return null;
  }
}

// The available time at or before `t` (snapped to the layer's step), or null when `t` is outside the range
export function snapToRange(range: TimeRange | null, t: number): string | null {
  if (!range || t < range.start - range.stepMs / 2 || t > range.end + range.stepMs / 2) return null;
  const clamped = Math.min(range.end, Math.max(range.start, t));
  const snapped = range.start + Math.round((clamped - range.start) / range.stepMs) * range.stepMs;
  return new Date(Math.min(range.end, snapped)).toISOString().replace('.000Z', 'Z');
}

// Sun elevation in degrees (NOAA low-precision formula, good to ~0.1°)
export function sunElevationDeg(lat: number, lon: number, at: Date): number {
  const rad = Math.PI / 180;
  const jd = at.getTime() / 86_400_000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = ((gmst * 15 + lon) * rad - ra);
  const el = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha));
  return el / rad;
}

// ---- Wildfire hotspots (CWFIS via /api/fires) ----
export interface FireHotspot {
  lat: number;
  lon: number;
  time: string;
  satellite: string | null;
  sensor: string | null;
  agency: string | null;
  frpMw: number | null; // fire radiative power, megawatts
}

export async function fetchFireHotspots(): Promise<FireHotspot[] | null> {
  try {
    const res = await fetch('/api/fires');
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json.fires) ? json.fires : null;
  } catch {
    return null;
  }
}
