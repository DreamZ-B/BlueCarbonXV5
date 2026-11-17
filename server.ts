import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import Database from 'better-sqlite3';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure local storage directories exist inside the application root (./storage/reports, ./storage/exports, ./storage/snapshots)
const STORAGE_ROOT = path.resolve(__dirname, process.env.STORAGE_DIR || './storage');
const REPORTS_DIR = path.join(STORAGE_ROOT, 'reports');
const EXPORTS_DIR = path.join(STORAGE_ROOT, 'exports');
const SNAPSHOTS_DIR = path.join(STORAGE_ROOT, 'snapshots');

for (const dir of [STORAGE_ROOT, REPORTS_DIR, EXPORTS_DIR, SNAPSHOTS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const PUBLIC_DIR = path.join(__dirname, 'public');
if (!fs.existsSync(PUBLIC_DIR)) {
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
}
const MINIMAL_NAVY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
for (const iconFile of ['pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png']) {
  const iconPath = path.join(PUBLIC_DIR, iconFile);
  if (!fs.existsSync(iconPath)) {
    fs.writeFileSync(iconPath, MINIMAL_NAVY_PNG);
  }
}

// ============================================================================
// GEOMETRY & RAY-CASTING CONCAVE POLYGON CLIPPING ENGINE (SERVER-SIDE)
// ============================================================================
function distanceMeters(a: [number, number], b: [number, number]): number {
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

function calculateSmartRtlThreshold(distanceToShoreM: number, returnSpeedKnots = 2.8): number {
  const speedMs = Math.max(0.8, returnSpeedKnots * 0.514444);
  const returnSeconds = distanceToShoreM / speedMs;
  const consumptionPerSec = 0.0162;
  const transitBurnPct = returnSeconds * consumptionPerSec;
  const threshold = 15 + transitBurnPct + 2;
  return Number(Math.min(48, Math.max(17.5, threshold)).toFixed(1));
}

function generateClippedLawnmowerWaypoints(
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
    return [x * cosA - y * sinA, x * sinA + y * cosA];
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
        xIntersections.push(x1 + t * (x2 - x1));
      }
    }
    xIntersections.sort((a, b) => a - b);

    const segments: [number, number][] = [];
    for (let k = 0; k + 1 < xIntersections.length; k += 2) {
      const xStart = xIntersections[k];
      const xEnd = xIntersections[k + 1];
      if (xEnd - xStart > 2) {
        const pad = Math.min(4, (xEnd - xStart) * 0.04);
        segments.push([xStart + pad, xEnd - pad]);
      }
    }

    if (segments.length > 0) {
      const ordered = leftToRight ? segments : [...segments].reverse();
      for (const [xs, xe] of ordered) {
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
    return [
      Number((centerLat + y / metersPerDegLat).toFixed(6)),
      Number((centerLon + x / metersPerDegLon).toFixed(6)),
    ];
  });

  return result.length > 0 ? result : polygon;
}

const SWARM_META = [
  { id: 'BCX-CAT-01', name: 'BCX-CAT-01 (Öncü Sürü Lideri)', color: '#FF6B00', role: 'balanced' },
  { id: 'BCX-CAT-02', name: 'BCX-CAT-02 (Mavi Karbon Analist)', color: '#00B4D8', role: 'seeder' },
  { id: 'BCX-CAT-03', name: 'BCX-CAT-03 (Posidonia Restorasyon)', color: '#10B981', role: 'seeder' },
  { id: 'BCX-CAT-04', name: 'BCX-CAT-04 (Derin Su Gözlemcisi)', color: '#A855F7', role: 'scout' },
];

const DRONE_COLOR_PALETTE = [
  '#FF6B00',
  '#00B4D8',
  '#10B981',
  '#A855F7',
  '#F59E0B',
  '#EC4899',
  '#38BDF8',
  '#22C55E',
];

interface ServerSectorDroneInput {
  vessel_id: string;
  vessel_name?: string;
  vessel_color?: string;
  drone_role?: string;
}

function partitionSwarmSectorsServer(
  polygon: [number, number][],
  swathWidthM: number,
  angleDeg: number,
  selectedDrones: number | ServerSectorDroneInput[],
  swarmMode: string
) {
  const droneTargets: ServerSectorDroneInput[] = Array.isArray(selectedDrones)
    ? selectedDrones.length > 0
      ? selectedDrones
      : [
          {
            vessel_id: SWARM_META[0].id,
            vessel_name: SWARM_META[0].name,
            vessel_color: SWARM_META[0].color,
            drone_role: 'balanced',
          },
        ]
    : SWARM_META.slice(0, Math.max(1, selectedDrones)).map((m) => ({
        vessel_id: m.id,
        vessel_name: m.name,
        vessel_color: m.color,
        drone_role: m.role,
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
    passes.push(i + 1 < allWaypoints.length ? [allWaypoints[i], allWaypoints[i + 1]] : [allWaypoints[i]]);
  }

  const passesPerDrone = Math.max(1, Math.ceil(passes.length / count));
  const sectors = [];
  for (let d = 0; d < count; d++) {
    const v = droneTargets[d];
    const slice = passes.slice(d * passesPerDrone, Math.min(passes.length, (d + 1) * passesPerDrone)).flat();
    sectors.push({
      vessel_id: v.vessel_id,
      vessel_name: v.vessel_name || v.vessel_id,
      color: v.vessel_color || DRONE_COLOR_PALETTE[d % DRONE_COLOR_PALETTE.length],
      role: swarmMode === 'multi_role' ? (d === 0 ? 'scout' : 'seeder') : v.drone_role || 'balanced',
      sub_polygon: polygon,
      waypoints: slice.length >= 2 ? slice : allWaypoints,
    });
  }
  return sectors;
}

// ============================================================================
// SQLITE DATABASE INITIALIZATION & AUTO-RECOVERY AGAINST MALFORMED DISK IMAGE
// ============================================================================
const DB_PATH = path.join(STORAGE_ROOT, 'bluecarbonx.db');

function removeDatabaseFiles(dbFilePath: string) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const target = `${dbFilePath}${suffix}`;
    try {
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    } catch {
      // Ignore unlink errors
    }
  }
}

function openDatabaseWithAutoRecovery(dbFilePath: string): Database.Database {
  try {
    // If leftover WAL/SHM files exist from an unclean container shutdown, test integrity first
    const candidate = new Database(dbFilePath);
    candidate.pragma('busy_timeout = 5000');
    const check = candidate.pragma('quick_check', { simple: true });
    if (check !== 'ok') {
      candidate.close();
      throw new Error(`SQLite quick_check failed: ${String(check)}`);
    }
    candidate.pragma('journal_mode = DELETE');
    candidate.pragma('synchronous = NORMAL');
    return candidate;
  } catch (err) {
    console.warn('[BlueCarbonX DB] Malformed or locked SQLite file detected, rebuilding clean database...', err);
    removeDatabaseFiles(dbFilePath);
    const freshDb = new Database(dbFilePath);
    freshDb.pragma('busy_timeout = 5000');
    freshDb.pragma('journal_mode = DELETE');
    freshDb.pragma('synchronous = NORMAL');
    return freshDb;
  }
}

let db = openDatabaseWithAutoRecovery(DB_PATH);

const INIT_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    title TEXT DEFAULT 'Baş Mühendis',
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    two_factor_enabled INTEGER DEFAULT 1,
    two_factor_code TEXT DEFAULT '202601',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS drones (
    vessel_id TEXT PRIMARY KEY,
    vessel_name TEXT NOT NULL,
    vessel_color TEXT NOT NULL,
    drone_role TEXT NOT NULL,
    current_region TEXT NOT NULL,
    home_lat REAL NOT NULL,
    home_lon REAL NOT NULL,
    battery_pct REAL NOT NULL,
    capsules_remaining INTEGER NOT NULL,
    assigned_mission_id TEXT DEFAULT '',
    status TEXT DEFAULT 'IDLE_AT_DOCK',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS missions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    region_name TEXT NOT NULL,
    mission_type TEXT NOT NULL,
    home_dock_geojson TEXT DEFAULT '[36.8520, 30.6315]',
    polygon_geojson TEXT NOT NULL,
    waypoints_geojson TEXT NOT NULL,
    scan_angle_deg REAL DEFAULT 0,
    drone_count INTEGER DEFAULT 3,
    assigned_drones_geojson TEXT DEFAULT '[]',
    swarm_mode TEXT DEFAULT 'ai_partition',
    swarm_sectors_geojson TEXT DEFAULT '[]',
    swath_width_m REAL NOT NULL,
    target_speed_knots REAL NOT NULL,
    turn_radius_m REAL NOT NULL,
    status TEXT NOT NULL,
    total_area_m2 REAL NOT NULL,
    estimated_carbon_tco2 REAL NOT NULL,
    capsules_deployed INTEGER NOT NULL,
    avg_ph REAL NOT NULL,
    avg_o2 REAL NOT NULL,
    avg_temp REAL NOT NULL,
    avg_turbidity REAL NOT NULL,
    avg_seagrass_pct REAL NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saved_missions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    region_key TEXT NOT NULL,
    region_label TEXT NOT NULL,
    mission_type TEXT NOT NULL,
    scan_angle INTEGER DEFAULT 0,
    swath_width REAL DEFAULT 28,
    cruise_speed REAL DEFAULT 2.2,
    polygon_json TEXT NOT NULL,
    dock_coords_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS telemetry_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    mission_id TEXT NOT NULL,
    vessel_id TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    heading REAL NOT NULL,
    depth_m REAL NOT NULL,
    ph REAL NOT NULL,
    dissolved_o2_mgl REAL NOT NULL,
    temp_c REAL NOT NULL,
    turbidity_ntu REAL NOT NULL,
    seagrass_density_index REAL NOT NULL,
    battery_pct REAL NOT NULL,
    solar_watt REAL NOT NULL,
    npu_usage_pct REAL NOT NULL,
    rssi_dbm REAL NOT NULL,
    speed_knots REAL NOT NULL,
    port_rpm INTEGER NOT NULL,
    starboard_rpm INTEGER NOT NULL,
    control_mode TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seeding_events (
    id TEXT PRIMARY KEY,
    mission_id TEXT NOT NULL,
    vessel_id TEXT DEFAULT 'BCX-CAT-01',
    timestamp TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    trigger_type TEXT NOT NULL,
    capsule_count INTEGER NOT NULL,
    depth_m REAL NOT NULL,
    soil_suitability_score REAL NOT NULL,
    snapshot_path TEXT
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    download_url TEXT NOT NULL,
    format TEXT NOT NULL,
    mission_id TEXT NOT NULL,
    summary_text TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS regions (
    id TEXT PRIMARY KEY,
    key TEXT UNIQUE NOT NULL,
    name TEXT UNIQUE NOT NULL,
    dock_label TEXT NOT NULL,
    dock_lat REAL NOT NULL,
    dock_lon REAL NOT NULL,
    center_lat REAL NOT NULL,
    center_lon REAL NOT NULL,
    zoom INTEGER DEFAULT 15,
    polygon_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`;

try {
  db.exec(INIT_SCHEMA_SQL);
} catch (schemaErr) {
  console.warn('[BlueCarbonX DB] Schema execution failed on existing file, recreating database...', schemaErr);
  try {
    db.close();
  } catch {
    // ignore close error
  }
  removeDatabaseFiles(DB_PATH);
  db = new Database(DB_PATH);
  db.pragma('busy_timeout = 5000');
  db.pragma('journal_mode = DELETE');
  db.pragma('synchronous = NORMAL');
  db.exec(INIT_SCHEMA_SQL);
}

function ensureColumn(tableName: string, columnName: string, columnDef: string) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
    const exists = cols.some((c) => c.name.toLowerCase() === columnName.toLowerCase());
    if (!exists) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
    }
  } catch {
    // Table or column check safe guard
  }
}

// PRD v2.7 Section 2.1: Automatic SQLite Schema Repair (Safe Alter without data loss)
ensureColumn('users', 'title', "TEXT DEFAULT 'Baş Mühendis'");
ensureColumn('users', 'two_factor_enabled', 'INTEGER DEFAULT 1');
ensureColumn('users', 'two_factor_code', "TEXT DEFAULT '123456'");
ensureColumn('users', 'password_plain', "TEXT DEFAULT ''");
ensureColumn('drones', 'vessel_color', "TEXT DEFAULT '#FF6B00'");
ensureColumn('drones', 'drone_role', "TEXT DEFAULT 'balanced'");
ensureColumn('drones', 'current_region', "TEXT DEFAULT 'Antalya Konyaaltı'");
ensureColumn('drones', 'home_lat', 'REAL DEFAULT 36.8520');
ensureColumn('drones', 'home_lon', 'REAL DEFAULT 30.6315');
ensureColumn('drones', 'assigned_mission_id', "TEXT DEFAULT ''");
ensureColumn('drones', 'status', "TEXT DEFAULT 'HANGAR_IDLE'");
ensureColumn('missions', 'home_dock_geojson', "TEXT DEFAULT '[36.8520, 30.6315]'");
ensureColumn('missions', 'scan_angle_deg', 'REAL DEFAULT 0');
ensureColumn('missions', 'drone_count', 'INTEGER DEFAULT 3');
ensureColumn('missions', 'assigned_drones_geojson', "TEXT DEFAULT '[]'");
ensureColumn('missions', 'swarm_mode', "TEXT DEFAULT 'ai_partition'");
ensureColumn('missions', 'swarm_sectors_geojson', "TEXT DEFAULT '[]'");
ensureColumn('saved_missions', 'region_key', "TEXT DEFAULT 'kas'");
ensureColumn('saved_missions', 'region_label', "TEXT DEFAULT 'Antalya Kaş'");
ensureColumn('saved_missions', 'mission_type', "TEXT DEFAULT 'ai_seeding'");
ensureColumn('saved_missions', 'scan_angle', 'INTEGER DEFAULT 0');
ensureColumn('saved_missions', 'swath_width', 'REAL DEFAULT 28');
ensureColumn('saved_missions', 'cruise_speed', 'REAL DEFAULT 2.2');
ensureColumn('saved_missions', 'polygon_json', "TEXT DEFAULT '[]'");
ensureColumn('saved_missions', 'dock_coords_json', "TEXT DEFAULT '[36.1965, 29.6345]'");
ensureColumn('seeding_events', 'vessel_id', "TEXT DEFAULT 'BCX-CAT-01'");

// PRD v2.4 & v2.7 — Primary Admin Credentials Guaranteed on Every Startup
db.prepare("DELETE FROM users WHERE email = 'admin@bluecarbonx.org'").run();
const upsertUser = db.prepare(`
  INSERT OR REPLACE INTO users (id, name, title, email, password_hash, role, two_factor_enabled, two_factor_code, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
upsertUser.run(
  'usr-admin-1',
  'Dr. Deniz Kaya',
  'Sistem Yönetimi & Baş Mühendis',
  'admin@bluecarbonx.com.tr',
  'Admin123456',
  'admin',
  1,
  '123456',
  '2026-05-01T08:00:00Z'
);

// PRD v2.3 & v2.7 — Initial 100% Open-Water Coordinates & Dynamic Regions Seed
const KONYAALTI_DOCK: [number, number] = [36.8520, 30.6315];
const KONYAALTI_POLY: [number, number][] = [
  [36.8535, 30.6365],
  [36.8535, 30.6445],
  [36.8475, 30.6445],
  [36.8475, 30.6365],
];

const KAS_DOCK: [number, number] = [36.1965, 29.6345];
const KAS_POLY: [number, number][] = [
  [36.1960, 29.6215],
  [36.1960, 29.6280],
  [36.1915, 29.6280],
  [36.1915, 29.6215],
];

const GOCEK_DOCK: [number, number] = [36.7465, 28.9395];
const GOCEK_POLY: [number, number][] = [
  [36.7395, 28.9220],
  [36.7395, 28.9300],
  [36.7335, 28.9300],
  [36.7335, 28.9220],
];

const MARMARIS_DOCK: [number, number] = [36.8390, 28.2710];
const MARMARIS_POLY: [number, number][] = [
  [36.8330, 28.2660],
  [36.8330, 28.2760],
  [36.8255, 28.2760],
  [36.8255, 28.2660],
];

const INITIAL_REGIONS_SEED = [
  {
    id: 'reg-konyaalti',
    key: 'konyaalti',
    name: 'Antalya Konyaaltı',
    dock_label: 'Konyaaltı Kıyı İskelesi',
    dock: KONYAALTI_DOCK,
    center: [36.8505, 30.6395] as [number, number],
    zoom: 15,
    poly: KONYAALTI_POLY,
  },
  {
    id: 'reg-kas',
    key: 'kas',
    name: 'Antalya Kaş',
    dock_label: 'Kaş Kıyı İskelesi',
    dock: KAS_DOCK,
    center: [36.1942, 29.6265] as [number, number],
    zoom: 15,
    poly: KAS_POLY,
  },
  {
    id: 'reg-gocek',
    key: 'gocek',
    name: 'Muğla Göcek Koyu',
    dock_label: 'Göcek Kıyı İskelesi',
    dock: GOCEK_DOCK,
    center: [36.7385, 28.9295] as [number, number],
    zoom: 15,
    poly: GOCEK_POLY,
  },
  {
    id: 'reg-marmaris',
    key: 'marmaris',
    name: 'Muğla Marmaris',
    dock_label: 'Marmaris Kıyı İskelesi',
    dock: MARMARIS_DOCK,
    center: [36.8315, 28.2710] as [number, number],
    zoom: 15,
    poly: MARMARIS_POLY,
  },
];

const existingRegionCount = (db.prepare('SELECT COUNT(*) as cnt FROM regions').get() as { cnt: number }).cnt;
if (existingRegionCount === 0) {
  const insertRegion = db.prepare(`
    INSERT OR IGNORE INTO regions (
      id, key, name, dock_label, dock_lat, dock_lon, center_lat, center_lon, zoom, polygon_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const seedTime = '2026-05-01T08:00:00Z';
  for (const r of INITIAL_REGIONS_SEED) {
    insertRegion.run(
      r.id,
      r.key,
      r.name,
      r.dock_label,
      r.dock[0],
      r.dock[1],
      r.center[0],
      r.center[1],
      r.zoom,
      JSON.stringify(r.poly),
      seedTime
    );
  }
}

function slugifyRegionKey(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `bolge-${Date.now().toString().slice(-4)}`
  );
}

function resolveRegionDock(regionName: string): [number, number] {
  try {
    const clean = (regionName || '').trim();
    const row = db
      .prepare('SELECT dock_lat, dock_lon FROM regions WHERE LOWER(name) = LOWER(?) OR LOWER(key) = LOWER(?) LIMIT 1')
      .get(clean, clean) as { dock_lat: number; dock_lon: number } | undefined;
    if (row && Number.isFinite(row.dock_lat) && Number.isFinite(row.dock_lon)) {
      return [Number(row.dock_lat), Number(row.dock_lon)];
    }
  } catch {
    // Fallback below
  }
  const lower = (regionName || '').toLowerCase();
  if (lower.includes('kaş') || lower.includes('kas')) return KAS_DOCK;
  if (lower.includes('göcek') || lower.includes('gocek')) return GOCEK_DOCK;
  if (lower.includes('marmaris')) return MARMARIS_DOCK;
  return KONYAALTI_DOCK;
}

function resolveRegionPolygon(regionName: string): [number, number][] {
  try {
    const clean = (regionName || '').trim();
    const row = db
      .prepare('SELECT polygon_json FROM regions WHERE LOWER(name) = LOWER(?) OR LOWER(key) = LOWER(?) LIMIT 1')
      .get(clean, clean) as { polygon_json: string } | undefined;
    if (row && row.polygon_json) {
      const parsed = JSON.parse(row.polygon_json);
      if (Array.isArray(parsed) && parsed.length >= 3) {
        return parsed;
      }
    }
  } catch {
    // Fallback below
  }
  const lower = (regionName || '').toLowerCase();
  if (lower.includes('kaş') || lower.includes('kas')) return KAS_POLY;
  if (lower.includes('göcek') || lower.includes('gocek')) return GOCEK_POLY;
  if (lower.includes('marmaris')) return MARMARIS_POLY;
  return KONYAALTI_POLY;
}

const upsertMission = db.prepare(`
  INSERT OR REPLACE INTO missions (
    id, title, region_name, mission_type, home_dock_geojson, polygon_geojson, waypoints_geojson,
    scan_angle_deg, drone_count, assigned_drones_geojson, swarm_mode, swarm_sectors_geojson,
    swath_width_m, target_speed_knots, turn_radius_m, status,
    total_area_m2, estimated_carbon_tco2, capsules_deployed,
    avg_ph, avg_o2, avg_temp, avg_turbidity, avg_seagrass_pct,
    start_time, end_time
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const defaultMissions = [
  {
    id: 'MSN-11',
    title: 'Görev #11 — Antalya Konyaaltı (Baz Tarama)',
    region: 'Antalya Konyaaltı',
    type: 'scan_water',
    dock: KONYAALTI_DOCK,
    poly: KONYAALTI_POLY,
    angle: 0,
    assignedDrones: ['BCX-CAT-01', 'BCX-CAT-02'],
    mode: 'ai_partition',
    swath: 22,
    speed: 2.4,
    turn: 4.5,
    status: 'completed',
    area: 42500,
    carbon: 18.4,
    capsules: 120,
    ph: 7.92,
    o2: 6.4,
    temp: 21.8,
    turb: 3.4,
    seagrass: 41.5,
    start: '2026-05-15T07:30:00Z',
    end: '2026-05-15T14:15:00Z',
  },
  {
    id: 'MSN-12',
    title: 'Görev #12 — Antalya Konyaaltı (Sürü Restorasyon & Canlı İzleme)',
    region: 'Antalya Konyaaltı',
    type: 'ai_seeding',
    dock: KONYAALTI_DOCK,
    poly: KONYAALTI_POLY,
    angle: 0,
    assignedDrones: ['BCX-CAT-01', 'BCX-CAT-02', 'BCX-CAT-03'],
    mode: 'ai_partition',
    swath: 20,
    speed: 2.2,
    turn: 4.0,
    status: 'active',
    area: 48200,
    carbon: 34.8,
    capsules: 412,
    ph: 8.14,
    o2: 7.65,
    temp: 22.3,
    turb: 1.75,
    seagrass: 74.2,
    start: '2026-11-15T06:00:00Z',
    end: '2026-11-15T16:00:00Z',
  },
  {
    id: 'MSN-15',
    title: 'Görev #15 — Antalya Kaş (Açık Deniz Koridoru)',
    region: 'Antalya Kaş',
    type: 'ai_seeding',
    dock: KAS_DOCK,
    poly: KAS_POLY,
    angle: 45,
    assignedDrones: ['BCX-CAT-04'],
    mode: 'ai_partition',
    swath: 18,
    speed: 2.5,
    turn: 4.2,
    status: 'active',
    area: 63400,
    carbon: 51.2,
    capsules: 580,
    ph: 8.19,
    o2: 8.05,
    temp: 21.4,
    turb: 1.25,
    seagrass: 83.6,
    start: '2026-10-22T08:00:00Z',
    end: '2026-10-22T15:40:00Z',
  },
  {
    id: 'MSN-16',
    title: 'Görev #16 — Muğla Göcek Koyu (Açık Koy Restorasyon)',
    region: 'Muğla Göcek Koyu',
    type: 'ai_seeding',
    dock: GOCEK_DOCK,
    poly: GOCEK_POLY,
    angle: 90,
    assignedDrones: ['BCX-CAT-01', 'BCX-CAT-02'],
    mode: 'multi_role',
    swath: 18,
    speed: 2.1,
    turn: 3.8,
    status: 'completed',
    area: 54200,
    carbon: 39.4,
    capsules: 340,
    ph: 8.11,
    o2: 7.45,
    temp: 22.0,
    turb: 1.55,
    seagrass: 69.5,
    start: '2026-11-05T08:00:00Z',
    end: '2026-11-05T14:30:00Z',
  },
  {
    id: 'MSN-17',
    title: 'Görev #17 — Muğla Marmaris (Açık Su Koridoru)',
    region: 'Muğla Marmaris',
    type: 'ai_seeding',
    dock: MARMARIS_DOCK,
    poly: MARMARIS_POLY,
    angle: 135,
    assignedDrones: ['BCX-CAT-02', 'BCX-CAT-03'],
    mode: 'ai_partition',
    swath: 20,
    speed: 2.3,
    turn: 4.0,
    status: 'planned',
    area: 58900,
    carbon: 42.1,
    capsules: 190,
    ph: 8.16,
    o2: 7.8,
    temp: 21.9,
    turb: 1.42,
    seagrass: 76.0,
    start: '2026-11-18T08:00:00Z',
    end: '2026-11-18T15:00:00Z',
  },
];

for (const m of defaultMissions) {
  const wps = generateClippedLawnmowerWaypoints(m.poly, m.swath, m.angle);
  const sectorInputs = m.assignedDrones.map((id, i) => ({
    vessel_id: id,
    vessel_name: SWARM_META.find((s) => s.id === id)?.name || id,
    vessel_color: SWARM_META.find((s) => s.id === id)?.color || DRONE_COLOR_PALETTE[i % DRONE_COLOR_PALETTE.length],
    drone_role: SWARM_META.find((s) => s.id === id)?.role || 'balanced',
  }));
  const sectors = partitionSwarmSectorsServer(m.poly, m.swath, m.angle, sectorInputs, m.mode);
  upsertMission.run(
    m.id,
    m.title,
    m.region,
    m.type,
    JSON.stringify(m.dock),
    JSON.stringify(m.poly),
    JSON.stringify(wps),
    m.angle,
    m.assignedDrones.length,
    JSON.stringify(m.assignedDrones),
    m.mode,
    JSON.stringify(sectors),
    m.swath,
    m.speed,
    m.turn,
    m.status,
    m.area,
    m.carbon,
    m.capsules,
    m.ph,
    m.o2,
    m.temp,
    m.turb,
    m.seagrass,
    m.start,
    m.end
  );
}

// Seed default fleet into SQLite drones table if empty
const existingDroneCount = (db.prepare('SELECT COUNT(*) as cnt FROM drones').get() as { cnt: number }).cnt;
if (existingDroneCount === 0) {
  const insertDrone = db.prepare(`
    INSERT INTO drones (
      vessel_id, vessel_name, vessel_color, drone_role, current_region,
      home_lat, home_lon, battery_pct, capsules_remaining, assigned_mission_id, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const nowStr = new Date().toISOString();
  insertDrone.run('BCX-CAT-01', 'BCX-CAT-01 (Öncü Sürü Lideri)', '#FF6B00', 'balanced', 'Antalya Konyaaltı', KONYAALTI_DOCK[0], KONYAALTI_DOCK[1], 84.2, 158, 'MSN-12', 'ACTIVE_MISSION', nowStr);
  insertDrone.run('BCX-CAT-02', 'BCX-CAT-02 (Mavi Karbon Analist)', '#00B4D8', 'seeder', 'Antalya Konyaaltı', KONYAALTI_DOCK[0], KONYAALTI_DOCK[1], 68.5, 134, 'MSN-12', 'ACTIVE_MISSION', nowStr);
  insertDrone.run('BCX-CAT-03', 'BCX-CAT-03 (Posidonia Restorasyon)', '#10B981', 'seeder', 'Antalya Konyaaltı', KONYAALTI_DOCK[0], KONYAALTI_DOCK[1], 91.8, 176, 'MSN-12', 'ACTIVE_MISSION', nowStr);
  insertDrone.run('BCX-CAT-04', 'BCX-CAT-04 (Derin Su Gözlemcisi)', '#A855F7', 'scout', 'Antalya Kaş', KAS_DOCK[0], KAS_DOCK[1], 96.4, 200, 'MSN-15', 'ACTIVE_MISSION', nowStr);
}

// Reset seeding events to verified PRD v2.3 open-water coordinates
db.prepare('DELETE FROM seeding_events').run();
const insertSeed = db.prepare(`
  INSERT INTO seeding_events (id, mission_id, vessel_id, timestamp, lat, lon, trigger_type, capsule_count, depth_m, soil_suitability_score, snapshot_path)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const verifiedWaterSeeds: Array<[string, string, number, number, string, number, number]> = [
  ['MSN-12', 'BCX-CAT-01', 36.8522, 30.6382, 'auto_ai', 5, 93.4],
  ['MSN-12', 'BCX-CAT-02', 36.8508, 30.6405, 'auto_ai', 5, 91.2],
  ['MSN-12', 'BCX-CAT-03', 36.8492, 30.6422, 'manual_operator', 10, 95.8],
  ['MSN-12', 'BCX-CAT-01', 36.8515, 30.6428, 'auto_ai', 5, 89.7],
  ['MSN-15', 'BCX-CAT-04', 36.1945, 29.6245, 'auto_ai', 10, 96.4],
  ['MSN-15', 'BCX-CAT-04', 36.1932, 29.6262, 'auto_ai', 5, 94.1],
  ['MSN-16', 'BCX-CAT-01', 36.7372, 28.9255, 'auto_ai', 5, 92.0],
  ['MSN-17', 'BCX-CAT-02', 36.8295, 28.2705, 'auto_ai', 5, 90.5],
];
verifiedWaterSeeds.forEach((s, idx) => {
  insertSeed.run(
    `SEED-${300 + idx}`,
    s[0],
    s[1],
    new Date(Date.now() - (verifiedWaterSeeds.length - idx) * 420000).toISOString(),
    s[2],
    s[3],
    s[4],
    s[5],
    Number((5.8 + (idx % 4) * 1.4).toFixed(1)),
    s[6],
    null
  );
});

// ============================================================================
// MULTI-DRONE SWARM FLEET STATE (UNLIMITED DYNAMIC DRONES & REGIONAL ISOLATION)
// ============================================================================
interface DroneSimState {
  mission_id: string;
  assigned_mission_id: string;
  current_region: string;
  drone_status: 'ACTIVE_MISSION' | 'IDLE_AT_DOCK' | 'HANGAR_IDLE' | 'OFFLINE' | 'RTL';
  vessel_id: string;
  vessel_name: string;
  vessel_color: string;
  drone_role: 'balanced' | 'scout' | 'seeder';
  lat: number;
  lon: number;
  home_lat: number;
  home_lon: number;
  distance_to_shore_m: number;
  rtl_trigger_battery_pct: number;
  battery_swap_required: boolean;
  operational_phase:
    | 'docked'
    | 'transit'
    | 'active_scan'
    | 'smart_battery_rtl'
    | 'manual_rtl'
    | 'battery_swap_needed'
    | 'manual'
    | 'loiter'
    | 'emergency_stop';
  heading: number;
  depth_m: number;
  ph: number;
  dissolved_o2_mgl: number;
  temp_c: number;
  turbidity_ntu: number;
  seagrass_density_index: number;
  battery_pct: number;
  solar_watt: number;
  npu_usage_pct: number;
  rssi_dbm: number;
  speed_knots: number;
  port_rpm: number;
  starboard_rpm: number;
  control_mode: 'auto' | 'manual' | 'loiter' | 'rtl' | 'emergency_stop';
  capsules_remaining: number;
  jam_sensor_ok: boolean;
  edge_buffer_queued: number;
  offline_simulation: boolean;
  geofence_warning: boolean;
  shallow_warning: boolean;
  stage: 'scanning' | 'analyzing' | 'seeding';
  progress_pct: number;
  manual_throttle: number;
  manual_steering: number;
  trim_offset: number;
  led_brightness: number;
  last_manual_heartbeat: number;
  waypoint_idx: number;
  saved_waypoint_idx: number;
  assigned_waypoints: [number, number][];
}

const fleetState: Record<string, DroneSimState> = {};

function createDroneSimFromDbRow(row: Record<string, unknown>, idx: number): DroneSimState {
  const vid = String(row.vessel_id);
  const regionName = String(row.current_region || 'Antalya Konyaaltı');
  const assignedMsnId = String(row.assigned_mission_id || '');
  const homeLat = Number(row.home_lat || KONYAALTI_DOCK[0]);
  const homeLon = Number(row.home_lon || KONYAALTI_DOCK[1]);

  const msnRow = db.prepare('SELECT * FROM missions WHERE id = ?').get(assignedMsnId) as Record<string, unknown> | undefined;
  let assignedWps: [number, number][] = [];
  if (msnRow) {
    try {
      const sectors = JSON.parse(String(msnRow.swarm_sectors_geojson || '[]')) as Array<{ vessel_id: string; waypoints: [number, number][] }>;
      const match = sectors.find((s) => s.vessel_id === vid);
      assignedWps = match?.waypoints || JSON.parse(String(msnRow.waypoints_geojson || '[]'));
    } catch {
      assignedWps = [];
    }
  } else if (regionName.includes('Kaş')) {
    assignedWps = generateClippedLawnmowerWaypoints(KAS_POLY, 18, 45);
  } else {
    assignedWps = generateClippedLawnmowerWaypoints(KONYAALTI_POLY, 20, 0);
  }

  const isActiveMission = String(row.status) === 'ACTIVE_MISSION' && assignedWps.length > 0;
  const startCoord = isActiveMission
    ? assignedWps[idx % assignedWps.length]
    : [homeLat, homeLon];

  return {
    mission_id: assignedMsnId || 'MSN-12',
    assigned_mission_id: assignedMsnId,
    current_region: regionName,
    drone_status: isActiveMission ? 'ACTIVE_MISSION' : 'HANGAR_IDLE',
    vessel_id: vid,
    vessel_name: String(row.vessel_name || vid),
    vessel_color: String(row.vessel_color || DRONE_COLOR_PALETTE[idx % DRONE_COLOR_PALETTE.length]),
    drone_role: (String(row.drone_role || 'balanced') as DroneSimState['drone_role']),
    lat: isActiveMission ? Number((startCoord[0] + (idx % 3) * 0.00015).toFixed(6)) : homeLat,
    lon: isActiveMission ? Number((startCoord[1] + (idx % 3) * 0.00018).toFixed(6)) : homeLon,
    home_lat: homeLat,
    home_lon: homeLon,
    distance_to_shore_m: isActiveMission ? Math.round(distanceMeters([startCoord[0], startCoord[1]], [homeLat, homeLon])) : 0,
    rtl_trigger_battery_pct: calculateSmartRtlThreshold(distanceMeters([startCoord[0], startCoord[1]], [homeLat, homeLon]), 2.8),
    battery_swap_required: false,
    operational_phase: isActiveMission ? 'active_scan' : 'docked',
    heading: (88 + idx * 45) % 360,
    depth_m: Number((6.4 + idx * 0.9).toFixed(1)),
    ph: Number((8.12 + idx * 0.015).toFixed(2)),
    dissolved_o2_mgl: Number((7.55 + idx * 0.08).toFixed(2)),
    temp_c: 22.1,
    turbidity_ntu: Number((1.72 - idx * 0.08).toFixed(2)),
    seagrass_density_index: Number((74.0 + idx * 2.4).toFixed(1)),
    battery_pct: Number(row.battery_pct || 95.0),
    solar_watt: 212 + idx * 4,
    npu_usage_pct: isActiveMission ? 66 + idx * 3 : 18,
    rssi_dbm: -54 - idx * 2,
    speed_knots: isActiveMission ? 2.2 : 0.0,
    port_rpm: isActiveMission ? 1160 : 0,
    starboard_rpm: isActiveMission ? 1160 : 0,
    control_mode: isActiveMission ? 'auto' : 'loiter',
    capsules_remaining: Number(row.capsules_remaining ?? 200),
    jam_sensor_ok: true,
    edge_buffer_queued: 0,
    offline_simulation: false,
    geofence_warning: false,
    shallow_warning: false,
    stage: isActiveMission ? 'seeding' : 'scanning',
    progress_pct: isActiveMission ? 66 : 100,
    manual_throttle: 0,
    manual_steering: 0,
    trim_offset: 0,
    led_brightness: 80,
    last_manual_heartbeat: Date.now(),
    waypoint_idx: idx % Math.max(1, assignedWps.length),
    saved_waypoint_idx: 0,
    assigned_waypoints: assignedWps,
  };
}

const initialDbDrones = db.prepare('SELECT * FROM drones ORDER BY created_at ASC, vessel_id ASC').all() as Array<Record<string, unknown>>;
initialDbDrones.forEach((row, idx) => {
  fleetState[String(row.vessel_id)] = createDroneSimFromDbRow(row, idx);
});

let selectedVesselId = 'BCX-CAT-01';
const edgeBufferQueue: Array<Record<string, unknown>> = [];

interface SwarmMsg {
  id: string;
  timestamp: string;
  channel: 'V2V-MESH' | 'SWARM-AI' | 'BATTERY-RTL';
  from_vessel: string;
  to_vessel: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

const swarmMessages: SwarmMsg[] = [
  {
    id: 'MSG-101',
    timestamp: new Date(Date.now() - 180000).toISOString(),
    channel: 'SWARM-AI',
    from_vessel: 'GEMSTONE-O1-MASTER',
    to_vessel: 'FİLO (3 DRONE)',
    message: 'Antalya Konyaaltı Sektör A poligonu batarya kapasitelerine göre 3 otonom alt sektöre bölündü.',
    severity: 'info',
  },
  {
    id: 'MSG-102',
    timestamp: new Date(Date.now() - 95000).toISOString(),
    channel: 'V2V-MESH',
    from_vessel: 'BCX-CAT-01',
    to_vessel: 'BCX-CAT-02',
    message: 'Sektör-1 güney hattında seyrelmiş Posidonia (%34 örtü) tespit edildi. 3 adet öncelikli tohumlama koordinatı paylaşıldı.',
    severity: 'info',
  },
  {
    id: 'MSG-103',
    timestamp: new Date(Date.now() - 30000).toISOString(),
    channel: 'V2V-MESH',
    from_vessel: 'BCX-CAT-03',
    to_vessel: 'BCX-CAT-01',
    message: 'Derin su (-9.4m) biyo-kapsül ekimi tamamlandı. Çözünmüş O2 7.84 mg/L ile optimum seviyede.',
    severity: 'info',
  },
];

function pushSwarmMessage(
  channel: SwarmMsg['channel'],
  from_vessel: string,
  to_vessel: string,
  message: string,
  severity: SwarmMsg['severity'] = 'info'
) {
  const msg: SwarmMsg = {
    id: `MSG-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
    timestamp: new Date().toISOString(),
    channel,
    from_vessel,
    to_vessel,
    message,
    severity,
  };
  swarmMessages.unshift(msg);
  if (swarmMessages.length > 40) swarmMessages.pop();
  return msg;
}

// Seed recent multi-drone telemetry logs if fewer than 60 rows exist
const logCount = db.prepare('SELECT COUNT(*) as cnt FROM telemetry_logs').get() as { cnt: number };
if (logCount.cnt < 60) {
  const insertTelemetry = db.prepare(`
    INSERT INTO telemetry_logs (
      timestamp, mission_id, vessel_id, lat, lon, heading, depth_m, ph,
      dissolved_o2_mgl, temp_c, turbidity_ntu, seagrass_density_index,
      battery_pct, solar_watt, npu_usage_pct, rssi_dbm, speed_knots,
      port_rpm, starboard_rpm, control_mode
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const droneIds = ['BCX-CAT-01', 'BCX-CAT-02', 'BCX-CAT-03'];
  for (let i = 30; i >= 1; i--) {
    const ts = new Date(Date.now() - i * 2000).toISOString();
    droneIds.forEach((vid, dIdx) => {
      const d = fleetState[vid];
      insertTelemetry.run(
        ts,
        'MSN-12',
        vid,
        Number((d.lat + Math.sin(i * 0.2 + dIdx) * 0.0004).toFixed(6)),
        Number((d.lon + Math.cos(i * 0.2 + dIdx) * 0.0004).toFixed(6)),
        d.heading,
        Number((d.depth_m + Math.sin(i * 0.3 + dIdx) * 0.5).toFixed(2)),
        Number((d.ph + Math.sin(i * 0.25 + dIdx) * 0.03).toFixed(2)),
        Number((d.dissolved_o2_mgl + Math.cos(i * 0.25 + dIdx) * 0.12).toFixed(2)),
        Number((d.temp_c + Math.sin(i * 0.15 + dIdx) * 0.2).toFixed(1)),
        Number((d.turbidity_ntu + Math.cos(i * 0.3 + dIdx) * 0.15).toFixed(2)),
        Number((d.seagrass_density_index + Math.sin(i * 0.2 + dIdx) * 4).toFixed(1)),
        Number(Math.min(100, d.battery_pct + i * 0.08).toFixed(1)),
        d.solar_watt + (i % 7) - 3,
        d.npu_usage_pct + (i % 9) - 4,
        d.rssi_dbm + (i % 5) - 2,
        d.speed_knots,
        d.port_rpm,
        d.starboard_rpm,
        'auto'
      );
    });
  }
}

// ============================================================================
// OPENROUTER FREE MODELS AI HELPER
// ============================================================================
const FREE_OPENROUTER_MODELS = [
  process.env.OPENROUTER_MODEL || 'nvidia/llama-3.3-nemotron-super-49b-v1:free',
  'nvidia/llama-3.1-nemotron-70b-instruct:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-3-27b-it:free',
  'qwen/qwen-2.5-72b-instruct:free',
  'openrouter/free',
];

async function callOpenRouterFreeLLM(
  systemPrompt: string,
  userPrompt: string,
  fallbackGenerator: () => string
): Promise<{ text: string; modelUsed: string }> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === 'sk-or-v1-...' || apiKey.trim() === '') {
    return {
      text: fallbackGenerator(),
      modelUsed: 'BlueCarbonX-Edge-BioEngine (Otonom Biyometrik Analiz Motoru)',
    };
  }

  for (const model of FREE_OPENROUTER_MODELS) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
          'X-Title': 'BlueCarbonX Marine Telemetry & Swarm Platform',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.4,
          max_tokens: 700,
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          model?: string;
        };
        const content = data.choices?.[0]?.message?.content?.trim();
        if (content) {
          return { text: content, modelUsed: data.model || model };
        }
      }
    } catch {
      // Try next free model in fallback chain
    }
  }

  return {
    text: fallbackGenerator(),
    modelUsed: 'BlueCarbonX-Edge-BioEngine (Yedek Bilimsel Model)',
  };
}

// ============================================================================
// EXPRESS & WEBSOCKET SERVER SETUP
// ============================================================================
async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    if (req.url && req.url.startsWith('/ws')) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  app.use(express.json({ limit: '15mb' }));
  app.use('/storage', express.static(STORAGE_ROOT));

  function broadcast(event: string, payload: unknown) {
    const message = JSON.stringify({ event, payload });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }

  function getFleetArray() {
    const now = new Date().toISOString();
    return Object.values(fleetState).map((d) => ({
      ...d,
      timestamp: now,
    }));
  }

  function getActiveTelemetry() {
    const d = fleetState[selectedVesselId] || fleetState['BCX-CAT-01'];
    return { ...d, timestamp: new Date().toISOString() };
  }

  function getAllMissions() {
    const rows = db.prepare('SELECT * FROM missions ORDER BY start_time DESC').all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      region_name: r.region_name,
      mission_type: r.mission_type,
      home_dock: JSON.parse(String(r.home_dock_geojson || '[36.8520, 30.6315]')),
      polygon_coords: JSON.parse(String(r.polygon_geojson || '[]')),
      waypoints_coords: JSON.parse(String(r.waypoints_geojson || '[]')),
      scan_angle_deg: Number(r.scan_angle_deg || 0),
      drone_count: Number(r.drone_count || 3),
      assigned_drone_ids: JSON.parse(String(r.assigned_drones_geojson || '[]')),
      swarm_mode: String(r.swarm_mode || 'ai_partition'),
      swarm_sectors: JSON.parse(String(r.swarm_sectors_geojson || '[]')),
      swath_width_m: Number(r.swath_width_m),
      target_speed_knots: Number(r.target_speed_knots),
      turn_radius_m: Number(r.turn_radius_m),
      status: r.status,
      total_area_m2: Number(r.total_area_m2),
      estimated_carbon_tco2: Number(r.estimated_carbon_tco2),
      capsules_deployed: Number(r.capsules_deployed),
      avg_ph: Number(r.avg_ph),
      avg_o2: Number(r.avg_o2),
      avg_temp: Number(r.avg_temp),
      avg_turbidity: Number(r.avg_turbidity),
      avg_seagrass_pct: Number(r.avg_seagrass_pct),
      start_time: r.start_time,
      end_time: r.end_time,
    }));
  }

  function getAllRegions() {
    try {
      const rows = db.prepare('SELECT * FROM regions ORDER BY created_at ASC, id ASC').all() as Array<Record<string, unknown>>;
      return rows.map((r) => {
        let coords: [number, number][] = [];
        try {
          coords = JSON.parse(String(r.polygon_json || '[]'));
        } catch {
          coords = KONYAALTI_POLY;
        }
        const dockLat = Number(r.dock_lat || 36.8520);
        const dockLon = Number(r.dock_lon || 30.6315);
        const centerLat = Number(r.center_lat || dockLat);
        const centerLon = Number(r.center_lon || dockLon);
        return {
          id: String(r.id),
          key: String(r.key),
          name: String(r.name),
          region: String(r.name),
          dock_label: String(r.dock_label || `${r.name} Kıyı Hangarı`),
          home_dock: [dockLat, dockLon] as [number, number],
          center: [centerLat, centerLon] as [number, number],
          zoom: Number(r.zoom || 15),
          coords,
          created_at: String(r.created_at),
        };
      });
    } catch {
      return [];
    }
  }

  // PRD v2.7 Section 3 & 5: Upsert dynamic region/fleet hangar & synchronize idle drones' Home Dock
  function upsertRegionAndSyncIdleFleet(
    regionName: string,
    dockCoords?: [number, number],
    polyCoords?: [number, number][],
    dockLabel?: string,
    zoom = 15
  ) {
    const cleanName = (regionName || 'Antalya Kaş').trim();
    const existing = db
      .prepare('SELECT * FROM regions WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(cleanName) as Record<string, unknown> | undefined;

    const effectiveDock: [number, number] =
      Array.isArray(dockCoords) && dockCoords.length === 2
        ? [Number(dockCoords[0]), Number(dockCoords[1])]
        : existing
        ? [Number(existing.dock_lat), Number(existing.dock_lon)]
        : KONYAALTI_DOCK;

    let effectivePoly: [number, number][] = KONYAALTI_POLY;
    if (Array.isArray(polyCoords) && polyCoords.length >= 3) {
      effectivePoly = polyCoords;
    } else if (existing && existing.polygon_json) {
      try {
        const parsed = JSON.parse(String(existing.polygon_json));
        if (Array.isArray(parsed) && parsed.length >= 3) effectivePoly = parsed;
      } catch {
        // fallback
      }
    } else {
      // Create a default open-water square near the selected dock if no polygon was provided yet
      effectivePoly = [
        [Number((effectiveDock[0] - 0.0025).toFixed(6)), Number((effectiveDock[1] - 0.0040).toFixed(6))],
        [Number((effectiveDock[0] - 0.0025).toFixed(6)), Number((effectiveDock[1] + 0.0040).toFixed(6))],
        [Number((effectiveDock[0] - 0.0075).toFixed(6)), Number((effectiveDock[1] + 0.0040).toFixed(6))],
        [Number((effectiveDock[0] - 0.0075).toFixed(6)), Number((effectiveDock[1] - 0.0040).toFixed(6))],
      ];
    }

    const centerLat = Number(
      (effectivePoly.reduce((acc, p) => acc + p[0], 0) / effectivePoly.length).toFixed(6)
    );
    const centerLon = Number(
      (effectivePoly.reduce((acc, p) => acc + p[1], 0) / effectivePoly.length).toFixed(6)
    );

    if (existing) {
      db.prepare(`
        UPDATE regions
        SET dock_lat = ?, dock_lon = ?, center_lat = ?, center_lon = ?, polygon_json = ?, dock_label = ?
        WHERE id = ?
      `).run(
        effectiveDock[0],
        effectiveDock[1],
        centerLat,
        centerLon,
        JSON.stringify(effectivePoly),
        dockLabel || String(existing.dock_label || `${cleanName} Kıyı İskelesi`),
        existing.id
      );
    } else {
      const baseKey = slugifyRegionKey(cleanName);
      const uniqueKey = `${baseKey}-${Date.now().toString().slice(-4)}`;
      const regId = `reg-${uniqueKey}`;
      db.prepare(`
        INSERT INTO regions (
          id, key, name, dock_label, dock_lat, dock_lon, center_lat, center_lon, zoom, polygon_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        regId,
        uniqueKey,
        cleanName,
        dockLabel || `${cleanName} Kıyı İskelesi`,
        effectiveDock[0],
        effectiveDock[1],
        centerLat,
        centerLon,
        zoom,
        JSON.stringify(effectivePoly),
        new Date().toISOString()
      );
    }

    // Synchronize all drones belonging to this region's fleet with the new Home Dock!
    // Idle drones move immediately to the new Home Dock (0.0 kn), active drones update their RTL Home Dock target.
    const updateIdleDb = db.prepare(`
      UPDATE drones SET home_lat = ?, home_lon = ? WHERE vessel_id = ?
    `);
    let regionalIdx = 0;
    Object.values(fleetState).forEach((d) => {
      if (d.current_region.toLowerCase() === cleanName.toLowerCase()) {
        const dockLatOffset = Number((effectiveDock[0] + (regionalIdx % 4) * 0.0001).toFixed(6));
        const dockLonOffset = Number((effectiveDock[1] + (regionalIdx % 3) * 0.0001).toFixed(6));
        regionalIdx++;
        d.home_lat = dockLatOffset;
        d.home_lon = dockLonOffset;
        updateIdleDb.run(dockLatOffset, dockLonOffset, d.vessel_id);
        if (d.operational_phase === 'docked' || d.drone_status === 'HANGAR_IDLE' || d.speed_knots === 0) {
          d.lat = dockLatOffset;
          d.lon = dockLonOffset;
          d.speed_knots = 0;
        }
      }
    });

    const allRegions = getAllRegions();
    return allRegions.find((r) => r.name.toLowerCase() === cleanName.toLowerCase()) || allRegions[allRegions.length - 1];
  }

  function getAllSavedMissions() {
    try {
      const rows = db.prepare('SELECT * FROM saved_missions ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        region_key: String(r.region_key || 'kas'),
        region_label: String(r.region_label || 'Antalya Kaş'),
        mission_type: String(r.mission_type || 'ai_seeding'),
        scan_angle: Number(r.scan_angle || 0),
        swath_width: Number(r.swath_width || 28),
        cruise_speed: Number(r.cruise_speed || 2.2),
        polygon_coords: JSON.parse(String(r.polygon_json || '[]')),
        dock_coords: JSON.parse(String(r.dock_coords_json || '[36.8520, 30.6315]')),
        created_at: String(r.created_at),
      }));
    } catch {
      return [];
    }
  }

  function calculateHealthScore(ph: number, o2: number, temp: number, turbidity: number, seagrass: number) {
    const phScore = Math.max(0, 100 - Math.abs(8.15 - ph) * 90);
    const o2Score = Math.min(100, Math.max(0, ((o2 - 4.0) / 4.2) * 100));
    const tempScore = Math.max(0, 100 - Math.abs(22.0 - temp) * 6);
    const turbScore = Math.max(0, 100 - Math.max(0, turbidity - 0.8) * 18);
    const weighted = phScore * 0.2 + o2Score * 0.25 + tempScore * 0.15 + turbScore * 0.2 + seagrass * 0.2;
    return Math.round(Math.min(100, Math.max(0, weighted)));
  }

  // ==========================================================================
  // 1. PUBLIC READ-ONLY API ENDPOINTS
  // ==========================================================================
  app.get('/api/public/summary', (_req: Request, res: Response) => {
    const missions = getAllMissions();
    const seedingEvents = db
      .prepare('SELECT * FROM seeding_events ORDER BY timestamp DESC LIMIT 100')
      .all() as Array<Record<string, unknown>>;

    const totalScannedAreaM2 = missions.reduce((acc, m) => acc + m.total_area_m2, 0);
    const totalCapsulesDeployed = missions.reduce((acc, m) => acc + m.capsules_deployed, 0);
    const estimatedCarbonTco2 = Number(missions.reduce((acc, m) => acc + m.estimated_carbon_tco2, 0).toFixed(1));
    const equivalentTreesCount = Math.round(estimatedCarbonTco2 * 45.4);

    const active = getActiveTelemetry();
    const healthScore = calculateHealthScore(
      active.ph,
      active.dissolved_o2_mgl,
      active.temp_c,
      active.turbidity_ntu,
      active.seagrass_density_index
    );

    const clarityLabel =
      active.turbidity_ntu < 2.0
        ? 'Su Berraklığı: Çok İyi — Güneş Işığı Deniz Çayırlarına Rahatça Ulaşıyor'
        : active.turbidity_ntu < 3.5
          ? 'Su Berraklığı: Orta — Hafif Kıyı Bulanıklığı'
          : 'Su Berraklığı: Düşük — Askıda Katı Madde Yüksek';

    const oxygenLabel =
      active.dissolved_o2_mgl >= 7.0
        ? 'Oksijen Seviyesi: Balık ve Deniz Yaşamı İçin İdeal'
        : 'Oksijen Seviyesi: İzleniyor (Dengeli)';

    res.json({
      healthScore,
      clarityLabel,
      oxygenLabel,
      temperatureLabel: `Su Sıcaklığı: ${active.temp_c.toFixed(1)} °C (Posidonia Gelişimi İçin Uygun)`,
      phLabel: `Asitlik Dengesi (pH ${active.ph.toFixed(2)}): Doğal Alkali Deniz Dengesinde`,
      totalScannedAreaM2,
      totalCapsulesDeployed,
      estimatedCarbonTco2,
      equivalentTreesCount,
      latestTelemetry: active,
      fleet: getFleetArray(),
      swarmMessages,
      missions,
      seedingEvents,
      zones: [
        {
          id: 'zone-healthy-1',
          name: 'Antalya Konyaaltı Doğu Posidonia Çayırı',
          status: 'healthy',
          label: 'Sağlıklı Deniz Çayırı (%78 Yoğunluk)',
          densityPct: 78,
          carbonTco2: 34.8,
          coords: [
            [36.8535, 30.6365],
            [36.8535, 30.6405],
            [36.8505, 30.6405],
            [36.8505, 30.6365],
          ],
        },
        {
          id: 'zone-seeded-2',
          name: 'Konyaaltı Açık Su Mikro-Tohumlama Restorasyon Alanı',
          status: 'newly_seeded',
          label: 'Yeni Tohumlanan Mavi Karbon Alanı (412 Kapsül)',
          densityPct: 64,
          carbonTco2: 19.5,
          coords: [
            [36.8535, 30.6405],
            [36.8535, 30.6445],
            [36.8505, 30.6445],
            [36.8505, 30.6405],
          ],
        },
        {
          id: 'zone-risk-3',
          name: 'Konyaaltı Güney Koridoru — Seyrelmiş Çayır Bölgesi',
          status: 'at_risk',
          label: 'Riskli Bölge — Öncelikli Tohumlama Hedefi (%38 Yoğunluk)',
          densityPct: 38,
          carbonTco2: 8.2,
          coords: [
            [36.8505, 30.6365],
            [36.8505, 30.6445],
            [36.8475, 30.6445],
            [36.8475, 30.6365],
          ],
        },
      ],
    });
  });

  // ==========================================================================
  // 2. CORPORATE AUTHENTICATION & ADMIN MANAGEMENT (PRD v2.4 Section 2 & 3)
  // ==========================================================================
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password, otp, twoFactorCode } = req.body as {
      email?: string;
      password?: string;
      otp?: string;
      twoFactorCode?: string;
    };

    const normalizedEmail = (email || '').trim().toLowerCase();
    const submittedPassword = (password || '').trim();
    const submittedOtp = (otp || twoFactorCode || '').trim();

    if (!normalizedEmail || !submittedPassword || !submittedOtp) {
      return res.status(400).json({ error: 'Kurumsal E-Posta, Parola ve 2FA Kodu alanları zorunludur.' });
    }

    const userRow = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1')
      .get(normalizedEmail) as Record<string, unknown> | undefined;

    if (!userRow) {
      return res.status(401).json({ error: 'Bu e-posta adresiyle kayıtlı yetkili sistem yöneticisi bulunamadı.' });
    }

    const expectedPass = String(userRow.password_hash || '');
    const expectedOtp = String(userRow.two_factor_code || '');

    if (submittedPassword !== expectedPass) {
      return res.status(401).json({ error: 'Girilen kurumsal parola hatalı.' });
    }

    if (submittedOtp !== expectedOtp) {
      return res.status(401).json({ error: '2FA doğrulama kodu geçersiz.' });
    }

    return res.json({
      token: `bcx-jwt-${userRow.id}-${Date.now()}`,
      user: {
        id: String(userRow.id),
        name: String(userRow.name),
        title: String(userRow.title || 'Sistem Yöneticisi'),
        email: String(userRow.email),
        role: String(userRow.role || 'admin'),
        twoFactorEnabled: Boolean(userRow.two_factor_enabled),
      },
    });
  });

  app.get('/api/admin/users', (_req: Request, res: Response) => {
    try {
      const admins = db
        .prepare('SELECT id, name, title, email, password_hash AS password, role, two_factor_code, created_at FROM users ORDER BY created_at DESC')
        .all();
      res.json({ admins });
    } catch (err) {
      res.status(500).json({ error: 'Yönetici listesi okunamadı.', details: String(err), admins: [] });
    }
  });

  app.post('/api/admin/users', (req: Request, res: Response) => {
    try {
      const { name, title, email, password, twoFactorCode } = req.body as {
        name?: string;
        title?: string;
        email?: string;
        password?: string;
        twoFactorCode?: string;
      };

      const cleanName = (name || '').trim();
      const cleanTitle = (title || 'Bölge Sürü Yöneticisi').trim();
      const cleanEmail = (email || '').trim().toLowerCase();

      if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({ error: 'Ad Soyad ve geçerli kurumsal e-posta adresi zorunludur.' });
      }

      const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
      if (existing) {
        return res.status(409).json({ error: 'Bu e-posta adresi zaten yetkili yönetici olarak kayıtlı.' });
      }

      const randDigits = Math.floor(1000 + Math.random() * 9000);
      const suffixChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      const randSuffix =
        suffixChars[Math.floor(Math.random() * suffixChars.length)] +
        suffixChars[Math.floor(Math.random() * suffixChars.length)];
      const generatedPassword = (password || '').trim() || `BCX-${randDigits}-${randSuffix}!`;
      const generated2FA = (twoFactorCode || '').trim() || String(Math.floor(100000 + Math.random() * 899999));
      const userId = `usr-adm-${Date.now().toString().slice(-6)}`;
      const createdAt = new Date().toISOString();

      db.prepare(`
        INSERT INTO users (id, name, title, email, password_hash, role, two_factor_enabled, two_factor_code, created_at)
        VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)
      `).run(userId, cleanName, cleanTitle, cleanEmail, generatedPassword, generated2FA, createdAt);

      const admins = db
        .prepare('SELECT id, name, title, email, password_hash AS password, role, two_factor_code, created_at FROM users ORDER BY created_at DESC')
        .all();

      return res.json({
        success: true,
        credentials: {
          id: userId,
          name: cleanName,
          title: cleanTitle,
          email: cleanEmail,
          password: generatedPassword,
          twoFactorCode: generated2FA,
          created_at: createdAt,
        },
        admins,
      });
    } catch (err) {
      return res.status(500).json({ error: 'Sistem yöneticisi kaydedilemedi.', details: String(err) });
    }
  });

  app.delete('/api/admin/users/:id', (req: Request, res: Response) => {
    try {
      if (req.params.id === 'usr-admin-1') {
        return res.status(400).json({ error: 'Ana sistem yöneticisi hesabı silinemez.' });
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
      const admins = db
        .prepare('SELECT id, name, title, email, password_hash AS password, role, two_factor_code, created_at FROM users ORDER BY created_at DESC')
        .all();
      return res.json({ success: true, admins });
    } catch (err) {
      return res.status(500).json({ error: 'Yönetici silinemedi.', details: String(err) });
    }
  });

  // ==========================================================================
  // 2A. DYNAMIC UNLIMITED REGIONS / FLEET HANGARS ENDPOINTS (PRD v2.7 Section 3)
  // ==========================================================================
  app.get('/api/regions', (_req: Request, res: Response) => {
    try {
      res.json({ regions: getAllRegions() });
    } catch (err) {
      res.status(500).json({ error: 'Bölge listesi alınamadı.', details: String(err), regions: [] });
    }
  });

  app.post('/api/regions', (req: Request, res: Response) => {
    try {
      const {
        name,
        dock_label,
        home_dock,
        coords,
        zoom = 15,
      } = req.body as {
        name?: string;
        dock_label?: string;
        home_dock?: [number, number];
        coords?: [number, number][];
        zoom?: number;
      };

      const cleanName = (name || '').trim();
      if (!cleanName) {
        return res.status(400).json({ error: 'Bölge / Filo Hangarı adı zorunludur.' });
      }

      const region = upsertRegionAndSyncIdleFleet(
        cleanName,
        home_dock,
        coords,
        dock_label,
        Number(zoom) || 15
      );
      const regions = getAllRegions();
      const updatedFleet = getFleetArray();

      broadcast('regions:updated', regions);
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: updatedFleet,
        swarmMessages,
        selectedVesselId,
      });

      return res.json({
        success: true,
        region,
        regions,
        fleet: updatedFleet,
      });
    } catch (err) {
      return res.status(500).json({ error: 'Yeni bölge / filo hangarı kaydedilemedi.', details: String(err) });
    }
  });

  app.delete('/api/regions/:id', (req: Request, res: Response) => {
    try {
      const regCount = (db.prepare('SELECT COUNT(*) as cnt FROM regions').get() as { cnt: number }).cnt;
      if (regCount <= 1) {
        return res.status(400).json({ error: 'Sistemde en az 1 aktif bölge / filo hangarı kalmalıdır.' });
      }
      db.prepare('DELETE FROM regions WHERE id = ? OR key = ?').run(req.params.id, req.params.id);
      const regions = getAllRegions();
      broadcast('regions:updated', regions);
      return res.json({ success: true, regions });
    } catch (err) {
      return res.status(500).json({ error: 'Bölge silinemedi.', details: String(err) });
    }
  });

  // ==========================================================================
  // 2B. UNLIMITED FLEET / DRONE MANAGEMENT ENDPOINTS (PRD v2.3 & v2.7)
  // ==========================================================================
  app.get('/api/drones', (_req: Request, res: Response) => {
    try {
      const drones = db.prepare('SELECT * FROM drones ORDER BY created_at ASC, vessel_id ASC').all();
      res.json({ drones, fleet: getFleetArray(), regions: getAllRegions() });
    } catch (err) {
      res.status(500).json({ error: 'Filo listesi okunamadı.', details: String(err), drones: [], fleet: [] });
    }
  });

  app.post('/api/drones', (req: Request, res: Response) => {
    try {
      const {
        vessel_id,
        vessel_name,
        current_region = 'Antalya Konyaaltı',
        drone_role = 'balanced',
        battery_pct = 100,
        capsules_remaining = 200,
        home_dock,
      } = req.body as {
        vessel_id?: string;
        vessel_name?: string;
        current_region?: string;
        drone_role?: 'balanced' | 'scout' | 'seeder';
        battery_pct?: number;
        capsules_remaining?: number;
        home_dock?: [number, number];
      };

      const cleanRegion = (current_region || 'Antalya Konyaaltı').trim();
      // Ensure region exists in SQLite regions table (supports 5th, 6th, 7th... fleets dynamically)
      upsertRegionAndSyncIdleFleet(cleanRegion, home_dock);

      const existingCount = Object.keys(fleetState).length;
      const cleanId =
        (vessel_id || `BCX-CAT-${String(existingCount + 1).padStart(2, '0')}`)
          .trim()
          .toUpperCase()
          .replace(/\s+/g, '-');

      if (fleetState[cleanId]) {
        return res.status(409).json({ error: `${cleanId} kodlu drone filoda zaten mevcut.` });
      }

      const dock = resolveRegionDock(cleanRegion);
      const offsetLat = Number((dock[0] + ((existingCount % 5) - 2) * 0.00014).toFixed(6));
      const offsetLon = Number((dock[1] + ((existingCount % 4) - 1) * 0.00016).toFixed(6));
      const color = DRONE_COLOR_PALETTE[existingCount % DRONE_COLOR_PALETTE.length];
      const displayName = (vessel_name || `${cleanId} (Otonom Katamaran)`).trim();
      const createdAt = new Date().toISOString();

      db.prepare(`
        INSERT INTO drones (
          vessel_id, vessel_name, vessel_color, drone_role, current_region,
          home_lat, home_lon, battery_pct, capsules_remaining, assigned_mission_id, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'HANGAR_IDLE', ?)
      `).run(
        cleanId,
        displayName,
        color,
        drone_role,
        cleanRegion,
        offsetLat,
        offsetLon,
        Number(battery_pct) || 100,
        Number(capsules_remaining) || 200,
        createdAt
      );

      const newRow = db.prepare('SELECT * FROM drones WHERE vessel_id = ?').get(cleanId) as Record<string, unknown>;
      fleetState[cleanId] = createDroneSimFromDbRow(newRow, existingCount);

      pushSwarmMessage(
        'SWARM-AI',
        'FİLO-YÖNETİM',
        cleanId,
        `${cleanId} (${displayName}) ${cleanRegion} filosuna kaydedildi ve bölge hangarında (${dock[0].toFixed(4)}°N, ${dock[1].toFixed(4)}°E) boşta beklemede (0.0 kn) konumlandırıldı.`,
        'info'
      );

      const updatedFleet = getFleetArray();
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: updatedFleet,
        swarmMessages,
        selectedVesselId,
      });

      const drones = db.prepare('SELECT * FROM drones ORDER BY created_at ASC, vessel_id ASC').all();
      return res.json({
        success: true,
        drone: fleetState[cleanId],
        drones,
        fleet: updatedFleet,
        regions: getAllRegions(),
      });
    } catch (err) {
      return res.status(500).json({ error: 'Yeni drone filoya eklenemedi.', details: String(err) });
    }
  });

  app.delete('/api/drones/:id', (req: Request, res: Response) => {
    try {
      const vid = req.params.id;
      if (Object.keys(fleetState).length <= 1) {
        return res.status(400).json({ error: 'Filoda en az 1 aktif katamaran kalmalıdır.' });
      }
      delete fleetState[vid];
      db.prepare('DELETE FROM drones WHERE vessel_id = ?').run(vid);
      if (selectedVesselId === vid) {
        selectedVesselId = Object.keys(fleetState)[0];
      }
      const updatedFleet = getFleetArray();
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: updatedFleet,
        swarmMessages,
        selectedVesselId,
      });
      const drones = db.prepare('SELECT * FROM drones ORDER BY created_at ASC, vessel_id ASC').all();
      return res.json({ success: true, drones, fleet: updatedFleet });
    } catch (err) {
      return res.status(500).json({ error: 'Drone silinemedi.', details: String(err) });
    }
  });

  // ==========================================================================
  // 3. SAVED MISSIONS, REGIONAL FLEET LOCK & ACTIVE MISSIONS ENDPOINTS (PRD v2.5 & v2.7)
  // ==========================================================================
  app.get('/api/saved-missions', (_req: Request, res: Response) => {
    try {
      res.json({ savedMissions: getAllSavedMissions(), regions: getAllRegions() });
    } catch (err) {
      res.status(500).json({ error: 'Kayıtlı görevler okunamadı.', details: String(err), savedMissions: [] });
    }
  });

  app.post('/api/saved-missions', (req: Request, res: Response) => {
    try {
      const {
        name,
        region_key,
        region_label,
        mission_type = 'ai_seeding',
        scan_angle = 0,
        swath_width = 28,
        cruise_speed = 2.2,
        polygon_coords,
        dock_coords,
      } = req.body as {
        name?: string;
        region_key?: string;
        region_label?: string;
        mission_type?: string;
        scan_angle?: number;
        swath_width?: number;
        cruise_speed?: number;
        polygon_coords?: [number, number][];
        dock_coords?: [number, number];
      };

      const cleanName = (name || '').trim();
      if (!cleanName) {
        return res.status(400).json({ error: 'Görev adı zorunludur.' });
      }

      const cleanRegionLabel = (region_label || 'Antalya Kaş').trim();
      const defaultDock = resolveRegionDock(cleanRegionLabel);
      const effectiveDock: [number, number] =
        Array.isArray(dock_coords) && dock_coords.length === 2
          ? [Number(dock_coords[0]), Number(dock_coords[1])]
          : defaultDock;

      const defaultPoly = resolveRegionPolygon(cleanRegionLabel);
      const effectivePoly: [number, number][] =
        Array.isArray(polygon_coords) && polygon_coords.length >= 3
          ? polygon_coords
          : defaultPoly;

      // PRD v2.7 Section 3 & 5: Ensure this region exists in `regions` table AND sync its Home Dock + idle fleet!
      const syncedRegion = upsertRegionAndSyncIdleFleet(
        cleanRegionLabel,
        effectiveDock,
        effectivePoly
      );
      const cleanRegionKey = (region_key || '').trim() || syncedRegion?.key || slugifyRegionKey(cleanRegionLabel);

      const id = `SAVED-${Date.now().toString().slice(-6)}`;
      const createdAt = new Date().toISOString();

      db.prepare(`
        INSERT INTO saved_missions (
          id, name, region_key, region_label, mission_type, scan_angle,
          swath_width, cruise_speed, polygon_json, dock_coords_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        cleanName,
        cleanRegionKey,
        cleanRegionLabel,
        mission_type,
        Number(scan_angle) || 0,
        Number(swath_width) || 28,
        Number(cruise_speed) || 2.2,
        JSON.stringify(effectivePoly),
        JSON.stringify(effectiveDock),
        createdAt
      );

      const savedMissions = getAllSavedMissions();
      const savedMission = savedMissions.find((s) => s.id === id) || savedMissions[0];
      const regions = getAllRegions();
      const updatedFleet = getFleetArray();

      broadcast('regions:updated', regions);
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: updatedFleet,
        swarmMessages,
        selectedVesselId,
      });

      return res.json({
        success: true,
        savedMission,
        savedMissions,
        region: syncedRegion,
        regions,
        fleet: updatedFleet,
      });
    } catch (err) {
      return res.status(500).json({ error: 'Görev kaydedilemedi.', details: String(err) });
    }
  });

  app.delete('/api/saved-missions/:id', (req: Request, res: Response) => {
    try {
      db.prepare('DELETE FROM saved_missions WHERE id = ?').run(req.params.id);
      return res.json({ success: true, savedMissions: getAllSavedMissions() });
    } catch (err) {
      return res.status(500).json({ error: 'Kayıtlı görev silinemedi.', details: String(err) });
    }
  });

  app.get('/api/missions', (_req: Request, res: Response) => {
    try {
      const list = getAllMissions();
      res.json({ missions: list, regions: getAllRegions() });
    } catch (err) {
      res.status(500).json({ error: 'Görev listesi okunamadı.', details: String(err), missions: [] });
    }
  });

  const handleStartMissionRequest = (req: Request, res: Response) => {
    try {
      const {
        title,
        region_name,
        mission_type,
        home_dock,
        polygon_coords,
        scan_angle_deg = 0,
        drone_count,
        selected_drone_ids,
        swarm_mode = 'ai_partition',
        swath_width_m = 20,
        target_speed_knots = 2.2,
        turn_radius_m = 4.0,
        activateImmediately = true,
      } = req.body as {
        title: string;
        region_name: string;
        mission_type: string;
        home_dock?: [number, number];
        polygon_coords: [number, number][];
        scan_angle_deg?: number;
        drone_count?: number;
        selected_drone_ids?: string[];
        swarm_mode?: string;
        swath_width_m?: number;
        target_speed_knots?: number;
        turn_radius_m?: number;
        activateImmediately?: boolean;
      };

      const id = `MSN-${Math.floor(18 + Math.random() * 80)}`;
      const swath = Number(swath_width_m) || 20;
      const speed = Number(target_speed_knots) || 2.2;
      const turn = Number(turn_radius_m) || 4.0;
      const angle = Number(scan_angle_deg) || 0;
      const sMode = swarm_mode || 'ai_partition';
      const cleanRegion = (region_name || 'Antalya Konyaaltı').trim();

      // PRD v2.5 Section 3: Strict Regional Fleet Lock!
      // Only drones belonging to cleanRegion are allowed to participate in cleanRegion missions.
      const regionalFleetIds = Object.keys(fleetState).filter(
        (vid) => fleetState[vid]?.current_region.toLowerCase() === cleanRegion.toLowerCase()
      );

      const requestedIds = Array.isArray(selected_drone_ids) ? selected_drone_ids : [];
      const crossRegionAttemptIds = requestedIds.filter(
        (vid) => fleetState[vid] && fleetState[vid].current_region.toLowerCase() !== cleanRegion.toLowerCase()
      );

      if (crossRegionAttemptIds.length > 0) {
        return res.status(400).json({
          error: `Bölgesel Filo Kilidi: ${crossRegionAttemptIds.join(', ')} araçları kendi bölge filolarına aittir ve ${cleanRegion} görevinde seçilemez.`,
        });
      }

      const chosenIds =
        requestedIds.length > 0
          ? requestedIds.filter((vid) => regionalFleetIds.includes(vid))
          : regionalFleetIds.slice(0, Math.max(1, Number(drone_count) || 1));

      if (chosenIds.length === 0) {
        return res.status(400).json({
          error: `${cleanRegion} filosunda göreve seçilmiş araç bulunmuyor. Yalnızca ${cleanRegion} filosuna kayıtlı araçlarla görev başlatılabilir.`,
        });
      }

      const effectiveIds = chosenIds;
      const dCount = effectiveIds.length;

      const poly: [number, number][] =
        Array.isArray(polygon_coords) && polygon_coords.length >= 3
          ? polygon_coords
          : resolveRegionPolygon(cleanRegion);

      const dock: [number, number] =
        Array.isArray(home_dock) && home_dock.length === 2
          ? [Number(home_dock[0]), Number(home_dock[1])]
          : resolveRegionDock(cleanRegion);

      // Persist updated region & Home Dock in SQLite `regions` table
      upsertRegionAndSyncIdleFleet(cleanRegion, dock, poly);

      const sectorInputs: ServerSectorDroneInput[] = effectiveIds.map((vid) => ({
        vessel_id: vid,
        vessel_name: fleetState[vid]?.vessel_name || vid,
        vessel_color: fleetState[vid]?.vessel_color || DRONE_COLOR_PALETTE[0],
        drone_role: fleetState[vid]?.drone_role || 'balanced',
      }));

      const waypoints = generateClippedLawnmowerWaypoints(poly, swath, angle);
      const sectors = partitionSwarmSectorsServer(poly, swath, angle, sectorInputs, sMode);

      const lats = poly.map((p) => p[0]);
      const lons = poly.map((p) => p[1]);
      const heightM = (Math.max(...lats) - Math.min(...lats)) * 111111;
      const widthM = (Math.max(...lons) - Math.min(...lons)) * 89000;
      const totalAreaM2 = Math.round(Math.max(12000, heightM * widthM));
      const estCarbon = Number(((totalAreaM2 / 10000) * 7.2).toFixed(1));
      const status = activateImmediately ? 'active' : 'planned';

      if (activateImmediately) {
        // 1) Only close previously active missions in THIS same region.
        db.prepare("UPDATE missions SET status = 'completed' WHERE status = 'active' AND LOWER(region_name) = LOWER(?)").run(cleanRegion);

        // 2) Unselected drones in THIS region stay at the selected Home Dock in HANGAR_IDLE (0.0 kn).
        // Drones in OTHER regions are never touched!
        const parkUnselectedSameRegionDb = db.prepare(`
          UPDATE drones
          SET assigned_mission_id = '', status = 'HANGAR_IDLE', home_lat = ?, home_lon = ?
          WHERE vessel_id = ?
        `);
        Object.values(fleetState).forEach((d, idx) => {
          if (d.current_region.toLowerCase() === cleanRegion.toLowerCase() && !effectiveIds.includes(d.vessel_id)) {
            const idleLat = Number((dock[0] + (idx % 4) * 0.0001).toFixed(6));
            const idleLon = Number((dock[1] + (idx % 3) * 0.0001).toFixed(6));
            d.assigned_mission_id = '';
            d.drone_status = 'HANGAR_IDLE';
            d.operational_phase = 'docked';
            d.control_mode = 'loiter';
            d.speed_knots = 0;
            d.port_rpm = 0;
            d.starboard_rpm = 0;
            d.home_lat = idleLat;
            d.home_lon = idleLon;
            d.lat = idleLat;
            d.lon = idleLon;
            d.assigned_waypoints = [];
            parkUnselectedSameRegionDb.run(idleLat, idleLon, d.vessel_id);
          }
        });

        const updateDroneDb = db.prepare(`
          UPDATE drones
          SET current_region = ?, home_lat = ?, home_lon = ?, assigned_mission_id = ?, status = 'ACTIVE_MISSION'
          WHERE vessel_id = ?
        `);

        // 3) Assign ONLY selected regional drones to depart from the selected Home Dock to the mission polygon
        effectiveIds.forEach((vid, idx) => {
          const drone = fleetState[vid];
          if (!drone) return;
          const sec = sectors[idx] || sectors[0];
          const homeLat = Number((dock[0] + idx * 0.00012).toFixed(6));
          const homeLon = Number((dock[1] + idx * 0.00014).toFixed(6));

          drone.mission_id = id;
          drone.assigned_mission_id = id;
          drone.current_region = cleanRegion;
          drone.drone_status = 'ACTIVE_MISSION';
          drone.home_lat = homeLat;
          drone.home_lon = homeLon;
          drone.lat = homeLat;
          drone.lon = homeLon;
          drone.assigned_waypoints = sec.waypoints;
          drone.waypoint_idx = 0;
          drone.saved_waypoint_idx = 0;
          drone.drone_role = (sec.role as DroneSimState['drone_role']) || drone.drone_role;
          drone.control_mode = 'auto';
          drone.operational_phase = 'transit';
          drone.battery_swap_required = false;

          updateDroneDb.run(cleanRegion, homeLat, homeLon, id, vid);
        });

        const msg = pushSwarmMessage(
          'SWARM-AI',
          'GEMSTONE-O1-MASTER',
          `${effectiveIds.join(', ')}`,
          `${id} (${cleanRegion}) görevi başlatıldı. Seçilen Kıyı İskelesi (${dock[0].toFixed(4)}°N, ${dock[1].toFixed(4)}°E) noktasından ${dCount} drone (${effectiveIds.join(', ')}) yeni görev alanına intikale geçti.`,
          'info'
        );
        broadcast('swarm:message', msg);
      }

      const active = getActiveTelemetry();
      db.prepare(`
        INSERT INTO missions (
          id, title, region_name, mission_type, home_dock_geojson, polygon_geojson, waypoints_geojson,
          scan_angle_deg, drone_count, assigned_drones_geojson, swarm_mode, swarm_sectors_geojson,
          swath_width_m, target_speed_knots, turn_radius_m, status,
          total_area_m2, estimated_carbon_tco2, capsules_deployed,
          avg_ph, avg_o2, avg_temp, avg_turbidity, avg_seagrass_pct,
          start_time, end_time
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        title || `Görev ${id} — Otonom Sürü Tarama`,
        cleanRegion,
        mission_type || 'ai_seeding',
        JSON.stringify(dock),
        JSON.stringify(poly),
        JSON.stringify(waypoints),
        angle,
        dCount,
        JSON.stringify(effectiveIds),
        sMode,
        JSON.stringify(sectors),
        swath,
        speed,
        turn,
        status,
        totalAreaM2,
        estCarbon,
        0,
        active.ph,
        active.dissolved_o2_mgl,
        active.temp_c,
        active.turbidity_ntu,
        active.seagrass_density_index,
        new Date().toISOString(),
        new Date(Date.now() + 4 * 3600000).toISOString()
      );

      const updated = getAllMissions();
      const createdMission = updated.find((m) => m.id === id) || updated[0];
      const regions = getAllRegions();
      broadcast('missions:updated', updated);
      broadcast('regions:updated', regions);
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: getFleetArray(),
        swarmMessages,
        selectedVesselId,
      });
      res.json({
        success: true,
        missionId: id,
        mission: createdMission,
        missions: updated,
        regions,
        fleet: getFleetArray(),
      });
    } catch (err) {
      res.status(500).json({ error: 'Görev başlatılırken sunucu hatası oluştu.', details: String(err) });
    }
  };

  app.post('/api/missions', handleStartMissionRequest);
  app.post('/api/missions/start', handleStartMissionRequest);

  app.get('/api/telemetry/history', (req: Request, res: Response) => {
    const missionId = req.query.missionId as string | undefined;
    const limit = Math.min(400, Number(req.query.limit) || 120);
    const rows = missionId
      ? db.prepare('SELECT * FROM telemetry_logs WHERE mission_id = ? ORDER BY id DESC LIMIT ?').all(missionId, limit)
      : db.prepare('SELECT * FROM telemetry_logs ORDER BY id DESC LIMIT ?').all(limit);
    const logs = (rows as unknown[]).reverse();
    res.json({ logs });
  });

  app.post('/api/telemetry/ingest', (req: Request, res: Response) => {
    const body = req.body as Partial<DroneSimState>;
    const vid = body.vessel_id && fleetState[body.vessel_id] ? body.vessel_id : selectedVesselId;
    const d = fleetState[vid];

    if (typeof body.lat === 'number') d.lat = body.lat;
    if (typeof body.lon === 'number') d.lon = body.lon;
    if (typeof body.heading === 'number') d.heading = body.heading;
    if (typeof body.depth_m === 'number') d.depth_m = body.depth_m;
    if (typeof body.ph === 'number') d.ph = body.ph;
    if (typeof body.dissolved_o2_mgl === 'number') d.dissolved_o2_mgl = body.dissolved_o2_mgl;
    if (typeof body.temp_c === 'number') d.temp_c = body.temp_c;
    if (typeof body.turbidity_ntu === 'number') d.turbidity_ntu = body.turbidity_ntu;
    if (typeof body.seagrass_density_index === 'number') d.seagrass_density_index = body.seagrass_density_index;
    if (typeof body.battery_pct === 'number') d.battery_pct = body.battery_pct;

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO telemetry_logs (
        timestamp, mission_id, vessel_id, lat, lon, heading, depth_m, ph,
        dissolved_o2_mgl, temp_c, turbidity_ntu, seagrass_density_index,
        battery_pct, solar_watt, npu_usage_pct, rssi_dbm, speed_knots,
        port_rpm, starboard_rpm, control_mode
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      now,
      d.mission_id,
      d.vessel_id,
      d.lat,
      d.lon,
      d.heading,
      d.depth_m,
      d.ph,
      d.dissolved_o2_mgl,
      d.temp_c,
      d.turbidity_ntu,
      d.seagrass_density_index,
      d.battery_pct,
      d.solar_watt,
      d.npu_usage_pct,
      d.rssi_dbm,
      d.speed_knots,
      d.port_rpm,
      d.starboard_rpm,
      d.control_mode
    );

    const payload = { ...d, timestamp: now };
    broadcast('telemetry:tick', { telemetry: payload, fleet: getFleetArray(), swarmMessages });
    res.json({ status: 'ingested', telemetry: payload });
  });

  // ==========================================================================
  // 4. MANUAL TELE-OPERATION, MICRO-SEEDING & SNAPSHOT STORAGE ENDPOINTS
  // ==========================================================================
  app.post('/api/control/seeding', (req: Request, res: Response) => {
    const {
      vessel_id,
      count = 1,
      trigger_type = 'manual_operator',
      snapshotDataUrl,
    } = req.body as {
      vessel_id?: string;
      count?: number;
      trigger_type?: 'auto_ai' | 'manual_operator';
      snapshotDataUrl?: string;
    };

    const vid = vessel_id && fleetState[vessel_id] ? vessel_id : selectedVesselId;
    const drone = fleetState[vid];

    const capsuleCount = Math.min(Number(count) || 1, drone.capsules_remaining);
    if (capsuleCount <= 0) {
      return res.status(400).json({ error: `${vid} haznesinde biyobozunur tohum kapsülü kalmadı!` });
    }

    drone.capsules_remaining -= capsuleCount;
    const eventId = `SEED-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    let savedSnapshotUrl: string | null = null;

    if (snapshotDataUrl && snapshotDataUrl.startsWith('data:image/png;base64,')) {
      const base64Data = snapshotDataUrl.replace(/^data:image\/png;base64,/, '');
      const fileName = `GemstoneO1_Seeding_${eventId}.png`;
      const filePath = path.join(SNAPSHOTS_DIR, fileName);
      fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
      savedSnapshotUrl = `/storage/snapshots/${fileName}`;
    }

    const suitability = Number((85 + Math.random() * 13).toFixed(1));
    db.prepare(`
      INSERT INTO seeding_events (id, mission_id, vessel_id, timestamp, lat, lon, trigger_type, capsule_count, depth_m, soil_suitability_score, snapshot_path)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      eventId,
      drone.mission_id,
      drone.vessel_id,
      now,
      drone.lat,
      drone.lon,
      trigger_type,
      capsuleCount,
      drone.depth_m,
      suitability,
      savedSnapshotUrl
    );

    db.prepare('UPDATE missions SET capsules_deployed = capsules_deployed + ? WHERE id = ?').run(
      capsuleCount,
      drone.mission_id
    );

    const newEvent = {
      id: eventId,
      mission_id: drone.mission_id,
      vessel_id: drone.vessel_id,
      timestamp: now,
      lat: drone.lat,
      lon: drone.lon,
      trigger_type,
      capsule_count: capsuleCount,
      depth_m: drone.depth_m,
      soil_suitability_score: suitability,
      snapshot_path: savedSnapshotUrl,
    };

    pushSwarmMessage(
      'V2V-MESH',
      drone.vessel_id,
      'FİLO-HARİTA',
      `${capsuleCount} adet biyobozunur Posidonia kapsülü (${drone.lat.toFixed(5)}°N, ${drone.lon.toFixed(5)}°E, Derinlik: ${drone.depth_m}m) koordinatına bırakıldı.`,
      'info'
    );

    broadcast('seeding:created', {
      event: newEvent,
      vessel_id: drone.vessel_id,
      capsules_remaining: drone.capsules_remaining,
    });
    return res.json({ success: true, event: newEvent, capsules_remaining: drone.capsules_remaining });
  });

  app.post('/api/control/snapshot', (req: Request, res: Response) => {
    const { imageDataUrl, title, vessel_id } = req.body as {
      imageDataUrl?: string;
      title?: string;
      vessel_id?: string;
    };
    if (!imageDataUrl || !imageDataUrl.startsWith('data:image/png;base64,')) {
      return res.status(400).json({ error: 'Geçersiz görüntü verisi.' });
    }

    const vid = vessel_id && fleetState[vessel_id] ? vessel_id : selectedVesselId;
    const drone = fleetState[vid];
    const docId = `DOC-SNAP-${Date.now().toString().slice(-6)}`;
    const fileName = `BlueCarbonX_${vid}_Kamera_${docId}.png`;
    const filePath = path.join(SNAPSHOTS_DIR, fileName);
    const buf = Buffer.from(imageDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
    fs.writeFileSync(filePath, buf);

    const docTitle =
      title ||
      `${vid} Çift Kamera & AI Gözlem Kaydı (${drone.lat.toFixed(4)}°N, ${drone.lon.toFixed(4)}°E)`;
    const summaryText = `Araç: ${vid} · Derinlik: ${drone.depth_m.toFixed(1)}m · Posidonia Yoğunluk: %${drone.seagrass_density_index.toFixed(1)} · pH: ${drone.ph.toFixed(2)}`;

    db.prepare(`
      INSERT INTO documents (id, title, file_name, file_path, download_url, format, mission_id, summary_text, file_size_bytes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      docId,
      docTitle,
      fileName,
      filePath,
      `/api/documents/${docId}/download`,
      'png',
      drone.mission_id,
      summaryText,
      buf.length,
      `Operatör (${vid})`,
      new Date().toISOString()
    );

    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
    broadcast('documents:updated', doc);
    return res.json({ success: true, document: doc });
  });

  // ==========================================================================
  // 5. OPENROUTER FREE AI ENDPOINTS
  // ==========================================================================
  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    const {
      mode = 'ecological_summary',
      missionId = 'MSN-12',
      compareMissionId = 'MSN-11',
      droneCount = 3,
      scanAngle = 0,
    } = req.body as {
      mode?: 'ecological_summary' | 'esg_report' | 'seeding_strategy';
      missionId?: string;
      compareMissionId?: string;
      droneCount?: number;
      scanAngle?: number;
    };

    const missions = getAllMissions();
    const mA = missions.find((m) => m.id === compareMissionId) || missions[0];
    const mB = missions.find((m) => m.id === missionId) || missions[1] || missions[0];
    const active = getActiveTelemetry();

    const systemPrompt =
      'Sen BlueCarbonX otonom deniz çayırı (Posidonia oceanica) izleme, çoklu katamaran sürü (swarm) koordinasyonu ve mikro-tohumlama platformunun kıdemli deniz biyoloğu ve yapay zeka sistem mimarısın. Yanıtlarını Türkçe, bilimsel açıdan tutarlı ve doğrudan uygulanabilir şekilde oluştur.';

    let userPrompt = '';
    if (mode === 'ecological_summary') {
      userPrompt = `Canlı sürü telemetri verileri (${active.vessel_id}): pH=${active.ph.toFixed(2)}, Çözünmüş O2=${active.dissolved_o2_mgl.toFixed(2)} mg/L, Su Sıcaklığı=${active.temp_c.toFixed(1)} °C, Bulanıklık=${active.turbidity_ntu.toFixed(2)} NTU, Derinlik=${active.depth_m.toFixed(1)} m, Deniz Çayırı Yoğunluğu=%${active.seagrass_density_index.toFixed(1)}. Bu verilere dayanarak kıyı ekosistemi sağlığını, balık yaşamına uygunluğunu ve mavi karbon tutulum durumunu 3 kısa paragrafta özetle.`;
    } else if (mode === 'esg_report') {
      userPrompt = `İki görev karşılaştırması:
1) ${mA.title}: Çayır Yoğunluğu=%${mA.avg_seagrass_pct}, Bulanıklık=${mA.avg_turbidity} NTU, O2=${mA.avg_o2} mg/L, Karbon=${mA.estimated_carbon_tco2} tCO2e.
2) ${mB.title}: Çayır Yoğunluğu=%${mB.avg_seagrass_pct}, Bulanıklık=${mB.avg_turbidity} NTU, O2=${mB.avg_o2} mg/L, Karbon=${mB.estimated_carbon_tco2} tCO2e, Atılan Biyobozunur Kapsül=${mB.capsules_deployed}.
Belediye ve kurumsal sürdürülebilirlik (ESG) raporu için: Yönetici Özeti, Ekolojik İyileşme Metrikleri ve Karbon Kredisi/Tutulum Değerlendirmesi başlıklarıyla resmi bir rapor metni yaz.`;
    } else {
      userPrompt = `Bölge: ${mB.region_name}. Seçilen Sürü Kapasitesi: ${droneCount} adet BlueCarbonX otonom katamaran, Tarama Açısı: ${scanAngle}°, pH=${active.ph.toFixed(2)}, Bulanıklık=${active.turbidity_ntu.toFixed(2)} NTU, Derinlik=${active.depth_m.toFixed(1)}m. ${droneCount} dronun alanı nasıl bölüşmesi gerektiğini, V2V görev devrini, %15 akıllı batarya RTL rezerv yönetimini ve mikro-tohumlama stratejisini maddeler halinde öner.`;
    }

    const fallbackGenerator = () => {
      if (mode === 'ecological_summary') {
        return `Canlı Gemstone O1 sürü sensör telemetrisi, ${mB.region_name} sahasında su kalitesinin Posidonia oceanica fotosentezi için optimum aralıkta olduğunu göstermektedir. Ölçülen ${active.ph.toFixed(2)} pH ve ${active.dissolved_o2_mgl.toFixed(2)} mg/L çözünmüş oksijen seviyesi, deniz çayırı çayırlarının aktif oksijen ürettiğini ve kıyı biyoçeşitliliği için yüksek kaliteli bir habitat sunduğunu doğrular.\n\nSu bulanıklığının ${active.turbidity_ntu.toFixed(2)} NTU seviyesinde seyretmesi, güneş ışığının ${active.depth_m.toFixed(1)} metre derinliğe kadar engelsiz ulaşmasını sağlamaktadır. Bu berraklık düzeyi, yeni bırakılan biyobozunur tohum kapsüllerinin köklenme başarısını doğrudan artırmaktadır.\n\nMevcut %${active.seagrass_density_index.toFixed(1)} çayır kaplama oranı ile bölgede toplam ${mB.estimated_carbon_tco2} tCO2e mavi karbon tutulum kapasitesine ulaşılmıştır.`;
      }
      if (mode === 'esg_report') {
        const deltaSeagrass = (mB.avg_seagrass_pct - mA.avg_seagrass_pct).toFixed(1);
        const deltaCarbon = (mB.estimated_carbon_tco2 - mA.estimated_carbon_tco2).toFixed(1);
        return `1. YÖNETİCİ ÖZETİ\n${mB.region_name} sahasında gerçekleştirilen BlueCarbonX çoklu otonom sürü (Swarm) mikro-tohumlama ve izleme operasyonları sonucunda, ${mA.title} baz ölçümlerine kıyasla deniz çayırı (Posidonia oceanica) kaplama alanında +${deltaSeagrass} puanlık net artış kaydedilmiştir.\n\n2. SU KALİTESİ VE EKOLOJİK İYİLEŞME\nBiyobozunur kapsüllerle yapılan hedefli restorasyon sonrasında su bulanıklığı ${mA.avg_turbidity} NTU'dan ${mB.avg_turbidity} NTU seviyesine gerilemiş, çözünmüş oksijen ise ${mA.avg_o2} mg/L'den ${mB.avg_o2} mg/L'ye yükselmiştir.\n\n3. MAVİ KARBON TUTULUMU VE ESG UYUMLULUĞU\nOperasyon kapsamında bırakılan ${mB.capsules_deployed} adet biyobozunur tohum kapsülü ile bölgenin yıllık karbon tutulum kapasitesi +${deltaCarbon} tCO2e artarak ${mB.estimated_carbon_tco2} tCO2e seviyesine ulaşmıştır.`;
      }
      return `• Sürü (Swarm) Otonom Alan Bölüşümü (${droneCount} Drone): Seçilen poligon batarya doluluk oranlarına göre ${droneCount} komşu alt sektöre ayrılmıştır. Toplam görev süresi tek araca göre %${Math.round((1 - 1 / Math.max(1, droneCount)) * 100)} oranında kısaltılmıştır.\n• Tarama Deseni (${scanAngle}°): Kıyı batimetrisine paralel Ray-Casting içbükey kırpma ile sığ kayalık sınırlarına girmeden %100 deniz içi kapsama sağlanır.\n• %15 Akıllı Batarya RTL & V2V Görev Devri: Kıyı İskelesine (Home Dock) olan anlık mesafe üzerinden dönüş tüketimi hesaplanmakta; herhangi bir araç RTL eşiğine indiğinde kalan şeritler V2V Mesh üzerinden komşu katamarana otonom devredilmektedir.`;
    };

    const result = await callOpenRouterFreeLLM(systemPrompt, userPrompt, fallbackGenerator);
    res.json({
      text: result.text,
      analysis: result.text,
      strategy: result.text,
      modelUsed: result.modelUsed,
      model_used: result.modelUsed,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/ai/ecological-analysis', async (req: Request, res: Response) => {
    const active = (req.body?.telemetry as DroneSimState | undefined) || getActiveTelemetry();
    const systemPrompt =
      'Sen BlueCarbonX otonom deniz çayırı (Posidonia oceanica) izleme ve mavi karbon restorasyon platformunun kıdemli deniz biyoloğusun. Yanıtlarını Türkçe ve bilimsel olarak oluştur.';
    const userPrompt = `Canlı sürü telemetrisi (${active.vessel_id}): pH=${active.ph.toFixed(2)}, Çözünmüş O2=${active.dissolved_o2_mgl.toFixed(2)} mg/L, Sıcaklık=${active.temp_c.toFixed(1)} °C, Bulanıklık=${active.turbidity_ntu.toFixed(2)} NTU, Derinlik=${active.depth_m.toFixed(1)}m, Posidonia Yoğunluğu=%${active.seagrass_density_index.toFixed(1)}. Kıyı ekosistemi durumunu ve mavi karbon tutulumunu 2 paragrafta analiz et.`;
    const fallback = () =>
      `${active.vessel_id} sensör paketi verilerine göre su pH değeri (${active.ph.toFixed(2)}) ve çözünmüş oksijen doygunluğu (${active.dissolved_o2_mgl.toFixed(2)} mg/L) Posidonia oceanica fotosentez aktivitesinin yüksek olduğunu doğrulamaktadır. ${active.depth_m.toFixed(1)} metre derinlikte ölçülen ${active.turbidity_ntu.toFixed(2)} NTU bulanıklık, fotik zonda optimum ışık geçirgenliği sağlamakta ve %${active.seagrass_density_index.toFixed(1)} çayır örtüsüyle yüksek mavi karbon tutulumunu desteklemektedir.`;
    const result = await callOpenRouterFreeLLM(systemPrompt, userPrompt, fallback);
    res.json({ analysis: result.text, model_used: result.modelUsed });
  });

  app.post('/api/ai/mission-strategy', async (req: Request, res: Response) => {
    const {
      region_name = 'Antalya Kaş',
      area_m2 = 48000,
      swath_width_m = 20,
      scan_angle_deg = 0,
      drone_count = 3,
    } = req.body as Record<string, unknown>;
    const systemPrompt =
      'Sen BlueCarbonX otonom katamaran sürüsü (Swarm) görev planlama ve denizcilik navigasyon yapay zekasısın.';
    const userPrompt = `Bölge: ${region_name}, Alan: ${area_m2} m2, Koridor: ${swath_width_m}m, Tarama Açısı: ${scan_angle_deg}°, Katamaran Sayısı: ${drone_count}. Sürü alan paylaşımını, kıyı iskelesinden intikali ve %15 akıllı batarya RTL stratejisini özetle.`;
    const fallback = () =>
      `${region_name} sahasındaki ${Number(area_m2).toLocaleString('tr-TR')} m² deniz alanı ${drone_count} otonom BlueCarbonX katamaranı arasında eşit alt sektörlere bölünmüştür. ${scan_angle_deg}° Ray-Casting içbükey kırpma açısıyla kıyı batimetrisine paralel tarama yapılırken, her aracın kıyı iskelesine olan mesafesi üzerinden %15 güvenli batarya rezerviyle otonom RTL ve V2V görev devri aktif tutulmaktadır.`;
    const result = await callOpenRouterFreeLLM(systemPrompt, userPrompt, fallback);
    res.json({ strategy: result.text, model_used: result.modelUsed });
  });

  // ==========================================================================
  // 6. EXPORT ENGINE & LOCAL APPLICATION DIRECTORY STORAGE (./storage/reports & ./storage/exports)
  // ==========================================================================
  app.get('/api/documents', (_req: Request, res: Response) => {
    const docs = db.prepare('SELECT * FROM documents ORDER BY created_at DESC').all();
    res.json(docs);
  });

  app.get('/api/reports', (_req: Request, res: Response) => {
    const docs = db.prepare('SELECT * FROM documents ORDER BY created_at DESC').all();
    res.json({ documents: docs });
  });

  app.post('/api/reports/save-png', (req: Request, res: Response) => {
    const { title, mission_id = 'MSN-12', dataUrl } = req.body as {
      title?: string;
      mission_id?: string;
      dataUrl?: string;
    };
    const docId = `DOC-PNG-${Date.now().toString().slice(-6)}`;
    const fileName = `BlueCarbonX_Ticker_${docId}.png`;
    const filePath = path.join(REPORTS_DIR, fileName);
    if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
      fs.writeFileSync(filePath, Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
    } else {
      fs.writeFileSync(filePath, MINIMAL_NAVY_PNG);
    }
    const stats = fs.statSync(filePath);
    db.prepare(`
      INSERT INTO documents (id, title, file_name, file_path, download_url, format, mission_id, summary_text, file_size_bytes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      docId,
      title || 'Canlı Sensör Zaman Serisi Grafiği (PNG)',
      fileName,
      filePath,
      `/api/documents/${docId}/download`,
      'png',
      mission_id,
      '1 Hz Canlı Sensör Grafiği ve Sürü Telemetri Kaydı',
      stats.size,
      'Telemetri Analiz Motoru',
      new Date().toISOString()
    );
    const savedDoc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
    res.json({ success: true, document: savedDoc });
  });

  app.post('/api/reports/generate', (req: Request, res: Response) => {
    const { mission_id = 'MSN-12', format = 'xlsx', title } = req.body as {
      mission_id?: string;
      format?: 'xlsx' | 'csv';
      title?: string;
    };
    const logs = db
      .prepare('SELECT * FROM telemetry_logs ORDER BY id DESC LIMIT 120')
      .all() as Array<Record<string, unknown>>;
    const docId = `DOC-TBL-${Date.now().toString().slice(-6)}`;
    const fileName = `BlueCarbonX_Telemetry_${docId}.${format}`;
    const filePath = path.join(REPORTS_DIR, fileName);

    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logs), 'Canli_Telemetri');
      fs.writeFileSync(filePath, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    } else {
      const header =
        'Zaman Damgasi,Gorev ID,Arac ID,Enlem,Boylam,Derinlik (m),pH,Cozunmus O2 (mg/L),Sicaklik (C),Bulaniklik (NTU),Cayir Yogunlugu (%),Batarya (%),Solar (W),NPU (%),RSSI (dBm),Hiz (knot),Mod';
      const lines = logs.map((l) =>
        [
          l.timestamp,
          l.mission_id,
          l.vessel_id,
          l.lat,
          l.lon,
          l.depth_m,
          l.ph,
          l.dissolved_o2_mgl,
          l.temp_c,
          l.turbidity_ntu,
          l.seagrass_density_index,
          l.battery_pct,
          l.solar_watt,
          l.npu_usage_pct,
          l.rssi_dbm,
          l.speed_knots,
          l.control_mode,
        ].join(',')
      );
      fs.writeFileSync(filePath, '\uFEFF' + [header, ...lines].join('\n'), 'utf8');
    }

    const stats = fs.statSync(filePath);
    db.prepare(`
      INSERT INTO documents (id, title, file_name, file_path, download_url, format, mission_id, summary_text, file_size_bytes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      docId,
      title || `Canlı Veri Kayıt Tablosu (${format.toUpperCase()})`,
      fileName,
      filePath,
      `/api/documents/${docId}/download`,
      format,
      mission_id,
      'Kurumsal Canlı Sensör Telemetri Kayıt Tablosu Dışa Aktarımı',
      stats.size,
      'Telemetri Analiz Motoru',
      new Date().toISOString()
    );
    const savedDoc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
    res.json({ success: true, document: savedDoc });
  });

  app.get('/api/documents/:id/download', (req: Request, res: Response) => {
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!doc || !fs.existsSync(String(doc.file_path))) {
      return res.status(404).json({ error: 'Belge kurumsal arşivde bulunamadı.' });
    }
    return res.download(String(doc.file_path), String(doc.file_name));
  });

  app.delete('/api/documents/:id', (req: Request, res: Response) => {
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (doc && fs.existsSync(String(doc.file_path))) {
      try {
        fs.unlinkSync(String(doc.file_path));
      } catch {
        // ignore
      }
    }
    db.prepare('DELETE FROM documents WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  app.post('/api/documents/generate', (req: Request, res: Response) => {
    const {
      format,
      missionAId = 'MSN-11',
      missionBId = 'MSN-12',
      aiSummaryText,
      imageDataUrl,
      customTitle,
      createdBy = 'Yönetici / Analitik Motoru',
    } = req.body as {
      format: 'xlsx' | 'csv' | 'pdf' | 'geojson' | 'kml' | 'png';
      missionAId?: string;
      missionBId?: string;
      aiSummaryText?: string;
      imageDataUrl?: string;
      customTitle?: string;
      createdBy?: string;
    };

    const missions = getAllMissions();
    const mA = missions.find((m) => m.id === missionAId) || missions[0];
    const mB = missions.find((m) => m.id === missionBId) || missions[1] || missions[0];
    const logs = db
      .prepare('SELECT * FROM telemetry_logs ORDER BY id DESC LIMIT 160')
      .all() as Array<Record<string, unknown>>;
    const seeds = db
      .prepare('SELECT * FROM seeding_events ORDER BY timestamp DESC')
      .all() as Array<Record<string, unknown>>;

    const docId = `DOC-${Date.now().toString().slice(-6)}`;
    const dateStamp = new Date().toISOString().slice(0, 10);
    const targetDir = format === 'png' || format === 'csv' ? EXPORTS_DIR : REPORTS_DIR;
    const fileName = `BlueCarbonX_${mB.id}_${docId}_${dateStamp}.${format}`;
    const filePath = path.join(targetDir, fileName);
    let title =
      customTitle || `${mB.region_name} — Karşılaştırmalı Mavi Karbon & Sürü Raporu (${format.toUpperCase()})`;
    const summary =
      aiSummaryText ||
      `${mA.title} ile ${mB.title} karşılaştırması: Çayır yoğunluğu %${mA.avg_seagrass_pct} -> %${mB.avg_seagrass_pct}, Mavi Karbon ${mA.estimated_carbon_tco2} -> ${mB.estimated_carbon_tco2} tCO2e.`;

    if (format === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const summaryRows = [
        ['BlueCarbonX — Yönetici Özeti ve Görev Karşılaştırma Tablosu'],
        ['Oluşturulma Tarihi', new Date().toISOString()],
        ['Yapay Zeka Ekolojik Değerlendirmesi', summary],
        [],
        ['Metrik', mA.title, mB.title, 'Değişim (Delta)'],
        ['Bölge', mA.region_name, mB.region_name, '-'],
        ['Taranan Alan (m2)', mA.total_area_m2, mB.total_area_m2, mB.total_area_m2 - mA.total_area_m2],
        [
          'Deniz Çayırı Yoğunluğu (%)',
          mA.avg_seagrass_pct,
          mB.avg_seagrass_pct,
          Number((mB.avg_seagrass_pct - mA.avg_seagrass_pct).toFixed(2)),
        ],
        [
          'Ortalama Bulanıklık (NTU)',
          mA.avg_turbidity,
          mB.avg_turbidity,
          Number((mB.avg_turbidity - mA.avg_turbidity).toFixed(2)),
        ],
        ['Ortalama pH', mA.avg_ph, mB.avg_ph, Number((mB.avg_ph - mA.avg_ph).toFixed(2))],
        ['Çözünmüş Oksijen (mg/L)', mA.avg_o2, mB.avg_o2, Number((mB.avg_o2 - mA.avg_o2).toFixed(2))],
        [
          'Tahmini Mavi Karbon Tutulumu (tCO2e)',
          mA.estimated_carbon_tco2,
          mB.estimated_carbon_tco2,
          Number((mB.estimated_carbon_tco2 - mA.estimated_carbon_tco2).toFixed(2)),
        ],
        ['Atılan Biyobozunur Kapsül', mA.capsules_deployed, mB.capsules_deployed, mB.capsules_deployed - mA.capsules_deployed],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), '1_Yonetici_Ozeti');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logs), '2_Canli_Suru_Sensor_Kayitlari');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(seeds), '3_Tohumlama_Koordinatlari');
      fs.writeFileSync(filePath, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
    } else if (format === 'csv') {
      const header =
        'Zaman Damgasi,Gorev ID,Arac ID,Enlem,Boylam,Derinlik (m),pH,Cozunmus O2 (mg/L),Sicaklik (C),Bulaniklik (NTU),Cayir Yogunlugu (%),Batarya (%),Solar (W),NPU (%),RSSI (dBm),Hiz (knot),Mod';
      const lines = logs.map((l) =>
        [
          l.timestamp,
          l.mission_id,
          l.vessel_id,
          l.lat,
          l.lon,
          l.depth_m,
          l.ph,
          l.dissolved_o2_mgl,
          l.temp_c,
          l.turbidity_ntu,
          l.seagrass_density_index,
          l.battery_pct,
          l.solar_watt,
          l.npu_usage_pct,
          l.rssi_dbm,
          l.speed_knots,
          l.control_mode,
        ].join(',')
      );
      fs.writeFileSync(filePath, '\uFEFF' + [header, ...lines].join('\n'), 'utf8');
    } else if (format === 'pdf') {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      pdf.setFillColor(10, 37, 64);
      pdf.rect(0, 0, 210, 40, 'F');
      // Draw stylized BlueCarbonX circular sonar/wave emblem in header
      pdf.setDrawColor(0, 180, 216);
      pdf.setLineWidth(1.2);
      pdf.circle(20, 20, 9.5, 'S');
      pdf.setDrawColor(16, 217, 141);
      pdf.circle(20, 20, 6.2, 'S');
      pdf.setFillColor(16, 217, 141);
      pdf.circle(26.5, 14.5, 1.3, 'F');

      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(17);
      pdf.text('BlueCarbonX — Kurumsal ESG & Otonom Suru Raporu', 34, 18);
      pdf.setFontSize(10);
      pdf.text(`Rapor No: ${docId} | Tarih: ${dateStamp} | Bolge: ${mB.region_name}`, 34, 28);

      pdf.setTextColor(15, 23, 42);
      pdf.setFontSize(13);
      pdf.text('1. Karsilastirmali Gorev Metrikleri (Tarih A vs. Tarih B)', 14, 52);

      pdf.setFontSize(10);
      const metricsText = [
        `• Baz Gorev (Tarih A): ${mA.title}`,
        `• Guncel Gorev (Tarih B): ${mB.title}`,
        `• Deniz Cayiri Kaplama Degisimi: %${mA.avg_seagrass_pct} -> %${mB.avg_seagrass_pct} (Delta: +${(mB.avg_seagrass_pct - mA.avg_seagrass_pct).toFixed(1)}%)`,
        `• Su Bulanikligi Degisimi (NTU): ${mA.avg_turbidity} NTU -> ${mB.avg_turbidity} NTU`,
        `• Cozunmus Oksijen (O2): ${mA.avg_o2} mg/L -> ${mB.avg_o2} mg/L`,
        `• pH Seviyesi: ${mA.avg_ph} -> ${mB.avg_ph}`,
        `• Mavi Karbon Tutulum Kapasitesi: ${mA.estimated_carbon_tco2} tCO2e -> ${mB.estimated_carbon_tco2} tCO2e`,
        `• Atilan Biyobozunur Tohum Kapsulu: ${mB.capsules_deployed} Adet`,
      ];
      metricsText.forEach((line, idx) => {
        pdf.text(line, 16, 62 + idx * 8);
      });

      pdf.setFontSize(13);
      pdf.text('2. Yapay Zeka Ekolojik ve ESG Degerlendirmesi', 14, 134);
      pdf.setFontSize(9.5);
      const cleanSummary = summary.replace(/[^\x20-\x7EğüşıöçĞÜŞİÖÇ\n]/g, '');
      pdf.text(pdf.splitTextToSize(cleanSummary, 180), 14, 144);

      fs.writeFileSync(filePath, Buffer.from(pdf.output('arraybuffer')));
    } else if (format === 'geojson') {
      const geojson = {
        type: 'FeatureCollection',
        metadata: {
          generatedBy: 'BlueCarbonX GIS & Swarm Engine',
          timestamp: new Date().toISOString(),
          missionA: mA.id,
          missionB: mB.id,
        },
        features: [
          {
            type: 'Feature',
            properties: {
              id: mB.id,
              title: mB.title,
              seagrass_pct: mB.avg_seagrass_pct,
              carbon_tco2: mB.estimated_carbon_tco2,
            },
            geometry: {
              type: 'Polygon',
              coordinates: [mB.polygon_coords.map((c: [number, number]) => [c[1], c[0]])],
            },
          },
          ...seeds.map((s) => ({
            type: 'Feature',
            properties: {
              id: s.id,
              mission_id: s.mission_id,
              vessel_id: s.vessel_id,
              trigger_type: s.trigger_type,
              capsule_count: s.capsule_count,
              depth_m: s.depth_m,
              suitability: s.soil_suitability_score,
            },
            geometry: {
              type: 'Point',
              coordinates: [s.lon, s.lat],
            },
          })),
        ],
      };
      fs.writeFileSync(filePath, JSON.stringify(geojson, null, 2), 'utf8');
    } else if (format === 'kml') {
      const placemarks = seeds
        .map(
          (s) => `
    <Placemark>
      <name>${s.id} (${s.capsule_count} Kapsül - ${s.vessel_id})</name>
      <description>Derinlik: ${s.depth_m}m, Uygunluk: %${s.soil_suitability_score}</description>
      <Point><coordinates>${s.lon},${s.lat},0</coordinates></Point>
    </Placemark>`
        )
        .join('');
      const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>BlueCarbonX — ${mB.title}</name>
    <description>${summary}</description>${placemarks}
  </Document>
</kml>`;
      fs.writeFileSync(filePath, kml, 'utf8');
    } else if (format === 'png') {
      title = customTitle || `${mB.region_name} — Telemetri & Karşılaştırma Grafiği (PNG)`;
      if (imageDataUrl && imageDataUrl.startsWith('data:image/png;base64,')) {
        fs.writeFileSync(filePath, Buffer.from(imageDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
      } else {
        fs.writeFileSync(filePath, MINIMAL_NAVY_PNG);
      }
    }

    const stats = fs.statSync(filePath);
    db.prepare(`
      INSERT INTO documents (id, title, file_name, file_path, download_url, format, mission_id, summary_text, file_size_bytes, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      docId,
      title,
      fileName,
      filePath,
      `/api/documents/${docId}/download`,
      format,
      mB.id,
      summary,
      stats.size,
      createdBy,
      new Date().toISOString()
    );

    const savedDoc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
    broadcast('documents:updated', savedDoc);
    res.json({ success: true, document: savedDoc });
  });

  // ==========================================================================
  // 7. SWARM & MULTI-DRONE CONTROL COMMAND PROCESSOR
  // ==========================================================================
  function processControlCommand(event: string, p: Record<string, unknown> = {}) {
    const targetVid =
      typeof p.vessel_id === 'string' && fleetState[p.vessel_id] ? p.vessel_id : selectedVesselId;
    const drone = fleetState[targetVid];

    if (event === 'control:select_vessel') {
      if (typeof p.vessel_id === 'string' && fleetState[p.vessel_id]) {
        selectedVesselId = p.vessel_id;
      }
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: getFleetArray(),
        swarmMessages,
      });
    } else if (event === 'control:mode') {
      const newMode = String(p.mode || 'auto') as DroneSimState['control_mode'];
      drone.control_mode = newMode;
      drone.last_manual_heartbeat = Date.now();
      if (newMode === 'emergency_stop') {
        drone.operational_phase = 'emergency_stop';
        drone.manual_throttle = 0;
        drone.manual_steering = 0;
        drone.speed_knots = 0;
        drone.port_rpm = 0;
        drone.starboard_rpm = 0;
        pushSwarmMessage(
          'V2V-MESH',
          drone.vessel_id,
          'OPERATÖR-MERKEZ',
          `ACİL DURDURMA (KILL SWITCH) tetiklendi. Motorlar kesildi ve uyarı şamandırası aktif edildi.`,
          'critical'
        );
      } else if (newMode === 'loiter') {
        drone.operational_phase = 'loiter';
        drone.manual_throttle = 0;
        drone.manual_steering = 0;
        drone.speed_knots = 0.1;
        drone.port_rpm = 220;
        drone.starboard_rpm = -220;
      } else if (newMode === 'rtl') {
        drone.operational_phase = 'manual_rtl';
        drone.saved_waypoint_idx = drone.waypoint_idx;
        pushSwarmMessage(
          'V2V-MESH',
          drone.vessel_id,
          'KIYI-İSKELE',
          `Operatör komutuyla Kıyı Başlangıç Noktasına (${drone.home_lat.toFixed(4)}°N, ${drone.home_lon.toFixed(4)}°E) Eve Dönüş (RTL) başlatıldı. Mesafe: ${Math.round(drone.distance_to_shore_m)}m.`,
          'warning'
        );
      } else if (newMode === 'manual') {
        drone.operational_phase = 'manual';
        selectedVesselId = drone.vessel_id;
        pushSwarmMessage(
          'V2V-MESH',
          drone.vessel_id,
          'FİLO',
          `Operatör ${drone.vessel_id} aracının manuel tele-operasyon kontrolünü devraldı. Diğer sürü araçları otonom görevlerine devam ediyor.`,
          'info'
        );
      } else if (newMode === 'auto') {
        drone.operational_phase = 'active_scan';
      }
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: getFleetArray(),
        swarmMessages,
      });
    } else if (event === 'control:thrusters') {
      drone.last_manual_heartbeat = Date.now();
      drone.control_mode = 'manual';
      drone.operational_phase = 'manual';
      const port = typeof p.port_rpm === 'number' ? p.port_rpm : drone.port_rpm;
      const starboard = typeof p.starboard_rpm === 'number' ? p.starboard_rpm : drone.starboard_rpm;
      drone.port_rpm = port;
      drone.starboard_rpm = starboard;
      const avgRpm = (port + starboard) / 2;
      const diffRpm = port - starboard;
      drone.manual_throttle = Math.max(-100, Math.min(100, avgRpm / 16));
      drone.manual_steering = Math.max(-100, Math.min(100, diffRpm / 12));
      drone.speed_knots = Number((Math.abs(avgRpm) / 550).toFixed(2));
      drone.heading = Math.round((drone.heading + diffRpm * 0.012 + 360) % 360);
    } else if (event === 'control:seed') {
      if (drone.capsules_remaining > 0) {
        drone.capsules_remaining -= 1;
        const eventId = `SEED-${Date.now().toString().slice(-6)}`;
        const now = new Date().toISOString();
        const suitability = Number((86 + Math.random() * 12).toFixed(1));
        db.prepare(`
          INSERT INTO seeding_events (id, mission_id, vessel_id, timestamp, lat, lon, trigger_type, capsule_count, depth_m, soil_suitability_score, snapshot_path)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          eventId,
          drone.mission_id,
          drone.vessel_id,
          now,
          drone.lat,
          drone.lon,
          'manual_operator',
          1,
          drone.depth_m,
          suitability,
          null
        );
        pushSwarmMessage(
          'V2V-MESH',
          drone.vessel_id,
          'FİLO-HARİTA',
          `${drone.vessel_id} manuel biyo-kapsül ekimi gerçekleştirdi (${drone.lat.toFixed(5)}°N, ${drone.lon.toFixed(5)}°E). Kalan kapsül: ${drone.capsules_remaining}.`,
          'info'
        );
      }
    } else if (event === 'control:drive') {
      drone.last_manual_heartbeat = Date.now();
      if (drone.control_mode !== 'manual') {
        drone.control_mode = 'manual';
        drone.operational_phase = 'manual';
      }
      if (typeof p.throttle === 'number') drone.manual_throttle = Math.max(-100, Math.min(100, p.throttle));
      if (typeof p.steering === 'number') drone.manual_steering = Math.max(-100, Math.min(100, p.steering));
      if (typeof p.trim === 'number') drone.trim_offset = Math.max(-20, Math.min(20, p.trim));
      if (typeof p.led === 'number') drone.led_brightness = Math.max(0, Math.min(100, p.led));
    } else if (event === 'control:heartbeat') {
      drone.last_manual_heartbeat = Date.now();
    } else if (event === 'control:simulate_low_battery') {
      // Set drone battery right at its distance-calculated Smart RTL threshold so it immediately triggers Smart Battery RTL
      const dist = distanceMeters([drone.lat, drone.lon], [drone.home_lat, drone.home_lon]);
      const rtlTrig = calculateSmartRtlThreshold(dist, 2.8);
      drone.battery_pct = Number(Math.max(16.5, rtlTrig - 0.3).toFixed(1));
      drone.control_mode = 'rtl';
      drone.operational_phase = 'smart_battery_rtl';
      drone.saved_waypoint_idx = drone.waypoint_idx;

      const helperVid = targetVid === 'BCX-CAT-02' ? 'BCX-CAT-03' : 'BCX-CAT-02';
      pushSwarmMessage(
        'BATTERY-RTL',
        drone.vessel_id,
        'FİLO',
        `Batarya kritik dönüş eşiğine (%${drone.battery_pct} <= %${rtlTrig}, Kıyıya Mesafe: ${Math.round(dist)}m) ulaştı. Kıyıya %15 rezervle varmak için Akıllı Pil RTL başlatıldı. Kalan tarama şeritleri ${helperVid} tarafından otonom devralındı.`,
        'warning'
      );
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: getFleetArray(),
        swarmMessages,
      });
    } else if (event === 'control:battery_swap') {
      // Confirm battery swapped to 100% and resume from saved waypoint via Transit
      drone.battery_pct = 100.0;
      drone.battery_swap_required = false;
      drone.capsules_remaining = 200;
      drone.control_mode = 'auto';
      drone.operational_phase = 'transit';
      drone.waypoint_idx = drone.saved_waypoint_idx;

      pushSwarmMessage(
        'SWARM-AI',
        drone.vessel_id,
        'FİLO',
        `${drone.vessel_id} batarya değişimi onaylandı (%100 LiFePO4 + 200 Kapsül). Kıyı İstasyonundan kaldığı görev noktasına (#${drone.waypoint_idx + 1}) intikal ediyor.`,
        'info'
      );
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: getFleetArray(),
        swarmMessages,
      });
    } else if (event === 'control:edge_buffer_toggle') {
      const nextOffline = Boolean(p.offline);
      Object.values(fleetState).forEach((d) => {
        d.offline_simulation = nextOffline;
      });
      if (!nextOffline && edgeBufferQueue.length > 0) {
        const insertStmt = db.prepare(`
          INSERT INTO telemetry_logs (
            timestamp, mission_id, vessel_id, lat, lon, heading, depth_m, ph,
            dissolved_o2_mgl, temp_c, turbidity_ntu, seagrass_density_index,
            battery_pct, solar_watt, npu_usage_pct, rssi_dbm, speed_knots,
            port_rpm, starboard_rpm, control_mode
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const flushTx = db.transaction((items: Array<Record<string, unknown>>) => {
          for (const item of items) {
            insertStmt.run(
              item.timestamp,
              item.mission_id,
              item.vessel_id,
              item.lat,
              item.lon,
              item.heading,
              item.depth_m,
              item.ph,
              item.dissolved_o2_mgl,
              item.temp_c,
              item.turbidity_ntu,
              item.seagrass_density_index,
              item.battery_pct,
              item.solar_watt,
              item.npu_usage_pct,
              item.rssi_dbm,
              item.speed_knots,
              item.port_rpm,
              item.starboard_rpm,
              item.control_mode
            );
          }
        });
        flushTx(edgeBufferQueue);
        edgeBufferQueue.length = 0;
        Object.values(fleetState).forEach((d) => {
          d.edge_buffer_queued = 0;
        });
      }
      broadcast('telemetry:tick', {
        telemetry: getActiveTelemetry(),
        fleet: getFleetArray(),
        swarmMessages,
      });
    }
  }

  app.get('/api/telemetry/live', (_req: Request, res: Response) => {
    res.json({
      telemetry: getActiveTelemetry(),
      fleet: getFleetArray(),
      swarmMessages,
      selectedVesselId,
    });
  });

  app.post('/api/control/command', (req: Request, res: Response) => {
    const { event, type, payload } = req.body as {
      event?: string;
      type?: string;
      payload?: Record<string, unknown>;
    };
    const cmdEvent = event || type;
    if (cmdEvent) {
      processControlCommand(cmdEvent, payload || {});
    }
    const reqVesselId =
      typeof payload?.vessel_id === 'string' && fleetState[payload.vessel_id]
        ? payload.vessel_id
        : selectedVesselId;
    res.json({
      ok: true,
      telemetry: { ...fleetState[reqVesselId], timestamp: new Date().toISOString() },
      fleet: getFleetArray(),
      swarmMessages,
      selectedVesselId,
    });
  });

  // ==========================================================================
  // WEBSOCKET CONNECTION
  // ==========================================================================
  wss.on('connection', (ws: WebSocket) => {
    ws.send(
      JSON.stringify({
        event: 'init',
        payload: {
          telemetry: getActiveTelemetry(),
          fleet: getFleetArray(),
          swarmMessages,
          missions: getAllMissions(),
          selectedVesselId,
        },
      })
    );

    ws.on('message', (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          event?: string;
          type?: string;
          payload?: Record<string, unknown>;
        };
        const cmdEvent = msg.event || msg.type;
        if (cmdEvent) {
          processControlCommand(cmdEvent, msg.payload || {});
        }
      } catch {
        // Ignore malformed message
      }
    });
  });

  // ==========================================================================
  // 1 Hz MULTI-DRONE SWARM PHYSICS, DISTANCE-AWARE 15% BATTERY RTL & V2V LOOP
  // ==========================================================================
  let tickCounter = 0;
  const insertLogStmt = db.prepare(`
    INSERT INTO telemetry_logs (
      timestamp, mission_id, vessel_id, lat, lon, heading, depth_m, ph,
      dissolved_o2_mgl, temp_c, turbidity_ntu, seagrass_density_index,
      battery_pct, solar_watt, npu_usage_pct, rssi_dbm, speed_knots,
      port_rpm, starboard_rpm, control_mode
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  setInterval(() => {
    tickCounter++;
    const nowMs = Date.now();
    const nowIso = new Date().toISOString();

    Object.values(fleetState).forEach((d, dIdx) => {
      // 1. Dead-Man Switch Fail-Safe on Manual Drone
      if (d.control_mode === 'manual' && nowMs - d.last_manual_heartbeat > 3500) {
        d.control_mode = 'loiter';
        d.operational_phase = 'loiter';
        d.manual_throttle = 0;
        d.manual_steering = 0;
        d.speed_knots = 0;
        d.port_rpm = 180;
        d.starboard_rpm = -180;
        broadcast('failsafe:deadman', {
          vessel_id: d.vessel_id,
          message: `Dead-Man Switch Devrede (${d.vessel_id}): 3 saniye boyunca operatör sinyali alınamadı. Araç Konum Sabitleme (Loiter) moduna geçti.`,
          timestamp: nowIso,
        });
      }

      // 2. Compute Distance to Home Dock & Smart 15% Battery RTL Trigger Threshold
      d.distance_to_shore_m = Math.round(distanceMeters([d.lat, d.lon], [d.home_lat, d.home_lon]));
      d.rtl_trigger_battery_pct = calculateSmartRtlThreshold(d.distance_to_shore_m, 2.8);

      // 3. Check if Autonomous Drone hits Smart Battery RTL Threshold
      if (
        (d.operational_phase === 'active_scan' || d.operational_phase === 'transit') &&
        d.battery_pct <= d.rtl_trigger_battery_pct &&
        !d.battery_swap_required
      ) {
        d.operational_phase = 'smart_battery_rtl';
        d.control_mode = 'rtl';
        d.saved_waypoint_idx = d.waypoint_idx;
        const helperVid = d.vessel_id === 'BCX-CAT-01' ? 'BCX-CAT-03' : 'BCX-CAT-01';
        pushSwarmMessage(
          'BATTERY-RTL',
          d.vessel_id,
          'FİLO',
          `Batarya kritik dönüş eşiğine (%${d.battery_pct.toFixed(1)} <= %${d.rtl_trigger_battery_pct}) ulaştı. Kıyıya (${d.distance_to_shore_m}m) %15 rezervle varmak için Akıllı RTL başlatıldı. Kalan şeritler ${helperVid} tarafından devralındı.`,
          'warning'
        );
      }

      // 4. Kinematics by Operational Phase
      if (
        d.operational_phase === 'docked' ||
        d.operational_phase === 'battery_swap_needed' ||
        d.drone_status === 'HANGAR_IDLE' ||
        d.drone_status === 'IDLE_AT_DOCK'
      ) {
        d.speed_knots = 0;
        d.port_rpm = 0;
        d.starboard_rpm = 0;
        d.lat = d.home_lat;
        d.lon = d.home_lon;
      } else if (d.operational_phase === 'transit') {
        // Transit from Coastal Home Dock to assigned sector entry waypoint
        const wps = d.assigned_waypoints;
        const target = wps.length > 0 ? wps[d.waypoint_idx % wps.length] : [d.home_lat - 0.003, d.home_lon + 0.003];
        const dLat = target[0] - d.lat;
        const dLon = target[1] - d.lon;
        const distDeg = Math.hypot(dLat, dLon);
        if (distDeg < 0.00028) {
          d.operational_phase = 'active_scan';
          pushSwarmMessage(
            'V2V-MESH',
            d.vessel_id,
            'FİLO',
            `${d.vessel_id} kıyıdan intikali tamamladı ve görev sektöründe aktif tarama/tohumlamaya başladı.`,
            'info'
          );
        } else {
          const step = 0.00022;
          d.lat = Number((d.lat + (dLat / distDeg) * step).toFixed(6));
          d.lon = Number((d.lon + (dLon / distDeg) * step).toFixed(6));
          d.heading = Math.round(((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360);
          d.speed_knots = 2.9;
          d.port_rpm = 1320;
          d.starboard_rpm = 1320;
        }
        d.battery_pct = Number(Math.max(15.0, d.battery_pct - 0.04).toFixed(2));
      } else if (d.operational_phase === 'active_scan' && d.control_mode === 'auto') {
        const wps = d.assigned_waypoints;
        if (wps.length > 0) {
          const target = wps[d.waypoint_idx % wps.length];
          const dLat = target[0] - d.lat;
          const dLon = target[1] - d.lon;
          const distDeg = Math.hypot(dLat, dLon);
          if (distDeg < 0.00025) {
            d.waypoint_idx = (d.waypoint_idx + 1) % wps.length;
          } else {
            const step = 0.00013;
            d.lat = Number((d.lat + (dLat / distDeg) * step).toFixed(6));
            d.lon = Number((d.lon + (dLon / distDeg) * step).toFixed(6));
            d.heading = Math.round(((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360);
          }
        }
        d.speed_knots = Number((2.15 + Math.sin((tickCounter + dIdx) * 0.25) * 0.15).toFixed(2));
        d.port_rpm = Math.round(1150 + Math.sin((tickCounter + dIdx) * 0.3) * 35);
        d.starboard_rpm = Math.round(1150 + Math.cos((tickCounter + dIdx) * 0.3) * 35);
        d.battery_pct = Number(Math.max(15.0, d.battery_pct - 0.03).toFixed(2));
      } else if (d.control_mode === 'manual') {
        const baseRpm = d.manual_throttle * 15;
        const diffRpm = d.manual_steering * 6;
        const trimRpm = d.trim_offset * 8;
        d.port_rpm = Math.round(baseRpm + diffRpm + trimRpm);
        d.starboard_rpm = Math.round(baseRpm - diffRpm - trimRpm);
        d.speed_knots = Number((Math.abs(d.manual_throttle) * 0.032).toFixed(2));
        d.heading = Math.round((d.heading + d.manual_steering * 0.08 + 360) % 360);
        const rad = (d.heading * Math.PI) / 180;
        const moveScale = (d.manual_throttle / 100) * 0.00016;
        d.lat = Number((d.lat + Math.cos(rad) * moveScale).toFixed(6));
        d.lon = Number((d.lon + Math.sin(rad) * moveScale).toFixed(6));
        d.battery_pct = Number(Math.max(15.0, d.battery_pct - 0.04).toFixed(2));
      } else if (
        d.operational_phase === 'smart_battery_rtl' ||
        d.operational_phase === 'manual_rtl' ||
        d.control_mode === 'rtl'
      ) {
        const dLat = d.home_lat - d.lat;
        const dLon = d.home_lon - d.lon;
        const distDeg = Math.hypot(dLat, dLon);
        if (distDeg > 0.00028) {
          const step = 0.00028;
          const stepsLeft = Math.max(1, distDeg / step);
          d.lat = Number((d.lat + (dLat / distDeg) * step).toFixed(6));
          d.lon = Number((d.lon + (dLon / distDeg) * step).toFixed(6));
          d.heading = Math.round(((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360);
          d.speed_knots = 2.8;
          d.port_rpm = 1340;
          d.starboard_rpm = 1340;

          // Smoothly converge battery_pct to exact 15.0% upon reaching Home Dock during Smart Battery RTL
          if (d.operational_phase === 'smart_battery_rtl') {
            const dropPerStep = Math.max(0.05, (d.battery_pct - 15.0) / stepsLeft);
            d.battery_pct = Number(Math.max(15.0, d.battery_pct - dropPerStep).toFixed(1));
          } else {
            d.battery_pct = Number(Math.max(15.0, d.battery_pct - 0.04).toFixed(1));
          }
        } else {
          // Arrived at Home Dock!
          d.lat = d.home_lat;
          d.lon = d.home_lon;
          d.speed_knots = 0;
          d.port_rpm = 0;
          d.starboard_rpm = 0;
          if (d.operational_phase === 'smart_battery_rtl') {
            d.battery_pct = 15.0;
            d.battery_swap_required = true;
            d.operational_phase = 'battery_swap_needed';
            d.control_mode = 'loiter';
            pushSwarmMessage(
              'BATTERY-RTL',
              d.vessel_id,
              'OPERATÖR-MERKEZ',
              `🔋 BATARYA DEĞİŞİM UYARISI: ${d.vessel_id} kıyıya uzaklığını hesaplayarak görev arasından döndü ve tam %15.0 batarya rezervi ile Kıyı İstasyonuna yanaştı.`,
              'critical'
            );
          } else {
            d.operational_phase = 'docked';
            d.control_mode = 'loiter';
          }
        }
      }

      // 5. Realistic Sensor Micro-Fluctuations per Drone
      const phaseOffset = tickCounter * 0.11 + dIdx * 1.7;
      d.depth_m = Number(Math.max(3.8, Math.min(18.5, 6.8 + dIdx * 0.9 + Math.sin(phaseOffset) * 1.4)).toFixed(2));
      d.ph = Number((8.13 + dIdx * 0.015 + Math.sin(phaseOffset * 0.8) * 0.04).toFixed(2));
      d.dissolved_o2_mgl = Number((7.58 + dIdx * 0.08 + Math.cos(phaseOffset * 0.9) * 0.15).toFixed(2));
      d.temp_c = Number((22.1 + dIdx * 0.1 + Math.sin(phaseOffset * 0.5) * 0.2).toFixed(1));
      d.turbidity_ntu = Number(Math.max(0.85, 1.68 + dIdx * 0.06 + Math.cos(phaseOffset) * 0.22).toFixed(2));
      d.seagrass_density_index = Number(
        Math.max(18, Math.min(98, 74.0 + dIdx * 2.5 + Math.sin(phaseOffset * 1.1) * 7.5)).toFixed(1)
      );
      d.solar_watt = Math.round(208 + dIdx * 5 + Math.sin(phaseOffset * 0.6) * 16);
      d.npu_usage_pct = Math.round(62 + dIdx * 4 + Math.abs(Math.sin(phaseOffset * 1.4)) * 18);
      d.rssi_dbm = d.offline_simulation ? -112 : Math.round(-55 - dIdx * 2 + Math.sin(phaseOffset) * 4);

      d.shallow_warning = d.depth_m < 2.2;
      d.geofence_warning = false;
      d.progress_pct = Math.min(99, 64 + Math.floor(((tickCounter + dIdx * 10) % 120) / 4));
      d.stage = d.progress_pct < 35 ? 'scanning' : d.progress_pct < 60 ? 'analyzing' : 'seeding';
    });

    // Periodic V2V Mesh autonomous coordination message every 18 seconds
    if (tickCounter % 18 === 0) {
      const sampleTemplates = [
        {
          from: 'BCX-CAT-01',
          to: 'BCX-CAT-02',
          msg: `Kuzey-Doğu koridorunda %${fleetState['BCX-CAT-01'].seagrass_density_index.toFixed(1)} Posidonia örtüsü doğrulandı. Çözünmüş O2: ${fleetState['BCX-CAT-01'].dissolved_o2_mgl.toFixed(2)} mg/L.`,
        },
        {
          from: 'BCX-CAT-02',
          to: 'BCX-CAT-03',
          msg: `Derinlik ${fleetState['BCX-CAT-02'].depth_m.toFixed(1)}m kuşağında seyrelmiş zemin tespit edildi. Mikro-tohumlama koordinatı senkronize edildi.`,
        },
        {
          from: 'BCX-CAT-03',
          to: 'FİLO',
          msg: `Kıyı İskelesine mesafe ${fleetState['BCX-CAT-03'].distance_to_shore_m}m · Akıllı RTL eşiği %${fleetState['BCX-CAT-03'].rtl_trigger_battery_pct} olarak güncellendi (Mevcut Pil: %${fleetState['BCX-CAT-03'].battery_pct.toFixed(1)}).`,
        },
      ];
      const pick = sampleTemplates[(tickCounter / 18) % sampleTemplates.length];
      pushSwarmMessage('V2V-MESH', pick.from, pick.to, pick.msg, 'info');
    }

    // Persist telemetry to SQLite every 3 ticks for ALL active fleet drones
    const active = getActiveTelemetry();
    if (active.offline_simulation) {
      edgeBufferQueue.push(active);
      Object.values(fleetState).forEach((d) => {
        d.edge_buffer_queued = edgeBufferQueue.length;
      });
    } else if (tickCounter % 3 === 0) {
      try {
        const writeTx = db.transaction(() => {
          for (const vid of Object.keys(fleetState)) {
            const d = fleetState[vid];
            if (!d) continue;
            insertLogStmt.run(
              nowIso,
              d.mission_id,
              d.vessel_id,
              d.lat,
              d.lon,
              d.heading,
              d.depth_m,
              d.ph,
              d.dissolved_o2_mgl,
              d.temp_c,
              d.turbidity_ntu,
              d.seagrass_density_index,
              d.battery_pct,
              d.solar_watt,
              d.npu_usage_pct,
              d.rssi_dbm,
              d.speed_knots,
              d.port_rpm,
              d.starboard_rpm,
              d.control_mode
            );
          }
          if (tickCounter % 90 === 0) {
            db.prepare(
              'DELETE FROM telemetry_logs WHERE id NOT IN (SELECT id FROM telemetry_logs ORDER BY id DESC LIMIT 1500)'
            ).run();
          }
        });
        writeTx();
      } catch {
        // Prevent transient SQLite write errors from crashing the real-time telemetry loop
      }
    }

    broadcast('telemetry:tick', {
      telemetry: getActiveTelemetry(),
      fleet: getFleetArray(),
      swarmMessages,
      selectedVesselId,
    });
  }, 1000);

  // ==========================================================================
  // VITE MIDDLEWARE (DEV) OR STATIC DIST SERVING (PRODUCTION ON RENDER)
  // ==========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response, next: NextFunction) => {
      if (_req.path.startsWith('/api') || _req.path.startsWith('/storage')) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BlueCarbonX v2.0 Swarm Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
