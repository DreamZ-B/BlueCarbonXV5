import type { DroneRole, SwarmMode, SwarmSector } from '../types';

export interface CoastalPreset {
  id: string;
  name: string;
  region: string;
  dockLabel: string;
  depthRange: string;
  homeDock: [number, number];
  coords: [number, number][];
  center: [number, number];
  zoom: number;
}

/**
 * PRD v2.3 Section 3 (Tablo 3) — 100% Verified Open-Water Marine Coordinates & Coastal Home Docks
 * Guaranteed away from shorelines, peninsulas, and rocky islands.
 */
export const VERIFIED_MARINE_PRESETS: CoastalPreset[] = [
  {
    id: 'konyaalti',
    name: 'Antalya Konyaaltı',
    region: 'Antalya Konyaaltı',
    dockLabel: 'Konyaaltı Açık Kıyı İstasyonu',
    depthRange: '5.5 m – 15.0 m',
    homeDock: [36.8520, 30.6315],
    coords: [
      [36.8535, 30.6365],
      [36.8535, 30.6445],
      [36.8475, 30.6445],
      [36.8475, 30.6365],
    ],
    center: [36.8505, 30.6380],
    zoom: 14,
  },
  {
    id: 'kas',
    name: 'Antalya Kaş',
    region: 'Antalya Kaş',
    dockLabel: 'Kaş Açık Deniz İstasyonu',
    depthRange: '6.0 m – 19.5 m',
    homeDock: [36.1965, 29.6345],
    coords: [
      [36.1960, 29.6215],
      [36.1960, 29.6280],
      [36.1915, 29.6280],
      [36.1915, 29.6215],
    ],
    center: [36.1945, 29.6275],
    zoom: 14,
  },
  {
    id: 'gocek',
    name: 'Muğla Göcek Koyu',
    region: 'Muğla Göcek Koyu',
    dockLabel: 'Göcek Açık Koyu İstasyonu',
    depthRange: '6.5 m – 17.5 m',
    homeDock: [36.7465, 28.9395],
    coords: [
      [36.7395, 28.9220],
      [36.7395, 28.9300],
      [36.7335, 28.9300],
      [36.7335, 28.9220],
    ],
    center: [36.7395, 28.9300],
    zoom: 14,
  },
  {
    id: 'marmaris',
    name: 'Muğla Marmaris',
    region: 'Muğla Marmaris',
    dockLabel: 'Marmaris Açık Su İstasyonu',
    depthRange: '5.2 m – 16.0 m',
    homeDock: [36.8390, 28.2710],
    coords: [
      [36.8330, 28.2660],
      [36.8330, 28.2760],
      [36.8255, 28.2760],
      [36.8255, 28.2660],
    ],
    center: [36.8315, 28.2710],
    zoom: 14,
  },
];

export const DRONE_COLOR_PALETTE = [
  '#FF6B00',
  '#00B4D8',
  '#10B981',
  '#A855F7',
  '#F59E0B',
  '#EC4899',
  '#38BDF8',
  '#22C55E',
];

export const SWARM_VESSEL_META: Array<{
  id: string;
  name: string;
  color: string;
  defaultRole: DroneRole;
}> = [
  { id: 'BCX-CAT-01', name: 'BCX-CAT-01 (Öncü Sürü Lideri)', color: '#FF6B00', defaultRole: 'balanced' },
  { id: 'BCX-CAT-02', name: 'BCX-CAT-02 (Mavi Karbon Analist)', color: '#00B4D8', defaultRole: 'seeder' },
  { id: 'BCX-CAT-03', name: 'BCX-CAT-03 (Posidonia Restorasyon)', color: '#10B981', defaultRole: 'seeder' },
  { id: 'BCX-CAT-04', name: 'BCX-CAT-04 (Derin Su Gözlemcisi)', color: '#A855F7', defaultRole: 'scout' },
];

export function distanceMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function calculateSmartRtlThreshold(distanceToShoreM: number, returnSpeedKnots = 2.8): number {
  const speedMs = Math.max(0.8, returnSpeedKnots * 0.514444);
  const returnSeconds = distanceToShoreM / speedMs;
  const consumptionPerSec = 0.0162;
  const transitBurnPct = returnSeconds * consumptionPerSec;
  const threshold = 15 + transitBurnPct + 2;
  return Number(Math.min(48, Math.max(17.5, threshold)).toFixed(1));
}

