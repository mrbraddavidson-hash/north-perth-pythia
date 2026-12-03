// Share links: camera, sensor look, layers and one tracked target in the URL hash, e.g.
//   #view=3d&cam=43.7317,-80.9525,11.5,62,-25&optic=flir&layers=flights,radar&track=flight:c0ffee
// A tracked target is a live handoff: it is found again only if it's still in the feed when the link opens.
import type { ActiveLayers, OpticMode } from './types';

export interface SharedCamera {
  lat: number;
  lon: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface SharedView {
  view?: '2d' | '3d';
  camera?: SharedCamera;
  optic?: OpticMode;
  layers?: (keyof ActiveLayers)[];
  track?: string;
}

const OPTICS: OpticMode[] = ['normal', 'flir', 'nvg', 'crt'];

export function readSharedView(hash = typeof window !== 'undefined' ? window.location.hash : ''): SharedView | null {
  if (!hash || hash.length < 2) return null;
  const p = new URLSearchParams(hash.slice(1));
  if (![...p.keys()].some((k) => ['view', 'cam', 'optic', 'layers', 'track'].includes(k))) return null;
  const out: SharedView = {};
  const view = p.get('view');
  if (view === '2d' || view === '3d') out.view = view;
  const cam = p.get('cam')?.split(',').map(Number);
  if (cam && cam.length === 5 && cam.every(Number.isFinite) && Math.abs(cam[0]) <= 90 && Math.abs(cam[1]) <= 180) {
    out.camera = { lat: cam[0], lon: cam[1], zoom: cam[2], pitch: cam[3], bearing: cam[4] };
  }
  const optic = p.get('optic') as OpticMode | null;
  if (optic && OPTICS.includes(optic)) out.optic = optic;
  const layers = p.get('layers');
  if (layers !== null) out.layers = layers.split(',').filter(Boolean) as (keyof ActiveLayers)[];
  const track = p.get('track');
  if (track && /^[a-z]+:.{1,80}$/.test(track)) out.track = track;
  return out;
}

export function buildShareUrl(v: SharedView): string {
  const p = new URLSearchParams();
  if (v.view) p.set('view', v.view);
  if (v.camera) {
    const c = v.camera;
    p.set('cam', [c.lat.toFixed(5), c.lon.toFixed(5), c.zoom.toFixed(2), Math.round(c.pitch), Math.round(c.bearing)].join(','));
  }
  if (v.optic && v.optic !== 'normal') p.set('optic', v.optic);
  if (v.layers) p.set('layers', v.layers.join(','));
  if (v.track) p.set('track', v.track);
  const { origin, pathname } = window.location;
  // URLSearchParams escapes commas and colons; they are safe in a fragment and easier to read
  return `${origin}${pathname}#${p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')}`;
}
