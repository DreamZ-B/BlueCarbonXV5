import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, Navigation, Compass, Anchor, Radio } from 'lucide-react';
import { TelemetryLog, Mission, SeedingEvent, SwarmSector } from '../types';

interface MarineMapProps {
  mode: 'public' | 'operator' | 'mission_planner' | 'mini_hud';
  telemetry: TelemetryLog;
  fleet?: TelemetryLog[];
  missions: Mission[];
  seedingEvents: SeedingEvent[];
  zones?: {
    id: string;
    name: string;
    status: 'healthy' | 'at_risk' | 'newly_seeded';
    label: string;
    densityPct: number;
    carbonTco2: number;
    coords: [number, number][];
  }[];
  draftPolygon?: [number, number][];
  draftWaypoints?: [number, number][];
  draftHomeDock?: [number, number];
  draftSwarmSectors?: SwarmSector[];
  pinningSubMode?: 'ADD_PINS' | 'SET_DOCK';
  onMapClickPoint?: (lat: number, lon: number) => void;
  onSetHomeDock?: (lat: number, lon: number) => void;
  onUpdatePolygonVertex?: (index: number, lat: number, lon: number) => void;
  onDeletePolygonVertex?: (index: number) => void;
  onSelectVessel?: (vesselId: string) => void;
  focusCoords?: [number, number] | null;
  focusZoom?: number;
}

