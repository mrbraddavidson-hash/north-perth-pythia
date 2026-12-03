import React, { useEffect, useRef } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { Contact, KIND_STYLE, ContactKind, distanceKm, bearingDeg, compassPoint } from './contacts';
import { NORTH_PERTH_COORDS } from '../../services/api';

const MAX_BOXES = 90;
const MAX_LABELS = 30;

const dms = (v: number, pos: string, neg: string) => {
  const a = Math.abs(v);
  const d = Math.floor(a);
  const m = Math.floor((a - d) * 60);
  const s = Math.round(((a - d) * 60 - m) * 60);
  return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"${v >= 0 ? pos : neg}`;
};

// Rough camera height above the ground from the zoom level (web mercator, 512 px tiles)
const cameraAltKm = (zoom: number, lat: number) => (40_075 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom / 2;

interface TacticalHudProps {
  map: maplibregl.Map | null;
  contacts: Contact[];
  trackedKey: string | null;
  mono?: boolean; // draw in white for the FLIR/NVG looks
}

// Screen-space detection boxes and IDs on everything in view, plus a heads-up readout. Canvas, redrawn on every
// map render (throttled to animation frames) so boxes stay glued to their targets while the camera moves.
export const TacticalHud: React.FC<TacticalHudProps> = ({ map, contacts, trackedKey, mono = false }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ contacts, trackedKey, mono });
  stateRef.current = { contacts, trackedKey, mono };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!map || !canvas) return;
    let raf = 0;

    const draw = () => {
      raf = 0;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const box = map.getContainer().getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(box.width * dpr) || canvas.height !== Math.round(box.height * dpr)) {
        canvas.width = Math.round(box.width * dpr);
        canvas.height = Math.round(box.height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, box.width, box.height);

      const { contacts: all, trackedKey: tracked, mono: white } = stateRef.current;
      const hud = white ? '#e5e7eb' : '#22d3ee';
      const center = map.getCenter();
      const zoom = map.getZoom();
      // Only things on the visible side of the globe, and not absurdly far at low zoom
      const maxKm = Math.min(9000, 25_000 / 2 ** Math.max(0, zoom - 1));
      const w = box.width;
      const h = box.height;
      const cx = w / 2;
      const cy = h / 2;

      const visible: { c: Contact; x: number; y: number; d: number }[] = [];
      const counts: Partial<Record<ContactKind, number>> = {};
      for (const c of all) {
        if (distanceKm(center.lat, center.lng, c.lat, c.lon) > maxKm) continue;
        const p = map.project([c.lon, c.lat]);
        if (p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > h + 20) continue;
        counts[c.kind] = (counts[c.kind] ?? 0) + 1;
        visible.push({ c, x: p.x, y: p.y, d: Math.hypot(p.x - cx, p.y - cy) });
      }
      visible.sort((a, b) => (a.c.key === tracked ? -1 : b.c.key === tracked ? 1 : a.d - b.d));

      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';
      const [hLat, hLon] = NORTH_PERTH_COORDS;
      const t = performance.now() / 1000;

      visible.slice(0, MAX_BOXES).forEach(({ c, x, y }, i) => {
        const isT = c.key === tracked;
        const color = white ? '#f8fafc' : KIND_STYLE[c.kind].color;
        const s = isT ? 22 + Math.sin(t * 4) * 2 : 13; // half-size
        const k = s * 0.45; // corner length
        ctx.strokeStyle = color;
        ctx.globalAlpha = isT ? 1 : 0.85;
        ctx.lineWidth = isT ? 2 : 1.2;
        ctx.beginPath();
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          ctx.moveTo(x + sx * s, y + sy * s - sy * k);
          ctx.lineTo(x + sx * s, y + sy * s);
          ctx.lineTo(x + sx * s - sx * k, y + sy * s);
        }
        ctx.stroke();
        if (isT) {
          ctx.beginPath();
          ctx.moveTo(x - s - 8, y);
          ctx.lineTo(x - s + 2, y);
          ctx.moveTo(x + s - 2, y);
          ctx.lineTo(x + s + 8, y);
          ctx.stroke();
        }
        if (!isT && i >= MAX_LABELS) return;
        const rng = distanceKm(hLat, hLon, c.lat, c.lon);
        const tag = `${c.kind.slice(0, 3).toUpperCase()} ${c.label}`;
        const sub = `${rng < 10 ? rng.toFixed(1) : Math.round(rng).toLocaleString()} KM`;
        ctx.fillStyle = 'rgba(2,6,23,0.75)';
        const tw = Math.max(ctx.measureText(tag).width, ctx.measureText(sub).width) + 6;
        ctx.fillRect(x + s + 3, y - s, tw, 22);
        ctx.fillStyle = color;
        ctx.fillText(tag, x + s + 6, y - s + 6);
        ctx.fillStyle = white ? '#cbd5e1' : '#94a3b8';
        ctx.fillText(sub, x + s + 6, y - s + 16);
      });
      ctx.globalAlpha = 1;

      // ---- Corner readouts ----
      const line = (text: string, x: number, y: number, align: CanvasTextAlign = 'left', color = hud) => {
        ctx.textAlign = align;
        ctx.fillStyle = 'rgba(2,6,23,0.55)';
        const tw = ctx.measureText(text).width;
        ctx.fillRect(align === 'right' ? x - tw - 3 : x - 3, y - 7, tw + 6, 13);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
        ctx.textAlign = 'left';
      };
      const now = new Date();
      const utc = now.toISOString().slice(11, 19);
      const top = 104; // below the map's button rows
      line(`GOD'S EYE // NORTH PERTH`, 12, top);
      line(`${utc}Z  ${now.toISOString().slice(0, 10)}`, 12, top + 15);
      line(`${dms(center.lat, 'N', 'S')} ${dms(center.lng, 'E', 'W')}`, 12, top + 30);
      const alt = cameraAltKm(zoom, center.lat);
      line(`ALT ${alt >= 10 ? Math.round(alt).toLocaleString() : alt.toFixed(1)} KM  HDG ${Math.round((map.getBearing() + 360) % 360)}°  TILT ${Math.round(map.getPitch())}°`, 12, top + 45);

      const kinds = (Object.keys(counts) as ContactKind[]).filter((kk) => counts[kk]);
      const rx = w - 52; // clear of the zoom / compass controls
      line(`CONTACTS IN VIEW ${visible.length}`, rx, 18, 'right');
      kinds.forEach((kk, i) => line(`${KIND_STYLE[kk].name.toUpperCase()} ${counts[kk]}`, rx, 18 + 15 * (i + 1), 'right', white ? '#e5e7eb' : KIND_STYLE[kk].color));

      const tc = tracked ? all.find((c) => c.key === tracked) : null;
      if (tc) {
        const rng = distanceKm(hLat, hLon, tc.lat, tc.lon);
        const brg = bearingDeg(hLat, hLon, tc.lat, tc.lon);
        const parts = [
          `LOCK ${tc.label}`,
          `RNG ${Math.round(rng).toLocaleString()} KM`,
          `BRG ${String(Math.round(brg)).padStart(3, '0')}° ${compassPoint(brg)}`,
          tc.altM !== null && tc.altM >= 0 ? `ALT ${tc.altM >= 100_000 ? `${Math.round(tc.altM / 1000)} KM` : `${Math.round(tc.altM / 0.3048).toLocaleString()} FT`}` : '',
          tc.speedKmh !== null ? `SPD ${Math.round(tc.speedKmh).toLocaleString()} KM/H` : '',
        ].filter(Boolean);
        line(parts.join('   '), cx, h - 92, 'center', white ? '#ffffff' : '#fde047');
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    map.on('render', schedule);
    map.on('resize', schedule);
    // Keep the tracked box pulsing even when the map is idle
    const pulse = window.setInterval(schedule, 120);
    schedule();
    return () => {
      map.off('render', schedule);
      map.off('resize', schedule);
      window.clearInterval(pulse);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [map]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-[15]" aria-hidden="true" />;
};