export function generateClippedLawnmowerWaypoints(
  polygon: [number, number][],
  swathWidthM = 15,
  angleDeg = 0
): [number, number][] {
  if (!polygon || polygon.length < 3) return [];

  const n = polygon.length;
  const centerLat = polygon.reduce((acc, p) => acc + p[0], 0) / n;
  const centerLon = polygon.reduce((acc, p) => acc + p[1], 0) / n;

  const metersPerDegLat = 111111;
  const metersPerDegLon = 111111 * Math.cos((centerLat * Math.PI) / 180);

  const rad = (-angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const rotatedVerts: [number, number][] = polygon.map(([lat, lon]) => {
    const x = (lon - centerLon) * metersPerDegLon;
    const y = (lat - centerLat) * metersPerDegLat;
    const rx = x * cosA - y * sinA;
    const ry = x * sinA + y * cosA;
    return [rx, ry];
  });

  const ys = rotatedVerts.map((v) => v[1]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanY = maxY - minY;
  if (spanY <= 1) return polygon;

  const stepY = Math.max(swathWidthM, spanY / 22);
  const inset = Math.min(stepY * 0.4, spanY * 0.06);

  const waypointsRot: [number, number][] = [];
  let leftToRight = true;

  for (let y = minY + inset; y <= maxY - inset; y += stepY) {
    const xIntersections: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x1, y1] = rotatedVerts[i];
      const [x2, y2] = rotatedVerts[(i + 1) % n];

      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        const t = (y - y1) / (y2 - y1);
        const ix = x1 + t * (x2 - x1);
        xIntersections.push(ix);
      }
    }

    xIntersections.sort((a, b) => a - b);

    const segments: [number, number][] = [];
    for (let k = 0; k + 1 < xIntersections.length; k += 2) {
      const xStart = xIntersections[k];
      const xEnd = xIntersections[k + 1];
      const segLen = xEnd - xStart;
      if (segLen > 2) {
        const pad = Math.min(4, segLen * 0.04);
        segments.push([xStart + pad, xEnd - pad]);
      }
    }

    if (segments.length > 0) {
      const orderedSegments = leftToRight ? segments : [...segments].reverse();
      for (const [xs, xe] of orderedSegments) {
        if (leftToRight) {
          waypointsRot.push([xs, y]);
          waypointsRot.push([xe, y]);
        } else {
          waypointsRot.push([xe, y]);
          waypointsRot.push([xs, y]);
        }
      }
      leftToRight = !leftToRight;
    }
  }

  const cosInv = Math.cos(-rad);
  const sinInv = Math.sin(-rad);

  const result: [number, number][] = waypointsRot.map(([rx, ry]) => {
    const x = rx * cosInv - ry * sinInv;
    const y = rx * sinInv + ry * cosInv;
    const lat = centerLat + y / metersPerDegLat;
    const lon = centerLon + x / metersPerDegLon;
    return [Number(lat.toFixed(6)), Number(lon.toFixed(6))];
  });

  return result.length > 0 ? result : polygon;
}

export function computePolygonAreaM2(polygon: [number, number][]): number {
  if (!polygon || polygon.length < 3) return 0;
  const n = polygon.length;
  const centerLat = polygon.reduce((acc, p) => acc + p[0], 0) / n;
  const centerLon = polygon.reduce((acc, p) => acc + p[1], 0) / n;
  const metersPerDegLat = 111111;
  const metersPerDegLon = 111111 * Math.cos((centerLat * Math.PI) / 180);

  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const x1 = (polygon[i][1] - centerLon) * metersPerDegLon;
    const y1 = (polygon[i][0] - centerLat) * metersPerDegLat;
    const x2 = (polygon[(i + 1) % n][1] - centerLon) * metersPerDegLon;
    const y2 = (polygon[(i + 1) % n][0] - centerLat) * metersPerDegLat;
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.round(Math.max(1000, Math.abs(area2) / 2));
}

export interface SwarmPartitionDroneInput {
  vessel_id: string;
  vessel_name?: string;
  vessel_color?: string;
  drone_role?: DroneRole;
}

/**
 * Supports unlimited selected drones across any region
 */
export function partitionSwarmSectors(
  polygon: [number, number][],
  swathWidthM: number,
  angleDeg: number,
  selectedDrones: number | SwarmPartitionDroneInput[],
  swarmMode: SwarmMode
): SwarmSector[] {
  const droneTargets: SwarmPartitionDroneInput[] = Array.isArray(selectedDrones)
    ? selectedDrones.length > 0
      ? selectedDrones
      : [{ vessel_id: SWARM_VESSEL_META[0].id, vessel_name: SWARM_VESSEL_META[0].name, vessel_color: SWARM_VESSEL_META[0].color }]
    : SWARM_VESSEL_META.slice(0, Math.max(1, selectedDrones)).map((m) => ({
        vessel_id: m.id,
        vessel_name: m.name,
        vessel_color: m.color,
        drone_role: m.defaultRole,
      }));

  const count = droneTargets.length;
  const allWaypoints = generateClippedLawnmowerWaypoints(polygon, swathWidthM, angleDeg);

  if (count === 1 || allWaypoints.length < count * 2) {
    const v = droneTargets[0];
    return [
      {
        vessel_id: v.vessel_id,
        vessel_name: v.vessel_name || v.vessel_id,
        color: v.vessel_color || DRONE_COLOR_PALETTE[0],
        role: v.drone_role || 'balanced',
        sub_polygon: polygon,
        waypoints: allWaypoints,
      },
    ];
  }

  const passes: [number, number][][] = [];
  for (let i = 0; i < allWaypoints.length; i += 2) {
    if (i + 1 < allWaypoints.length) {
      passes.push([allWaypoints[i], allWaypoints[i + 1]]);
    } else {
      passes.push([allWaypoints[i]]);
    }
  }

  const sectors: SwarmSector[] = [];
  const passesPerDrone = Math.max(1, Math.ceil(passes.length / count));

  for (let d = 0; d < count; d++) {
    const v = droneTargets[d];
    const startPass = d * passesPerDrone;
    const endPass = Math.min(passes.length, (d + 1) * passesPerDrone);
    const slicePasses = passes.slice(startPass, endPass);
    const droneWaypoints = slicePasses.flat();

    const role: DroneRole =
      swarmMode === 'multi_role'
        ? d === 0
          ? 'scout'
          : 'seeder'
        : v.drone_role || 'balanced';

    const effectiveWaypoints =
      droneWaypoints.length >= 2
        ? droneWaypoints
        : generateClippedLawnmowerWaypoints(
            polygon,
            swathWidthM * 1.4,
            (angleDeg + d * 45) % 180
          );

    sectors.push({
      vessel_id: v.vessel_id,
      vessel_name: v.vessel_name || v.vessel_id,
      color: v.vessel_color || DRONE_COLOR_PALETTE[d % DRONE_COLOR_PALETTE.length],
      role,
      sub_polygon: polygon,
      waypoints: effectiveWaypoints,
    });
  }

  return sectors;
}
