export type UserRole = 'public' | 'operator' | 'admin';

export type ControlMode = 'auto' | 'manual' | 'loiter' | 'rtl' | 'emergency_stop';

export type OperationalPhase =
  | 'docked'
  | 'transit'
  | 'active_scan'
  | 'smart_battery_rtl'
  | 'manual_rtl'
  | 'battery_swap_needed'
  | 'manual'
  | 'loiter'
  | 'emergency_stop';

export type MissionType = 'scan_only' | 'scan_water' | 'ai_seeding';

export type MissionStatus = 'planned' | 'active' | 'paused' | 'completed';

export type SwarmMode = 'ai_partition' | 'multi_role';

export type DroneRole = 'balanced' | 'scout' | 'seeder';

export type TelemetryMetricKey =
  | 'ph'
  | 'dissolved_o2_mgl'
  | 'temp_c'
  | 'turbidity_ntu'
  | 'depth_m'
  | 'battery_pct'
  | 'solar_watt'
  | 'npu_usage_pct'
  | 'rssi_dbm';

export interface User {
  id: string;
  name: string;
  title?: string;
  email: string;
  role: UserRole;
  twoFactorEnabled: boolean;
}

export interface AdminUserRecord {
  id: string;
  name: string;
  title: string;
  email: string;
  password?: string;
  role: UserRole;
  two_factor_code?: string;
  created_at: string;
}

export interface TelemetryLog {
  id?: number;
  timestamp: string;
  mission_id: string;
  vessel_id: string;
  vessel_name?: string;
  vessel_color?: string;
  drone_role?: DroneRole;
  current_region?: string;
  assigned_mission_id?: string;
  drone_status?: 'ACTIVE_MISSION' | 'IDLE_AT_DOCK' | 'HANGAR_IDLE' | 'OFFLINE' | 'RTL';
  lat: number;
  lon: number;
  home_lat: number;
  home_lon: number;
  distance_to_shore_m: number;
  rtl_trigger_battery_pct: number;
  battery_swap_required: boolean;
  operational_phase: OperationalPhase;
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
  control_mode: ControlMode;
  capsules_remaining: number;
  jam_sensor_ok: boolean;
  edge_buffer_queued: number;
  geofence_warning: boolean;
  shallow_warning: boolean;
  stage: 'scanning' | 'analyzing' | 'seeding';
  progress_pct: number;
}

export interface DroneRecord {
  vessel_id: string;
  vessel_name: string;
  vessel_color: string;
  drone_role: DroneRole;
  current_region: string;
  home_lat: number;
  home_lon: number;
  battery_pct: number;
  capsules_remaining: number;
  assigned_mission_id: string;
  status: 'ACTIVE_MISSION' | 'IDLE_AT_DOCK' | 'HANGAR_IDLE' | 'OFFLINE' | 'RTL';
  created_at: string;
}

export interface RegionRecord {
  id: string;
  key: string;
  name: string;
  region: string;
  dock_label: string;
  home_dock: [number, number];
  center: [number, number];
  zoom: number;
  coords: [number, number][];
  created_at: string;
}

export interface SavedMissionRecord {
  id: string;
  name: string;
  region_key: string;
  region_label: string;
  mission_type: MissionType;
  scan_angle: number;
  swath_width: number;
  cruise_speed: number;
  polygon_coords: [number, number][];
  dock_coords: [number, number];
  created_at: string;
}

export interface SwarmSector {
  vessel_id: string;
  vessel_name: string;
  color: string;
  role: DroneRole;
  sub_polygon: [number, number][];
  waypoints: [number, number][];
}

export interface SwarmCommMessage {
  id: string;
  timestamp: string;
  channel: 'V2V-MESH' | 'SWARM-AI' | 'BATTERY-RTL';
  from_vessel: string;
  to_vessel: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface Mission {
  id: string;
  title: string;
  region_name: string;
  mission_type: MissionType;
  home_dock: [number, number];
  polygon_coords: [number, number][];
  waypoints_coords: [number, number][];
  scan_angle_deg: number;
  drone_count: number;
  assigned_drone_ids?: string[];
  swarm_mode: SwarmMode;
  swarm_sectors?: SwarmSector[];
  swath_width_m: number;
  target_speed_knots: number;
  turn_radius_m: number;
  status: MissionStatus;
  total_area_m2: number;
  estimated_carbon_tco2: number;
  capsules_deployed: number;
  avg_ph: number;
  avg_o2: number;
  avg_temp: number;
  avg_turbidity: number;
  avg_seagrass_pct: number;
  start_time: string;
  end_time: string;
}

export interface SeedingEvent {
  id: string;
  mission_id: string;
  vessel_id?: string;
  timestamp: string;
  lat: number;
  lon: number;
  trigger_type: 'auto_ai' | 'manual_operator';
  capsule_count: number;
  depth_m: number;
  soil_suitability_score: number;
  snapshot_path?: string;
}

export interface StoredDocument {
  id: string;
  title: string;
  file_name: string;
  file_path: string;
  download_url: string;
  format: 'xlsx' | 'csv' | 'pdf' | 'png' | 'geojson' | 'kml';
  mission_id: string;
  summary_text: string;
  file_size_bytes: number;
  created_by: string;
  created_at: string;
}

export interface PublicSummary {
  healthScore: number;
  clarityLabel: string;
  oxygenLabel: string;
  temperatureLabel: string;
  phLabel: string;
  totalScannedAreaM2: number;
  totalCapsulesDeployed: number;
  estimatedCarbonTco2: number;
  equivalentTreesCount: number;
  latestTelemetry: TelemetryLog;
  fleet: TelemetryLog[];
  swarmMessages: SwarmCommMessage[];
  missions: Mission[];
  seedingEvents: SeedingEvent[];
  zones: {
    id: string;
    name: string;
    status: 'healthy' | 'at_risk' | 'newly_seeded';
    label: string;
    densityPct: number;
    carbonTco2: number;
    coords: [number, number][];
  }[];
}