export const MarineMap: React.FC<MarineMapProps> = ({
  mode,
  telemetry,
  fleet = [],
  missions,
  seedingEvents,
  zones = [],
  draftPolygon = [],
  draftWaypoints = [],
  draftHomeDock,
  draftSwarmSectors = [],
  pinningSubMode = 'ADD_PINS',
  onMapClickPoint,
  onSetHomeDock,
  onUpdatePolygonVertex,
  onDeletePolygonVertex,
  onSelectVessel,
  focusCoords,
  focusZoom,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const [showV2VMesh, setShowV2VMesh] = useState<boolean>(true);
  const [followVessel, setFollowVessel] = useState<boolean>(mode === 'mini_hud');

  const onMapClickRef = useRef(onMapClickPoint);
  const onSetHomeDockRef = useRef(onSetHomeDock);
  const pinningSubModeRef = useRef(pinningSubMode);

  useEffect(() => {
    onMapClickRef.current = onMapClickPoint;
    onSetHomeDockRef.current = onSetHomeDock;
    pinningSubModeRef.current = pinningSubMode;
  }, [onMapClickPoint, onSetHomeDock, pinningSubMode]);

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = [
      telemetry.lat || 36.8505,
      telemetry.lon || 30.6380,
    ];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: mode === 'mini_hud' ? 16 : focusZoom || 14,
      zoomControl: mode !== 'mini_hud',
      attributionControl: false,
    });

    const satTiles = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 }
    ).addTo(map);

    tileLayerRef.current = satTiles;
    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lon = Number(e.latlng.lng.toFixed(6));
      if (pinningSubModeRef.current === 'SET_DOCK' && onSetHomeDockRef.current) {
        onSetHomeDockRef.current(lat, lon);
      } else if (onMapClickRef.current) {
        onMapClickRef.current(lat, lon);
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Fly to focusCoords when preset changes
  useEffect(() => {
    if (!mapRef.current || !focusCoords) return;
    mapRef.current.flyTo(focusCoords, mode === 'mini_hud' ? 16 : focusZoom || 14, {
      duration: 0.9,
    });
  }, [focusCoords, focusZoom, mode]);

  // Pan smoothly to newly selected vessel whenever the operator switches vessels
  const prevVesselIdRef = useRef<string>(telemetry.vessel_id);
  useEffect(() => {
    if (!mapRef.current) return;
    if (prevVesselIdRef.current !== telemetry.vessel_id) {
      prevVesselIdRef.current = telemetry.vessel_id;
      if (telemetry.lat && telemetry.lon) {
        mapRef.current.panTo([telemetry.lat, telemetry.lon], { animate: true });
      }
    } else if (followVessel && telemetry.lat && telemetry.lon) {
      mapRef.current.panTo([telemetry.lat, telemetry.lon], { animate: true });
    }
  }, [telemetry.vessel_id, telemetry.lat, telemetry.lon, followVessel]);

  // Render Overlays (Zones, Missions, Home Dock, Swarm Sectors, V2V Mesh, Fleet Vessels)
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Ecological Seagrass Zones
    zones.forEach((z) => {
      const color =
        z.status === 'healthy'
          ? '#10B981'
          : z.status === 'newly_seeded'
          ? '#00E5FF'
          : '#F59E0B';

      const poly = L.polygon(z.coords, {
        color,
        weight: 1.8,
        fillColor: color,
        fillOpacity: mode === 'public' ? 0.28 : 0.14,
        dashArray: z.status === 'at_risk' ? '5, 5' : undefined,
      });

      poly.bindPopup(
        `<div style="font-family:Inter,sans-serif;color:#0f172a;min-width:190px;">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${z.name}</div>
          <div style="font-size:12px;color:#334155;margin-bottom:6px;">${z.label}</div>
          <div style="font-size:11px;font-family:monospace;">
            Çayır Yoğunluğu: <b>%${z.densityPct}</b><br/>
            Mavi Karbon: <b>${z.carbonTco2} tCO₂e</b>
          </div>
        </div>`
      );
      poly.addTo(group);
    });

    // 2. Active Mission Polygons, Regional Home Docks & Swarm Sectors
    const activeMissions = missions.filter((m) => m.status === 'active');
    const activeMission =
      activeMissions.find((m) => m.id === telemetry.mission_id) ||
      activeMissions[0] ||
      missions[0];
    const homeDockCoord: [number, number] =
      mode === 'mission_planner' && draftHomeDock
        ? draftHomeDock
        : telemetry.home_lat && telemetry.home_lon
        ? [telemetry.home_lat, telemetry.home_lon]
        : activeMission?.home_dock || [36.8520, 30.6315];

    // Coastal Home Dock Marker (Draggable in Mission Planner!)
    const isDockMode = mode === 'mission_planner' && pinningSubMode === 'SET_DOCK';
    const dockIcon = L.divIcon({
      className: 'bcx-home-dock-icon',
      html: `<div style="display:flex;align-items:center;gap:4px;background:${
        isDockMode ? '#F59E0B' : '#0F172A'
      };border:2px solid ${
        isDockMode ? '#FEF08A' : '#38BDF8'
      };color:${
        isDockMode ? '#020617' : '#E2E8F0'
      };padding:3px 8px;border-radius:6px;font-family:JetBrains Mono,monospace;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 0 14px ${
        isDockMode ? 'rgba(245,158,11,0.8)' : 'rgba(56,189,248,0.45)'
      };cursor:${mode === 'mission_planner' ? 'grab' : 'pointer'};">
        ⚓ KIYI İSKELESİ (HOME DOCK)
      </div>`,
      iconSize: [175, 26],
      iconAnchor: [87, 13],
    });
    const dockMarker = L.marker(homeDockCoord, {
      icon: dockIcon,
      draggable: mode === 'mission_planner',
    });
    dockMarker.on('dragend', () => {
      const pos = dockMarker.getLatLng();
      if (onSetHomeDock) {
        onSetHomeDock(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      }
    });
    dockMarker
      .bindPopup(
        `<div style="font-family:monospace;font-size:12px;color:#0f172a;">
          <b>⚓ Başlangıç Kıyı İskelesi (Home Dock)</b><br/>
          Konum: ${homeDockCoord[0].toFixed(5)}°N, ${homeDockCoord[1].toFixed(5)}°E<br/>
          ${
            mode === 'mission_planner'
              ? '<span style="color:#0284c7;">İskeleyi sürükleyerek veya "⚓ Başlangıç Kıyı İskelesi Seç" modunda haritaya tıklayarak taşıyabilirsiniz.</span>'
              : 'Otonom İntikal & %15 Akıllı RTL Hedefi'
          }
        </div>`
      )
      .addTo(group);

    if (mode !== 'mission_planner') {
      const missionsToDraw = activeMissions.length > 0 ? activeMissions : activeMission ? [activeMission] : [];
      missionsToDraw.forEach((msn) => {
        if (msn.polygon_coords?.length >= 3) {
          L.polygon(msn.polygon_coords, {
            color: '#38BDF8',
            weight: 2,
            fillColor: '#0284C7',
            fillOpacity: 0.08,
          }).addTo(group);
        }

        if (msn.swarm_sectors && msn.swarm_sectors.length > 0) {
          msn.swarm_sectors.forEach((sec) => {
            if (sec.sub_polygon?.length >= 3) {
              L.polygon(sec.sub_polygon, {
                color: sec.color,
                weight: 1.5,
                fillColor: sec.color,
                fillOpacity: 0.12,
                dashArray: '4, 4',
              }).addTo(group);
            }
            if (sec.waypoints?.length >= 2) {
              L.polyline(sec.waypoints, {
                color: sec.color,
                weight: 2,
                opacity: 0.78,
                dashArray: '6, 4',
              }).addTo(group);
            }
          });
        } else if (msn.waypoints_coords?.length >= 2) {
          L.polyline(msn.waypoints_coords, {
            color: '#00E5FF',
            weight: 2,
            opacity: 0.75,
            dashArray: '6, 4',
          }).addTo(group);
        }
      });
    }

    // 3. Mission Planner Draft Polygon, Zero-to-N Pinning State Machine, Clipped Lawnmower & Swarm Sectors (PRD v2.7 Section 4)
    if (mode === 'mission_planner') {
      if (draftPolygon.length === 2) {
        // 2 pins: draw dashed guide line between Pin 1 and Pin 2
        L.polyline(draftPolygon, {
          color: '#00E5FF',
          weight: 2.5,
          opacity: 0.9,
          dashArray: '6, 6',
        }).addTo(group);
      } else if (draftPolygon.length >= 3) {
        // 3 or more pins: draw closed polygon area + scan lines
        L.polygon(draftPolygon, {
          color: '#00E5FF',
          weight: 2.5,
          fillColor: '#00E5FF',
          fillOpacity: 0.14,
        }).addTo(group);

        // Render Draft Swarm Sectors ONLY when polygon has >= 3 vertices
        if (draftSwarmSectors.length > 0) {
          draftSwarmSectors.forEach((sec) => {
            if (sec.sub_polygon.length >= 3) {
              L.polygon(sec.sub_polygon, {
                color: sec.color,
                weight: 2,
                fillColor: sec.color,
                fillOpacity: 0.16,
              }).addTo(group);
            }
            if (sec.waypoints.length >= 2) {
              L.polyline(sec.waypoints, {
                color: sec.color,
                weight: 2.3,
                opacity: 0.9,
                dashArray: '6, 4',
              }).addTo(group);
            }
            // Transit dashed line from Home Dock to sector start
            if (sec.waypoints.length > 0) {
              L.polyline([homeDockCoord, sec.waypoints[0]], {
                color: sec.color,
                weight: 1.5,
                opacity: 0.65,
                dashArray: '3, 6',
              }).addTo(group);
            }
          });
        } else if (draftWaypoints.length >= 2) {
          L.polyline(draftWaypoints, {
            color: '#10B981',
            weight: 2.4,
            opacity: 0.9,
            dashArray: '6, 4',
          }).addTo(group);

          // Transit line from Home Dock to first waypoint
          L.polyline([homeDockCoord, draftWaypoints[0]], {
            color: '#38BDF8',
            weight: 1.8,
            opacity: 0.75,
            dashArray: '4, 6',
          }).addTo(group);
        }
      }

      // Render numbered vertex badges (works for 1 pin, 2 pins, 3 pins, ... N pins)
      draftPolygon.forEach((pt, idx) => {
        const vertexIcon = L.divIcon({
          className: 'bcx-vertex-marker',
          html: `<div title="Pin #${idx + 1} (Taşımak için sürükleyin, silmek için tıklayın)" style="width:24px;height:24px;border-radius:999px;background:#00E5FF;color:#020617;font-weight:800;font-size:11px;font-family:JetBrains Mono,monospace;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 0 10px rgba(0,229,255,0.9);cursor:grab;">
            ${idx + 1}
          </div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        const vMarker = L.marker(pt, {
          icon: vertexIcon,
          draggable: true,
        });
        vMarker.on('dragend', () => {
          const newPos = vMarker.getLatLng();
          if (onUpdatePolygonVertex) {
            onUpdatePolygonVertex(
              idx,
              Number(newPos.lat.toFixed(6)),
              Number(newPos.lng.toFixed(6))
            );
          }
        });
        vMarker.on('click', (ev: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(ev);
          if (onDeletePolygonVertex) {
            onDeletePolygonVertex(idx);
          }
        });
        vMarker.addTo(group);
      });
    }

    // 4. Seeding Capsule Markers
    seedingEvents.slice(0, 35).forEach((ev) => {
      const m = L.circleMarker([ev.lat, ev.lon], {
        radius: mode === 'mini_hud' ? 4 : 5,
        color: '#10B981',
        fillColor: '#34D399',
        fillOpacity: 0.9,
        weight: 1.5,
      });
      m.bindPopup(
        `<div style="font-family:monospace;font-size:11px;color:#0f172a;">
          <b>🌱 Biyo-Kapsül Tohumlama Noktası</b><br/>
          Araç: ${ev.vessel_id || 'BCX-CAT-01'}<br/>
          Derinlik: ${ev.depth_m}m | Uygunluk: %${ev.soil_suitability_score}
        </div>`
      );
      m.addTo(group);
    });

    // 5. Render All Active Swarm Vessels + Prow Vectors + Home Dock Transit/RTL Lines + V2V Mesh Links
    const vesselsToRender: TelemetryLog[] =
      fleet && fleet.length > 0 ? fleet : [telemetry];

    // V2V Mesh Communication Links between active vessels
    if (showV2VMesh && vesselsToRender.length > 1) {
      for (let i = 0; i < vesselsToRender.length - 1; i++) {
        const vA = vesselsToRender[i];
        const vB = vesselsToRender[i + 1];
        L.polyline(
          [
            [vA.lat, vA.lon],
            [vB.lat, vB.lon],
          ],
          {
            color: '#A855F7',
            weight: 1.8,
            opacity: 0.75,
            dashArray: '4, 6',
          }
        )
          .bindTooltip(`V2V MESH: ${vA.vessel_id} ⇄ ${vB.vessel_id}`, {
            sticky: true,
          })
          .addTo(group);
      }
    }

    vesselsToRender.forEach((v) => {
      const isSelected = v.vessel_id === telemetry.vessel_id;
      const vesselColor = v.vessel_color || '#FF6B00';

      // If vessel is in transit, manual_rtl, or smart_battery_rtl, draw line to Home Dock
      if (
        v.operational_phase === 'transit' ||
        v.operational_phase === 'smart_battery_rtl' ||
        v.operational_phase === 'manual_rtl' ||
        isSelected
      ) {
        L.polyline(
          [
            [v.home_lat || homeDockCoord[0], v.home_lon || homeDockCoord[1]],
            [v.lat, v.lon],
          ],
          {
            color:
              v.operational_phase === 'smart_battery_rtl'
                ? '#F43F5E'
                : vesselColor,
            weight: isSelected ? 2 : 1.3,
            opacity: 0.65,
            dashArray: '5, 5',
          }
        ).addTo(group);
      }

      // Prow Heading Vector Line (shows exact movement direction on map)
      const rad = ((90 - v.heading) * Math.PI) / 180;
      const vectorLenDeg = 0.0012;
      const tipLat = v.lat + Math.sin(rad) * vectorLenDeg;
      const tipLon = v.lon + Math.cos(rad) * vectorLenDeg * 1.2;
      L.polyline(
        [
          [v.lat, v.lon],
          [tipLat, tipLon],
        ],
        {
          color: vesselColor,
          weight: 2.5,
          opacity: 0.95,
        }
      ).addTo(group);

      const phaseBadge =
        v.operational_phase === 'smart_battery_rtl'
          ? '⚠️ %15 RTL'
          : v.operational_phase === 'battery_swap_needed'
          ? '🔋 PİL DEĞİŞİMİ'
          : v.operational_phase === 'transit'
          ? 'İNTİKAL'
          : v.control_mode === 'manual'
          ? 'MANUEL'
          : 'OTONOM';

      const catamaranHtml = `
        <div style="position:relative;display:flex;flex-direction:column;align-items:center;cursor:pointer;">
          <div style="background:rgba(2,6,23,0.92);border:1.5px solid ${vesselColor};color:#fff;padding:1px 5px;border-radius:4px;font-family:JetBrains Mono,monospace;font-size:9px;font-weight:700;white-space:nowrap;margin-bottom:3px;box-shadow:0 0 10px ${vesselColor}66;">
            ${v.vessel_id.replace('BCX-', '')} • %${v.battery_pct.toFixed(0)} • ${phaseBadge}
          </div>
          <div style="width:${isSelected ? 28 : 22}px;height:${
        isSelected ? 28 : 22
      }px;border-radius:999px;background:${vesselColor};border:2.5px solid ${
        isSelected ? '#FFFFFF' : '#020617'
      };display:flex;align-items:center;justify-content:center;box-shadow:0 0 16px ${vesselColor};transform:rotate(${
        v.heading
      }deg);">
            <span style="color:#020617;font-size:12px;font-weight:900;line-height:1;">▲</span>
          </div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'bcx-swarm-vessel-icon',
        html: catamaranHtml,
        iconSize: [96, 48],
        iconAnchor: [48, 32],
      });

      const marker = L.marker([v.lat, v.lon], { icon });
      marker.on('click', () => {
        if (onSelectVessel) onSelectVessel(v.vessel_id);
      });
      marker.addTo(group);
    });
  }, [
    mode,
    telemetry,
    fleet,
    missions,
    seedingEvents,
    zones,
    draftPolygon,
    draftWaypoints,
    draftHomeDock,
    draftSwarmSectors,
    pinningSubMode,
    showV2VMesh,
    onSelectVessel,
    onSetHomeDock,
    onUpdatePolygonVertex,
    onDeletePolygonVertex,
  ]);

  return (
    <div className="bcx-map-wrapper relative isolate z-10 w-full h-full overflow-hidden bg-slate-950">
      <div ref={mapContainerRef} className="w-full h-full z-10" />

      {/* Top-Right Layer & V2V Mesh Controls — Strictly ESRI Satellite (No API-key dark layer) */}
      <div className="bcx-map-overlay-ui absolute top-3 right-3 z-[25] flex flex-wrap items-center gap-1.5">
        <div className="px-2.5 py-1.5 rounded bg-slate-950/90 text-slate-200 border border-slate-700 text-xs font-mono flex items-center gap-1.5 shadow-lg">
          <Layers className="w-3.5 h-3.5 text-cyan-400" />
          <span>Uydu (ESRI)</span>
        </div>

        {fleet.length > 1 && (
          <button
            onClick={() => setShowV2VMesh((m) => !m)}
            className={`px-2.5 py-1.5 rounded border text-xs font-mono flex items-center gap-1.5 shadow-lg cursor-pointer ${
              showV2VMesh
                ? 'bg-purple-950/90 text-purple-200 border-purple-500/50'
                : 'bg-slate-950/90 text-slate-400 border-slate-700'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>V2V Mesh ({fleet.length} Drone)</span>
          </button>
        )}

        <button
          onClick={() => setFollowVessel((f) => !f)}
          className={`px-2.5 py-1.5 rounded border text-xs font-mono flex items-center gap-1.5 shadow-lg cursor-pointer ${
            followVessel
              ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500/50'
              : 'bg-slate-950/90 text-slate-300 border-slate-700'
          }`}
        >
          <Navigation className="w-3.5 h-3.5" />
          <span>{followVessel ? 'Takip: AÇIK' : 'Araca Odaklan'}</span>
        </button>
      </div>

      {/* Bottom HUD Strip on Map */}
      <div className="bcx-map-overlay-ui absolute bottom-2.5 left-2.5 right-2.5 z-[25] pointer-events-none flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto bg-slate-950/90 backdrop-blur-md border border-slate-800 px-3 py-1.5 rounded-lg flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-200 shadow-lg">
          <span className="flex items-center gap-1 text-cyan-400 font-bold">
            <Compass className="w-3.5 h-3.5" />
            {telemetry.vessel_id}
          </span>
          <span>
            GPS: {telemetry.lat.toFixed(5)}°N, {telemetry.lon.toFixed(5)}°E
          </span>
          <span className="text-emerald-400">
            Pruva: {telemetry.heading.toFixed(0)}° ({telemetry.speed_knots.toFixed(1)} kn)
          </span>
          <span className="flex items-center gap-1 text-amber-300">
            <Anchor className="w-3 h-3" />
            Kıyıya: {(telemetry.distance_to_shore_m || 320).toFixed(0)} m (RTL Tetik: %
            {(telemetry.rtl_trigger_battery_pct || 18.2).toFixed(1)})
          </span>
        </div>
      </div>
    </div>
  );
};
