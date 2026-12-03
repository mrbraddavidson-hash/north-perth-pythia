// Everything trackable in the 3D view as one shape, so track-lock, trails, "nearby", the tactical HUD and share
// links work the same for aircraft, ships, satellites, cameras, wildfires and earthquakes.
import type { FlightData, TrafficCamera } from '../../services/types';
import type { MilitaryFlight } from '../../services/godseye';
import type { MaritimeVessel } from '../../services/maritime';
import type { IssTelemetry } from '../../services/space';
import type { SeismicEvent } from '../../services/hazards';
import type { FireHotspot } from '../../services/weather4d';

export type ContactKind = 'flight' | 'military' | 'vessel' | 'satellite' | 'camera' | 'fire' | 'quake';

export interface Contact {
  key: string; // `${kind}:${id}`, stable across feed refreshes
  kind: ContactKind;
  id: string;
  label: string; // short ID shown on the HUD
  lat: number;
  lon: number;
  altM: number | null; // metres above sea level, when known
  headingDeg: number | null;
  speedKmh: number | null;
  detail: string; // one line for cards and lists
}

export const KIND_STYLE: Record<ContactKind, { name: string; color: string }> = {
  flight: { name: 'Aircraft', color: '#fbbf24' },
  military: { name: 'Military', color: '#22d3ee' },
  vessel: { name: 'Vessel', color: '#2dd4bf' },
  satellite: { name: 'Satellite', color: '#c084fc' },
  camera: { name: 'Camera', color: '#818cf8' },
  fire: { name: 'Wildfire', color: '#fb923c' },
  quake: { name: 'Earthquake', color: '#f87171' },
};

const KNOTS_TO_KMH = 1.852;
const FT_TO_M = 0.3048;

export interface ContactSources {
  flights?: FlightData[];
  milFlights?: MilitaryFlight[];
  vessels?: MaritimeVessel[];
  iss?: IssTelemetry | null;
  satellites?: Contact[]; // already in contact form (computed from orbits)
  cameras?: TrafficCamera[];
  fires?: FireHotspot[];
  earthquakes?: SeismicEvent[];
}

export function buildContacts(s: ContactSources): Contact[] {
  const out: Contact[] = [];
  s.flights?.forEach((f) =>
    out.push({
      key: `flight:${f.icao24}`,
      kind: 'flight',
      id: f.icao24,
      label: (f.callsign || f.icao24).trim().toUpperCase(),
      lat: f.latitude,
      lon: f.longitude,
      altM: f.altitudeMeters,
      headingDeg: f.trackHeading,
      speedKmh: f.velocityKmh,
      detail: [f.aircraftType, f.registration, f.squawk && `squawk ${f.squawk}`, f.originCountry, f.onGround && 'on ground']
        .filter(Boolean)
        .join(' · '),
    })
  );
  s.milFlights?.forEach((m) =>
    out.push({
      key: `military:${m.hex}`,
      kind: 'military',
      id: m.hex,
      label: (m.callsign || m.hex).trim().toUpperCase(),
      lat: m.latitude,
      lon: m.longitude,
      altM: m.altitudeFeet !== null ? m.altitudeFeet * FT_TO_M : null,
      headingDeg: m.headingDeg,
      speedKmh: m.speedKnots !== null ? m.speedKnots * KNOTS_TO_KMH : null,
      detail: [m.aircraftType ?? 'Military aircraft', m.registration, m.squawk && `squawk ${m.squawk}`].filter(Boolean).join(' · '),
    })
  );
  s.vessels?.forEach((v) =>
    out.push({
      key: `vessel:${v.mmsi}`,
      kind: 'vessel',
      id: String(v.mmsi),
      label: v.name.toUpperCase(),
      lat: v.latitude,
      lon: v.longitude,
      altM: 0,
      headingDeg: v.headingDeg,
      speedKmh: v.speedKnots * KNOTS_TO_KMH,
      detail: [v.vesselType, v.flag, v.destination && `→ ${v.destination}`, v.lengthMeters && `${v.lengthMeters} m`].filter(Boolean).join(' · '),
    })
  );
  // The ISS feed is used when the orbit layer hasn't computed it (satellites list wins)
  const hasIss = s.satellites?.some((c) => c.id === '25544');
  if (s.iss && !hasIss)
    out.push({
      key: 'satellite:25544',
      kind: 'satellite',
      id: '25544',
      label: 'ISS',
      lat: s.iss.latitude,
      lon: s.iss.longitude,
      altM: s.iss.altitudeKm * 1000,
      headingDeg: null,
      speedKmh: s.iss.velocityKmh,
      detail: `International Space Station · ${s.iss.altitudeKm} km`,
    });
  s.satellites?.forEach((c) => out.push(c));
  s.cameras?.forEach((c) =>
    out.push({
      key: `camera:${c.id}`,
      kind: 'camera',
      id: c.id,
      label: c.highway.toUpperCase(),
      lat: c.latitude,
      lon: c.longitude,
      altM: null,
      headingDeg: null,
      speedKmh: null,
      detail: c.name,
    })
  );
  s.fires?.forEach((f) =>
    out.push({
      key: `fire:${f.lat},${f.lon},${f.time}`,
      kind: 'fire',
      id: `${f.lat},${f.lon},${f.time}`,
      label: f.frpMw !== null ? `FIRE ${Math.round(f.frpMw)} MW` : 'FIRE',
      lat: f.lat,
      lon: f.lon,
      altM: null,
      headingDeg: null,
      speedKmh: null,
      detail: `Hotspot · ${f.satellite ?? f.sensor ?? 'satellite'}${f.agency ? ` · ${f.agency}` : ''}`,
    })
  );
  s.earthquakes?.forEach((q) =>
    out.push({
      key: `quake:${q.id}`,
      kind: 'quake',
      id: q.id,
      label: `M${q.magnitude}`,
      lat: q.latitude,
      lon: q.longitude,
      altM: -q.depthKm * 1000,
      headingDeg: null,
      speedKmh: null,
      detail: q.place,
    })
  );
  return out;
}

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const y = Math.sin(rad(bLon - aLon)) * Math.cos(rad(bLat));
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLon - aLon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const compassPoint = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

export function nearbyContacts(all: Contact[], target: Contact, radiusKm: number, limit = 40) {
  return all
    .filter((c) => c.key !== target.key)
    .map((c) => ({ c, km: distanceKm(target.lat, target.lon, c.lat, c.lon) }))
    .filter((x) => x.km <= radiusKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}
