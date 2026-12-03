// Active wildfire hotspots from the last 24 hours, from Natural Resources Canada's Canadian Wildland Fire
// Information System (CWFIS). Satellite fire detections (VIIRS, MODIS, Sentinel-3), not confirmed fires.
// Limited to Ontario, Quebec and the Great Lakes, slimmed to the fields the map uses. Cached for 30 minutes.

import { cachedHandler } from '../_lib/rss';

// WFS 2.0 with EPSG:4326 takes the box as lat,lon
const BBOX = '41,-96,57,-70,urn:ogc:def:crs:EPSG::4326';
const URL =
  'https://cwfis.cfs.nrcan.gc.ca/geoserver/public/ows?service=WFS&version=2.0.0&request=GetFeature' +
  '&typeNames=public:hotspots_last24hrs&outputFormat=application/json' +
  `&propertyName=lat,lon,rep_date,satellite,sensor,agency,frp&bbox=${BBOX}`;

interface Hotspot {
  lat: number;
  lon: number;
  rep_date: string;
  satellite: string | null;
  sensor: string | null;
  agency: string | null;
  frp: number | null;
}

export const onRequestGet: PagesFunction = cachedHandler(30 * 60_000, 900, async (signal) => {
  const res = await fetch(URL, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`CWFIS HTTP ${res.status}`);
  const json = (await res.json()) as { features?: { properties: Hotspot }[] };
  const fires = (json.features ?? [])
    .map((f) => f.properties)
    .filter((p) => typeof p.lat === 'number' && typeof p.lon === 'number')
    .map((p) => ({
      lat: Math.round(p.lat * 10000) / 10000,
      lon: Math.round(p.lon * 10000) / 10000,
      time: p.rep_date,
      satellite: p.satellite,
      sensor: p.sensor,
      agency: p.agency,
      frpMw: p.frp === null ? null : Math.round(p.frp * 10) / 10,
    }));
  return { fires };
});
