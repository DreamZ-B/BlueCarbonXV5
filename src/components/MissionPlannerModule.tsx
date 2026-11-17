import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Compass,
  Plus,
  Trash2,
  Sparkles,
  Play,
  Anchor,
  Users,
  RotateCw,
  CheckCircle2,
  CornerDownRight,
  Save,
  Lock,
  AlertTriangle,
  BookmarkCheck,
  X,
  MapPin,
  Undo2,
  FolderPlus,
} from 'lucide-react';
import {
  Mission,
  MissionType,
  SwarmMode,
  TelemetryLog,
  SeedingEvent,
  SavedMissionRecord,
  RegionRecord,
} from '../types';
import {
  VERIFIED_MARINE_PRESETS,
  generateClippedLawnmowerWaypoints,
  computePolygonAreaM2,
  partitionSwarmSectors,
  distanceMeters,
  calculateSmartRtlThreshold,
} from '../utils/polygonGeometry';
import { MarineMap } from './MarineMap';

interface MissionPlannerModuleProps {
  missions: Mission[];
  telemetry: TelemetryLog;
  fleet: TelemetryLog[];
  seedingEvents: SeedingEvent[];
  regions?: RegionRecord[];
  onMissionCreated: (mission: Mission) => void;
  onRefreshRegions?: () => Promise<void>;
  onRefreshFleet?: () => Promise<void>;
  onNavigateToFleetAdmin?: () => void;
}

const FALLBACK_REGIONS: RegionRecord[] = VERIFIED_MARINE_PRESETS.map((p) => ({
  id: `reg-${p.id}`,
  key: p.id,
  name: p.region,
  region: p.region,
  dock_label: p.dockLabel,
  home_dock: p.homeDock,
  center: p.center,
  zoom: p.zoom,
  coords: p.coords,
  created_at: '2026-05-01T08:00:00Z',
}));

export const MissionPlannerModule: React.FC<MissionPlannerModuleProps> = ({
  missions,
  telemetry,
  fleet,
  seedingEvents,
  regions: propRegions,
  onMissionCreated,
  onRefreshRegions,
  onRefreshFleet,
  onNavigateToFleetAdmin,
}) => {
  const [localRegions, setLocalRegions] = useState<RegionRecord[]>(
    propRegions && propRegions.length > 0 ? propRegions : FALLBACK_REGIONS
  );

  useEffect(() => {
    if (propRegions && propRegions.length > 0) {
      setLocalRegions(propRegions);
    }
  }, [propRegions]);

  const fetchRegions = useCallback(async () => {
    try {
      const res = await fetch('/api/regions');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.regions) && data.regions.length > 0) {
          setLocalRegions(data.regions);
        }
      }
      if (onRefreshRegions) {
        await onRefreshRegions();
      }
    } catch {
      // ignore network error
    }
  }, [onRefreshRegions]);

  useEffect(() => {
    fetchRegions();
  }, [fetchRegions]);

  const activeRegions = localRegions.length > 0 ? localRegions : FALLBACK_REGIONS;
  const defaultRegion =
    activeRegions.find((r) => r.key === 'kas' || r.name.includes('Kaş')) ||
    activeRegions[0];

  const [selectedRegionKey, setSelectedRegionKey] = useState<string>(defaultRegion.key);
  const [selectedSavedMissionId, setSelectedSavedMissionId] = useState<string | null>(null);
  const [title, setTitle] = useState<string>(`${defaultRegion.name} — Mavi Karbon Görevi`);
  const [regionName, setRegionName] = useState<string>(defaultRegion.name);
  const [missionType, setMissionType] = useState<MissionType>('ai_seeding');
  const [homeDock, setHomeDock] = useState<[number, number]>(defaultRegion.home_dock);
  const [polygonCoords, setPolygonCoords] = useState<[number, number][]>(
    defaultRegion.coords
  );
  const [swathWidthM, setSwathWidthM] = useState<number>(28);
  const [scanAngleDeg, setScanAngleDeg] = useState<number>(0);
  const [targetSpeedKnots, setTargetSpeedKnots] = useState<number>(2.2);

  // PRD v2.7 Section 4 & 5: Map Pinning State Machine ('ADD_PINS' | 'SET_DOCK')
  // Never overwritten by background telemetry polling!
  const [pinningSubMode, setPinningSubMode] = useState<'ADD_PINS' | 'SET_DOCK'>('ADD_PINS');
  const [customDockPending, setCustomDockPending] = useState<boolean>(false);

  // Saved Missions from SQLite (saved_missions table)
  const [savedMissions, setSavedMissions] = useState<SavedMissionRecord[]>([]);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newMissionTitle, setNewMissionTitle] = useState<string>('');
  const [newMissionRegion, setNewMissionRegion] = useState<string>(defaultRegion.name);
  const [isCreatingCustomRegionInModal, setIsCreatingCustomRegionInModal] =
    useState<boolean>(false);
  const [customRegionNameInput, setCustomRegionNameInput] = useState<string>('');
  const [newMissionType, setNewMissionType] = useState<MissionType>('ai_seeding');
  const [newMissionAngle, setNewMissionAngle] = useState<number>(0);
  const [newMissionSwath, setNewMissionSwath] = useState<number>(28);
  const [newMissionSpeed, setNewMissionSpeed] = useState<number>(2.2);
  const [savingTemplate, setSavingTemplate] = useState<boolean>(false);

  // Dedicated "+ Yeni Bölge / Filo Hangarı Oluştur" inline panel
  const [showNewRegionPanel, setShowNewRegionPanel] = useState<boolean>(false);
  const [newRegionTitleInput, setNewRegionTitleInput] = useState<string>('');
  const [newRegionDockLabelInput, setNewRegionDockLabelInput] = useState<string>('');
  const [creatingRegion, setCreatingRegion] = useState<boolean>(false);

  // Strict Regional Fleet Partition (PRD v2.5 & v2.7)
  const regionalFleet = useMemo(
    () =>
      fleet.filter(
        (v) => (v.current_region || '').toLowerCase() === regionName.toLowerCase()
      ),
    [fleet, regionName]
  );

  const otherRegionFleet = useMemo(
    () =>
      fleet.filter(
        (v) => (v.current_region || '').toLowerCase() !== regionName.toLowerCase()
      ),
    [fleet, regionName]
  );

  const [selectedDroneIds, setSelectedDroneIds] = useState<string[]>(() => {
    return fleet
      .filter(
        (v) =>
          (v.current_region || '').toLowerCase() === defaultRegion.name.toLowerCase()
      )
      .map((v) => v.vessel_id);
  });

  // Ensure selectedDroneIds never includes drones from other regions
  useEffect(() => {
    const allowedIds = new Set(
      fleet
        .filter(
          (v) => (v.current_region || '').toLowerCase() === regionName.toLowerCase()
        )
        .map((v) => v.vessel_id)
    );
    setSelectedDroneIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }, [regionName, fleet]);

  const [swarmMode, setSwarmMode] = useState<SwarmMode>('ai_partition');
  const [focusCoords, setFocusCoords] = useState<[number, number] | null>(
    defaultRegion.center
  );
  const [focusZoom, setFocusZoom] = useState<number>(defaultRegion.zoom);

  const [aiStrategyText, setAiStrategyText] = useState<string>('');
  const [aiModelUsed, setAiModelUsed] = useState<string>('');
  const [loadingAi, setLoadingAi] = useState<boolean>(false);
  const [savingMission, setSavingMission] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [warningBanner, setWarningBanner] = useState<string>('');

  const fetchSavedMissions = useCallback(async () => {
    try {
      const res = await fetch('/api/saved-missions');
      const data = await res.json();
      if (Array.isArray(data.savedMissions)) {
        setSavedMissions(data.savedMissions);
      }
      if (Array.isArray(data.regions) && data.regions.length > 0) {
        setLocalRegions(data.regions);
      }
    } catch {
      // ignore network error
    }
  }, []);

  useEffect(() => {
    fetchSavedMissions();
  }, [fetchSavedMissions]);

  const applyRegionSelection = (targetRegion: string) => {
    const regionalIds = fleet
      .filter(
        (v) => (v.current_region || '').toLowerCase() === targetRegion.toLowerCase()
      )
      .map((v) => v.vessel_id);
    setSelectedDroneIds(regionalIds);
    setWarningBanner('');
  };

  // Select any dynamic region from SQLite `regions` table (supports 5th, 6th, 7th... fleets)
  const handleSelectRegion = (reg: RegionRecord) => {
    setSelectedRegionKey(reg.key);
    setSelectedSavedMissionId(null);
    setTitle(`${reg.name} — Mavi Karbon Görevi`);
    setRegionName(reg.name);
    setHomeDock(reg.home_dock);
    setPolygonCoords(reg.coords);
    setFocusCoords(reg.center);
    setFocusZoom(reg.zoom || 15);
    setCustomDockPending(false);
    setPinningSubMode('ADD_PINS');
    applyRegionSelection(reg.name);
  };

  // Load a saved mission from SQLite
  const handleSelectSavedMission = (sm: SavedMissionRecord) => {
    const matchingRegion =
      activeRegions.find(
        (r) =>
          r.name.toLowerCase() === sm.region_label.toLowerCase() ||
          r.key.toLowerCase() === sm.region_key.toLowerCase()
      ) || defaultRegion;
    setSelectedSavedMissionId(sm.id);
    setSelectedRegionKey(matchingRegion.key);
    setTitle(sm.name);
    setRegionName(sm.region_label);
    setMissionType(sm.mission_type);
    setScanAngleDeg(sm.scan_angle);
    setSwathWidthM(sm.swath_width);
    setTargetSpeedKnots(sm.cruise_speed);
    setHomeDock(sm.dock_coords || matchingRegion.home_dock);
    setPolygonCoords(
      sm.polygon_coords && sm.polygon_coords.length >= 3
        ? sm.polygon_coords
        : matchingRegion.coords
    );
    const centerLat =
      sm.polygon_coords && sm.polygon_coords.length > 0
        ? sm.polygon_coords.reduce((acc, c) => acc + c[0], 0) / sm.polygon_coords.length
        : matchingRegion.center[0];
    const centerLon =
      sm.polygon_coords && sm.polygon_coords.length > 0
        ? sm.polygon_coords.reduce((acc, c) => acc + c[1], 0) / sm.polygon_coords.length
        : matchingRegion.center[1];
    setFocusCoords([centerLat, centerLon]);
    setFocusZoom(matchingRegion.zoom || 15);
    setCustomDockPending(false);
    setPinningSubMode('ADD_PINS');
    applyRegionSelection(sm.region_label);
  };

  // Create a brand new dynamic region / fleet hangar (5th, 6th, 7th... fleet)
  const handleCreateNewRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newRegionTitleInput.trim();
    if (!cleanName) return;
    setCreatingRegion(true);
    try {
      const res = await fetch('/api/regions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          dock_label: newRegionDockLabelInput.trim() || `${cleanName} Kıyı İskelesi`,
          home_dock: homeDock,
          coords: polygonCoords.length >= 3 ? polygonCoords : undefined,
          zoom: 15,
        }),
      });
      const data = await res.json();
      if (res.ok && data.region) {
        if (Array.isArray(data.regions)) {
          setLocalRegions(data.regions);
        }
        if (onRefreshRegions) await onRefreshRegions();
        if (onRefreshFleet) await onRefreshFleet();
        handleSelectRegion(data.region);
        setShowNewRegionPanel(false);
        setNewRegionTitleInput('');
        setNewRegionDockLabelInput('');
        setStatusBanner(
          `Yeni Bölge / Filo Hangarı "${data.region.name}" oluşturuldu! Artık tüm harita şablonlarında, görevlerde ve drone ekleme listesinde aktif.`
        );
        setTimeout(() => setStatusBanner(''), 6000);
      } else {
        setWarningBanner(data.error || 'Yeni bölge oluşturulamadı.');
      }
    } finally {
      setCreatingRegion(false);
    }
  };

  // Save current editor configuration or modal form to SQLite saved_missions & regions
  const handleSaveNewMissionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMissionTitle.trim()) return;
    const effectiveRegionName = isCreatingCustomRegionInModal
      ? customRegionNameInput.trim()
      : newMissionRegion.trim();
    if (!effectiveRegionName) {
      setWarningBanner('Lütfen bir bölge / filo adı seçin veya yazın.');
      return;
    }
    if (polygonCoords.length < 3) {
      setWarningBanner(
        'Haritada henüz en az 3 köşe pini seçilmedi! Lütfen haritaya tıklayarak en az 3 pin (Pin 1 -> Pin 2 -> Pin 3) ekleyin.'
      );
      return;
    }

    setSavingTemplate(true);
    try {
      const targetReg = activeRegions.find(
        (r) => r.name.toLowerCase() === effectiveRegionName.toLowerCase()
      );
      const res = await fetch('/api/saved-missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newMissionTitle.trim(),
          region_key: targetReg?.key || '',
          region_label: effectiveRegionName,
          mission_type: newMissionType,
          scan_angle: newMissionAngle,
          swath_width: newMissionSwath,
          cruise_speed: newMissionSpeed,
          polygon_coords: polygonCoords,
          dock_coords: homeDock,
        }),
      });
      const data = await res.json();
      if (res.ok && data.savedMission) {
        if (Array.isArray(data.savedMissions)) {
          setSavedMissions(data.savedMissions);
        } else {
          await fetchSavedMissions();
        }
        if (Array.isArray(data.regions)) {
          setLocalRegions(data.regions);
        }
        if (onRefreshRegions) await onRefreshRegions();
        if (onRefreshFleet) await onRefreshFleet();
        handleSelectSavedMission(data.savedMission);
        setShowCreateModal(false);
        setNewMissionTitle('');
        setCustomRegionNameInput('');
        setIsCreatingCustomRegionInModal(false);
        setCustomDockPending(false);
        setStatusBanner(
          `"${data.savedMission.name}" görevi, poligon alanı ve Başlangıç Kıyı İskelesi (${homeDock[0].toFixed(4)}°N, ${homeDock[1].toFixed(4)}°E) "${data.savedMission.region_label}" filosuna kalıcı olarak kaydedildi.`
        );
        setTimeout(() => setStatusBanner(''), 6000);
      } else {
        setWarningBanner(data.error || 'Görev kaydedilemedi.');
      }
    } finally {
      setSavingTemplate(false);
    }
  };

  // Quick-save current active mission settings, pinned polygon & Home Dock in 1 click
  const handleQuickSaveCurrentMission = async () => {
    if (!title.trim()) return;
    if (polygonCoords.length < 3) {
      setWarningBanner(
        'Görevi kaydetmek için haritada en az 3 pin noktası (Pin 1 -> Pin 2 -> Pin 3) bulunmalıdır.'
      );
      setPinningSubMode('ADD_PINS');
      return;
    }
    if (customDockPending) {
      setPinningSubMode('SET_DOCK');
      setWarningBanner(
        'Yeni bir alanda pinleme yaptınız! Lütfen şimdi haritada kıyıya yakın bir noktaya tıklayarak "⚓ Başlangıç Kıyı İskelesi (Home Dock)" noktasını seçin ve tekrar Kaydet\'e basın.'
      );
      return;
    }

    setSavingTemplate(true);
    try {
      const targetReg = activeRegions.find(
        (r) => r.name.toLowerCase() === regionName.toLowerCase()
      );
      const res = await fetch('/api/saved-missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: title.trim(),
          region_key: targetReg?.key || '',
          region_label: regionName,
          mission_type: missionType,
          scan_angle: scanAngleDeg,
          swath_width: swathWidthM,
          cruise_speed: targetSpeedKnots,
          polygon_coords: polygonCoords,
          dock_coords: homeDock,
        }),
      });
      const data = await res.json();
      if (res.ok && data.savedMission) {
        if (Array.isArray(data.savedMissions)) {
          setSavedMissions(data.savedMissions);
        } else {
          await fetchSavedMissions();
        }
        if (Array.isArray(data.regions)) {
          setLocalRegions(data.regions);
        }
        if (onRefreshRegions) await onRefreshRegions();
        if (onRefreshFleet) await onRefreshFleet();
        setSelectedSavedMissionId(data.savedMission.id);
        setStatusBanner(
          `"${data.savedMission.name}" (${data.savedMission.region_label}) ve seçilen Başlangıç Kıyı İskelesi (${homeDock[0].toFixed(4)}°N, ${homeDock[1].toFixed(4)}°E) kalıcı olarak kaydedildi. Filodaki boşta araçlar bu iskeleye konuşlandırıldı.`
        );
        setTimeout(() => setStatusBanner(''), 6000);
      }
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteSavedMission = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await fetch(`/api/saved-missions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok) {
      if (Array.isArray(data.savedMissions)) {
        setSavedMissions(data.savedMissions);
      } else {
        await fetchSavedMissions();
      }
      if (selectedSavedMissionId === id) {
        handleSelectRegion(defaultRegion);
      }
    }
  };

  const handleDeleteRegion = async (reg: RegionRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await fetch(`/api/regions/${encodeURIComponent(reg.id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && Array.isArray(data.regions) && data.regions.length > 0) {
      setLocalRegions(data.regions);
      if (onRefreshRegions) await onRefreshRegions();
      if (regionName === reg.name) {
        handleSelectRegion(data.regions[0]);
      }
    } else if (data.error) {
      setWarningBanner(data.error);
    }
  };

  // Toggle selection ONLY for drones belonging to the selected region's fleet
  const toggleDroneSelection = (vessel: TelemetryLog) => {
    if ((vessel.current_region || '').toLowerCase() !== regionName.toLowerCase()) {
      setWarningBanner(
        `BÖLGESEL FİLO KİLİDİ: ${vessel.vessel_id} (${vessel.current_region} Filosu) farklı bir bölgeye aittir ve ${regionName} görevine atanamaz. Kendi hangarında boşta (0.0 kn) beklemeye devam eder.`
      );
      setTimeout(() => setWarningBanner(''), 6000);
      return;
    }
    setWarningBanner('');
    setSelectedDroneIds((prev) =>
      prev.includes(vessel.vessel_id)
        ? prev.filter((id) => id !== vessel.vessel_id)
        : [...prev, vessel.vessel_id]
    );
  };

  const selectAllRegionalDrones = () => {
    setSelectedDroneIds(regionalFleet.map((v) => v.vessel_id));
  };

  const clearDroneSelection = () => {
    setSelectedDroneIds([]);
  };

  // PRD v2.7 Section 4: Clear all pins completely and enter 0-to-N pinning mode
  const handleClearAllPins = () => {
    setPolygonCoords([]);
    setPinningSubMode('ADD_PINS');
    setCustomDockPending(true);
    setSelectedSavedMissionId(null);
    setStatusBanner(
      'Tüm pinler ve tarama çizgileri temizlendi! Şimdi haritada istediğiniz deniz alanına tıklayarak sıfırdan Pin 1 -> Pin 2 -> Pin 3... ekleyin, ardından "⚓ Başlangıç Kıyı İskelesi Seç" ile kıyı iskelesini belirleyin.'
    );
  };

  // Undo last added pin
  const handleUndoLastPin = () => {
    setPolygonCoords((prev) => prev.slice(0, -1));
  };

  // Click on map in 'ADD_PINS' mode adds a new vertex (Pin 1 -> Pin 2 -> Pin 3 -> Pin N)
  const handleMapClickPoint = (lat: number, lon: number) => {
    setPolygonCoords((prev) => [...prev, [lat, lon]]);
  };

  // Click on map in 'SET_DOCK' mode or drag Home Dock marker sets Home Dock
  const handleSetHomeDockFromMap = (lat: number, lon: number) => {
    setHomeDock([lat, lon]);
    setCustomDockPending(false);
    setWarningBanner('');
    setStatusBanner(
      `⚓ Başlangıç Kıyı İskelesi (Home Dock) yeni konuma (${lat.toFixed(5)}°N, ${lon.toFixed(5)}°E) yerleştirildi! "💾 Görevi ve Alanı Kaydet" butonuna basarak kalıcı hale getirebilirsiniz.`
    );
  };

  // Dragging an existing numbered pin updates its coordinates
  const handleUpdatePolygonVertex = (index: number, lat: number, lon: number) => {
    setPolygonCoords((prev) =>
      prev.map((pt, idx) => (idx === index ? [lat, lon] : pt))
    );
  };

  // Insert an intermediate concave vertex between edge i and i+1
  const handleInsertIntermediateVertex = (edgeIndex: number) => {
    if (polygonCoords.length < 2) return;
    const a = polygonCoords[edgeIndex];
    const b = polygonCoords[(edgeIndex + 1) % polygonCoords.length];
    const cLat =
      polygonCoords.reduce((acc, p) => acc + p[0], 0) / polygonCoords.length;
    const cLon =
      polygonCoords.reduce((acc, p) => acc + p[1], 0) / polygonCoords.length;

    const midLat = (a[0] + b[0]) / 2;
    const midLon = (a[1] + b[1]) / 2;
    const concaveLat = Number((midLat * 0.72 + cLat * 0.28).toFixed(6));
    const concaveLon = Number((midLon * 0.72 + cLon * 0.28).toFixed(6));

    const updated = [...polygonCoords];
    updated.splice(edgeIndex + 1, 0, [concaveLat, concaveLon]);
    setPolygonCoords(updated);
  };

  const handleRemoveVertex = (idx: number) => {
    setPolygonCoords((prev) => prev.filter((_, i) => i !== idx));
  };

  const selectedDroneObjects = useMemo(() => {
    const matched = regionalFleet.filter((v) => selectedDroneIds.includes(v.vessel_id));
    return matched.length > 0 ? matched : regionalFleet.slice(0, 1);
  }, [regionalFleet, selectedDroneIds]);

  // Live Ray-Casting Clipped Lawnmower Waypoints (only when >= 3 pins exist)
  const clippedWaypoints = useMemo(() => {
    if (polygonCoords.length < 3) return [];
    return generateClippedLawnmowerWaypoints(polygonCoords, swathWidthM, scanAngleDeg);
  }, [polygonCoords, swathWidthM, scanAngleDeg]);

  // Live AI Swarm Partition Sectors for selected regional drones (only when >= 3 pins exist)
  const draftSwarmSectors = useMemo(() => {
    if (polygonCoords.length < 3) return [];
    return partitionSwarmSectors(
      polygonCoords,
      swathWidthM,
      scanAngleDeg,
      selectedDroneObjects.map((v) => ({
        vessel_id: v.vessel_id,
        vessel_name: v.vessel_name,
        vessel_color: v.vessel_color,
        drone_role: v.drone_role,
      })),
      swarmMode
    );
  }, [polygonCoords, swathWidthM, scanAngleDeg, selectedDroneObjects, swarmMode]);

  const totalAreaM2 = useMemo(
    () => (polygonCoords.length >= 3 ? computePolygonAreaM2(polygonCoords) : 0),
    [polygonCoords]
  );

  const transitDistanceM = useMemo(() => {
    if (polygonCoords.length === 0) return 0;
    return Math.round(distanceMeters(homeDock, polygonCoords[0]));
  }, [homeDock, polygonCoords]);

  const estimatedRtlThreshold = useMemo(() => {
    return calculateSmartRtlThreshold(transitDistanceM + 220, targetSpeedKnots);
  }, [transitDistanceM, targetSpeedKnots]);

  const handleAskAiStrategy = async () => {
    setLoadingAi(true);
    try {
      const res = await fetch('/api/ai/mission-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region_name: regionName,
          area_m2: totalAreaM2,
          mission_type: missionType,
          swath_width_m: swathWidthM,
          scan_angle_deg: scanAngleDeg,
          drone_count: selectedDroneIds.length || 1,
          selected_drone_ids: selectedDroneIds,
          swarm_mode: swarmMode,
          avg_depth_m: telemetry.depth_m,
          avg_turbidity: telemetry.turbidity_ntu,
        }),
      });
      const data = await res.json();
      setAiStrategyText(data.strategy || '');
      setAiModelUsed(data.model_used || 'BlueCarbonX AI');
    } catch {
      setAiStrategyText(
        `Sürü (${selectedDroneIds.length || 1} katamaran) için ${scanAngleDeg}° açılı Ray-Casting kırpılmış tarama ve %15 akıllı batarya RTL protokolü önerildi.`
      );
    } finally {
      setLoadingAi(false);
    }
  };

  const handleDeployMission = async () => {
    if (polygonCoords.length < 3) {
      setWarningBanner('Görevi başlatmak için haritada en az 3 pin noktası (poligon) bulunmalıdır.');
      return;
    }
    if (selectedDroneIds.length === 0) {
      setWarningBanner(`Görevi başlatmak için ${regionName} filosundan en az 1 araç seçmelisiniz.`);
      return;
    }
    if (customDockPending) {
      setPinningSubMode('SET_DOCK');
      setWarningBanner(
        'Yeni bir görev alanı pinlediniz! Görevi başlatmadan önce lütfen haritaya tıklayarak "⚓ Başlangıç Kıyı İskelesi (Home Dock)" noktasını seçin.'
      );
      return;
    }

    setSavingMission(true);
    setWarningBanner('');
    try {
      const res = await fetch('/api/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          region_name: regionName,
          mission_type: missionType,
          home_dock: homeDock,
          polygon_coords: polygonCoords,
          swath_width_m: swathWidthM,
          scan_angle_deg: scanAngleDeg,
          drone_count: selectedDroneIds.length,
          selected_drone_ids: selectedDroneIds,
          swarm_mode: swarmMode,
          target_speed_knots: targetSpeedKnots,
          turn_radius_m: 4.0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWarningBanner(
          data.error || 'Bölgesel filo kilidi nedeniyle görev başlatılamadı.'
        );
        return;
      }
      if (Array.isArray(data.regions)) {
        setLocalRegions(data.regions);
      }
      if (onRefreshRegions) await onRefreshRegions();
      if (onRefreshFleet) await onRefreshFleet();
      if (data.mission) {
        onMissionCreated(data.mission);
        setStatusBanner(
          `Görev başlatıldı! ${regionName} filosundan seçilen ${selectedDroneIds.join(', ')} (${selectedDroneIds.length} katamaran) seçilen Kıyı İskelesinden (${homeDock[0].toFixed(4)}°N, ${homeDock[1].toFixed(4)}°E) yeni görev alanına intikale çıktı.`
        );
        setTimeout(() => setStatusBanner(''), 6000);
      }
    } finally {
      setSavingMission(false);
    }
  };

  return (
    <div className="space-y-4">
      {statusBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-mono flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner('')}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {warningBanner && (
        <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-mono flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{warningBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setWarningBanner('')}
            className="text-amber-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* + YENİ BÖLGE / FİLO HANGARI OLUŞTUR PANELİ (PRD v2.7 Section 3 — 5., 6., 7. Sınırsız Filo) */}
      {showNewRegionPanel && (
        <div className="bg-slate-900/95 border-2 border-emerald-500/50 rounded-2xl p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-emerald-400" />
                <span>+ Yeni Bölge / Filo Hangarı Oluştur (5., 6., 7. ... N. Filo)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Yeni bir bölge/filo tanımlayın; haritada seçtiğiniz Başlangıç Kıyı İskelesi ve görev alanı ile veri tabanına kaydedilsin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewRegionPanel(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleCreateNewRegion} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-mono text-slate-300 mb-1">
                Yeni Bölge / Filo Adı *
              </label>
              <input
                type="text"
                required
                value={newRegionTitleInput}
                onChange={(e) => setNewRegionTitleInput(e.target.value)}
                placeholder="Örn: Muğla Bodrum veya İzmir Çeşme"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-300 mb-1">
                Kıyı İskelesi (Home Dock) Etiketi
              </label>
              <input
                type="text"
                value={newRegionDockLabelInput}
                onChange={(e) => setNewRegionDockLabelInput(e.target.value)}
                placeholder="Örn: Bodrum Yalıkavak Kıyı İskelesi"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={creatingRegion}
                className="w-full py-2 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{creatingRegion ? 'Oluşturuluyor...' : 'Yeni Filo Bölgesini Kaydet'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* + YENİ GÖREV EKLE / KAYDET MODAL / PANEL (PRD v2.5 & v2.7) */}
      {showCreateModal && (
        <div className="bg-slate-900/95 border-2 border-cyan-500/50 rounded-2xl p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                <span>Yeni Özel Görev, Harita Alanı &amp; Başlangıç Kıyı İskelesi Kaydet</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Mevcut bir filoyu seçebilir veya yeni bir 5., 6., 7. filo adı yazarak pinlediğiniz alanı ve kıyı iskelesini kaydedebilirsiniz.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveNewMissionModal} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1">
                  1. Görev Adı (Zorunlu)
                </label>
                <input
                  type="text"
                  required
                  value={newMissionTitle}
                  onChange={(e) => setNewMissionTitle(e.target.value)}
                  placeholder="Örn: Bodrum Koyu Posidonia Restorasyonu #1"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-mono text-slate-300">
                    2. Bölge ve Bağlı Filo Hangarı
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCreatingCustomRegionInModal((p) => !p)}
                    className="text-[10px] font-mono text-cyan-400 hover:underline cursor-pointer"
                  >
                    {isCreatingCustomRegionInModal ? 'Listeden Seç' : '+ Yeni Filo Adı Yaz'}
                  </button>
                </div>

                {isCreatingCustomRegionInModal ? (
                  <input
                    type="text"
                    required
                    value={customRegionNameInput}
                    onChange={(e) => {
                      setCustomRegionNameInput(e.target.value);
                      setRegionName(e.target.value);
                    }}
                    placeholder="Yeni Bölge / Filo Adı (Örn: Muğla Bodrum)"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-cyan-500/60 text-xs text-white"
                  />
                ) : (
                  <select
                    value={newMissionRegion}
                    onChange={(e) => {
                      const regName = e.target.value;
                      setNewMissionRegion(regName);
                      const found = activeRegions.find((r) => r.name === regName);
                      if (found) {
                        handleSelectRegion(found);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    {activeRegions.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name} (⚓ {r.home_dock[0].toFixed(4)}°N, {r.home_dock[1].toFixed(4)}°E)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1">
                  3. Görev Operasyon Tipi
                </label>
                <select
                  value={newMissionType}
                  onChange={(e) => setNewMissionType(e.target.value as MissionType)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="ai_seeding">Akıllı Mikro-Tohumlama + Tarama</option>
                  <option value="scan_water">Su Kalitesi &amp; Çoklu-Sensör Analizi</option>
                  <option value="scan_only">Sadece Akustik &amp; Görsel Çayır Taraması</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1">
                  4. Tarama Yönü / Açısı ({newMissionAngle}°)
                </label>
                <div className="flex items-center gap-1.5">
                  {[0, 90, 45, 135].map((deg) => (
                    <button
                      type="button"
                      key={deg}
                      onClick={() => {
                        setNewMissionAngle(deg);
                        setScanAngleDeg(deg);
                      }}
                      className={`px-2 py-1.5 rounded border text-[11px] font-mono cursor-pointer ${
                        newMissionAngle === deg
                          ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-300'
                          : 'bg-slate-950 text-slate-300 border-slate-800'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={newMissionAngle}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setNewMissionAngle(val);
                      setScanAngleDeg(val);
                    }}
                    className="w-16 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1">
                  5. Şerit Genişliği (m): {newMissionSwath}m
                </label>
                <input
                  type="range"
                  min={15}
                  max={55}
                  step={2}
                  value={newMissionSwath}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setNewMissionSwath(val);
                    setSwathWidthM(val);
                  }}
                  className="w-full accent-emerald-400 cursor-pointer mt-1.5"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1">
                  Otonom Seyir Hızı (knot): {newMissionSpeed.toFixed(1)} kn
                </label>
                <input
                  type="range"
                  min={1.0}
                  max={4.5}
                  step={0.2}
                  value={newMissionSpeed}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setNewMissionSpeed(val);
                    setTargetSpeedKnots(val);
                  }}
                  className="w-full accent-cyan-400 cursor-pointer mt-1.5"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-mono text-slate-300 flex flex-wrap items-center gap-3">
                <span>
                  📍 Poligon Pin Sayısı: <strong className="text-cyan-300">{polygonCoords.length} Pin</strong>
                </span>
                <span>
                  ⚓ Başlangıç Kıyı İskelesi:{' '}
                  <strong className="text-amber-300">
                    {homeDock[0].toFixed(5)}°N, {homeDock[1].toFixed(5)}°E
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setPinningSubMode('SET_DOCK')}
                  className="px-2 py-1 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[10px] font-bold cursor-pointer"
                >
                  ⚓ Haritadan Kıyı İskelesi Seç
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-300 cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={savingTemplate}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingTemplate ? 'Kaydediliyor...' : '💾 Görevi ve Alanı Kaydet'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Configuration Column (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. Dynamic Unlimited Fleet Regions & Saved Missions */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <Compass className="w-4 h-4" />
                1. Dinamik Bölge Filoları ({activeRegions.length}) &amp; Kayıtlı Görevler
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowNewRegionPanel((p) => !p)}
                  className="px-2 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                  <span>+ Yeni Bölge / Filo</span>
                </button>
                <button
                  type="button"
                  onClick={handleQuickSaveCurrentMission}
                  disabled={savingTemplate}
                  className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                  title="Pinlediğiniz alanı ve seçtiğiniz Kıyı İskelesini doğrudan kaydedin"
                >
                  <Save className="w-3 h-3" />
                  <span>💾 Görevi ve Alanı Kaydet</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMissionTitle(`${regionName} — Özel Restorasyon Görevi`);
                    setNewMissionRegion(regionName);
                    setNewMissionType(missionType);
                    setNewMissionAngle(scanAngleDeg);
                    setNewMissionSwath(swathWidthM);
                    setNewMissionSpeed(targetSpeedKnots);
                    setShowCreateModal((prev) => !prev);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>+ Yeni Görev Ekle</span>
                </button>
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-400">
              A) Aktif Bölge / Filo Hangarları ({activeRegions.length} Filo — Sınırsız Eklenebilir):
            </div>
            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {activeRegions.map((reg, idx) => {
                const isSelected =
                  (selectedRegionKey === reg.key || regionName === reg.name) &&
                  !selectedSavedMissionId;
                const isCustomRegion = idx >= 4;
                return (
                  <div
                    key={reg.id}
                    onClick={() => handleSelectRegion(reg)}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-start justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        #{idx + 1} {reg.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                        ⚓ İskele: {reg.home_dock[0].toFixed(4)}N, {reg.home_dock[1].toFixed(4)}E
                      </div>
                    </div>
                    {isCustomRegion && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteRegion(reg, e)}
                        className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 shrink-0 cursor-pointer"
                        title="Bu özel bölgeyi sil"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Saved Missions List from SQLite */}
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-emerald-300 flex items-center gap-1">
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  B) Kayıtlı Görevler ({savedMissions.length} Adet)
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  Tıklayarak yükleyin veya silin
                </span>
              </div>

              {savedMissions.length === 0 ? (
                <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80 text-[11px] text-slate-400 font-mono">
                  Henüz özel kayıtlı görev yok. Haritada yeni alan pinleyip ve Başlangıç Kıyı İskelesi seçip &quot;💾 Görevi ve Alanı Kaydet&quot; butonuyla kaydedebilirsiniz.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {savedMissions.map((sm) => {
                    const isSelected = selectedSavedMissionId === sm.id;
                    return (
                      <div
                        key={sm.id}
                        onClick={() => handleSelectSavedMission(sm)}
                        className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate flex items-center gap-1.5">
                            <span className="text-emerald-400 font-mono text-[10px]">
                              [{sm.id}]
                            </span>
                            <span className="truncate">{sm.name}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="text-cyan-300">{sm.region_label}</span>
                            <span>
                              • ⚓ {sm.dock_coords?.[0]?.toFixed(4)}N, {sm.dock_coords?.[1]?.toFixed(4)}E
                            </span>
                            <span>• {sm.polygon_coords?.length || 0} Pin</span>
                            <span>• {sm.scan_angle}°</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSavedMission(sm.id, e)}
                          className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-[10px] font-mono flex items-center gap-1 shrink-0 cursor-pointer"
                          title="Kayıtlı görevi sil"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Sil</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Görev Başlığı</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Operasyon Modu</label>
                <select
                  value={missionType}
                  onChange={(e) => setMissionType(e.target.value as MissionType)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="ai_seeding">Akıllı Mikro-Tohumlama + Tarama</option>
                  <option value="scan_water">Su Kalitesi &amp; Çoklu-Sensör Analizi</option>
                  <option value="scan_only">Sadece Akustik &amp; Görsel Çayır Taraması</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Scan Pattern Direction & Angle Selector */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <RotateCw className="w-4 h-4" />
                2. Tarama Deseni Yönü &amp; Ray-Casting Çokgen Kırpma
              </h3>
              <span className="text-xs font-mono text-emerald-300 font-bold">
                {scanAngleDeg}° Açı
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {[
                { label: '↔ Yatay (0°)', deg: 0 },
                { label: '↕ Dikey (90°)', deg: 90 },
                { label: '⤡ Çapraz (45°)', deg: 45 },
                { label: '⤢ Ters Çapraz (135°)', deg: 135 },
              ].map((btn) => (
                <button
                  type="button"
                  key={btn.deg}
                  onClick={() => setScanAngleDeg(btn.deg)}
                  className={`py-2 px-2 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                    scanAngleDeg === btn.deg
                      ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-300'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                  <span>Serbest Tarama Açısı (0°–180°)</span>
                  <span className="text-cyan-300">{scanAngleDeg}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={180}
                  step={5}
                  value={scanAngleDeg}
                  onChange={(e) => setScanAngleDeg(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                  <span>Koridor Genişliği (Swath)</span>
                  <span className="text-emerald-300">{swathWidthM} m</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={55}
                  step={2}
                  value={swathWidthM}
                  onChange={(e) => setSwathWidthM(Number(e.target.value))}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* 3. Multi-Drone Swarm & Strict Regional Fleet Lock (PRD v2.5 & v2.7) */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-purple-400" />
                3. Sürü (Swarm) Araç Seçimi &amp; Bölgesel Filo Kilidi
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-purple-300">
                  {selectedDroneIds.length} / {regionalFleet.length} Bölge Aracı Seçili
                </span>
                {onNavigateToFleetAdmin && (
                  <button
                    type="button"
                    onClick={onNavigateToFleetAdmin}
                    className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono font-bold cursor-pointer"
                  >
                    + Yeni Drone Ekle
                  </button>
                )}
              </div>
            </div>

            {/* Active Regional Fleet (Selectable) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-mono text-emerald-300 font-semibold">
                  ✅ {regionName} Filosundaki Seçilebilir Araçlar ({regionalFleet.length} Araç):
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={selectAllRegionalDrones}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-cyan-300 border border-slate-700 cursor-pointer"
                  >
                    Bölge Filosunu Seç
                  </button>
                  <button
                    type="button"
                    onClick={clearDroneSelection}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 border border-slate-700 cursor-pointer"
                  >
                    Seçimi Temizle
                  </button>
                </div>
              </div>

              {regionalFleet.length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-200 text-xs font-mono space-y-2">
                  <div>
                    Bu bölgenin ({regionName}) hangarında henüz kayıtlı drone bulunmuyor. Lütfen Yönetici &amp; Filo sekmesinden bu bölgeye yeni bir katamaran ekleyin.
                  </div>
                  {onNavigateToFleetAdmin && (
                    <button
                      type="button"
                      onClick={onNavigateToFleetAdmin}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] cursor-pointer"
                    >
                      + Bu Bölge Filosuna Yeni Drone Ekle
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {regionalFleet.map((v) => {
                    const isChecked = selectedDroneIds.includes(v.vessel_id);
                    const batPct = Math.max(0, Math.min(100, Number(v.battery_pct) || 0));
                    return (
                      <button
                        type="button"
                        key={v.vessel_id}
                        onClick={() => toggleDroneSelection(v)}
                        aria-pressed={isChecked}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs font-mono flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-purple-500/20 border-purple-400 text-white shadow-sm'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-[10px] font-bold ${
                              isChecked
                                ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                                : 'bg-slate-900 border-slate-700 text-transparent'
                            }`}
                          >
                            ✓
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: v.vessel_color || '#00B4D8' }}
                          />
                          <div className="truncate">
                            <div className="font-bold text-[11px] text-white truncate">
                              {v.vessel_id}
                            </div>
                            <div className="text-[10px] text-emerald-300 truncate">
                              {v.current_region} Filosu
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] text-emerald-400 shrink-0">
                          %{batPct.toFixed(0)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {regionalFleet.length > 0 && selectedDroneIds.length === 0 && (
                <div className="text-[11px] font-mono text-amber-300">
                  Görevi başlatmak için {regionName} filosundan en az 1 araç seçin. İşareti kaldırılan bölge araçları kendi hangarında boşta (0.0 kn) bekler.
                </div>
              )}
            </div>

            {/* Locked Other-Region Fleet (Strictly Unselectable — Hangar Idle 0.0 kn) */}
            {otherRegionFleet.length > 0 && (
              <div className="pt-2.5 border-t border-slate-800 space-y-2">
                <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    🔒 Diğer Bölge Filolarındaki Araçlar (Bu Bölge Görevinde Seçilemez — Kendi Hangarlarında Beklemede)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {otherRegionFleet.map((v) => {
                    const isIdleInHangar =
                      v.operational_phase === 'docked' ||
                      v.drone_status === 'HANGAR_IDLE' ||
                      v.speed_knots === 0;
                    return (
                      <div
                        key={v.vessel_id}
                        onClick={() => toggleDroneSelection(v)}
                        title={`${v.vessel_id} aracı ${v.current_region} filosuna kayıtlıdır; ${regionName} görevinde seçilemez.`}
                        className="w-full p-2 rounded-lg border border-slate-800/80 bg-slate-950/60 opacity-60 cursor-not-allowed flex items-center justify-between gap-2 text-xs font-mono select-none"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-4 h-4 rounded bg-slate-900 border border-slate-700 flex items-center justify-center shrink-0 text-[10px] text-amber-400">
                            🔒
                          </span>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: v.vessel_color || '#64748b' }}
                          />
                          <div className="truncate">
                            <span className="font-bold text-slate-300">{v.vessel_id}</span>
                            <span className="text-slate-500">
                              {' '}
                              • {v.current_region} Filosu
                            </span>
                          </div>
                        </div>

                        <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 shrink-0">
                          {isIdleInHangar
                            ? '🏠 Kendi Hangarında Boşta (0.0 kn)'
                            : `🌊 Kendi Bölgesinde Görevde (${v.speed_knots.toFixed(1)} kn)`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedDroneIds.length > 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSwarmMode('ai_partition')}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                    swarmMode === 'ai_partition'
                      ? 'bg-purple-500/20 border-purple-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="text-xs font-bold">Mod A — AI Otonom Alan Bölüşümü</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Poligonu seçili {selectedDroneIds.length} katamaran arasında eşit alt sektörlere böler.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSwarmMode('multi_role')}
                  className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                    swarmMode === 'multi_role'
                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="text-xs font-bold">Mod B — Çoklu Rol (Scout + Seeder)</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Öncü hızlı tarama yaparken arkadaki dronlar mikro-tohumlama yapar.
                  </div>
                </button>
              </div>
            )}

            {/* Home Dock & Smart 15% RTL Preview */}
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-3 gap-2 text-[11px] font-mono">
              <div>
                <div className="text-slate-500 flex items-center gap-1">
                  <Anchor className="w-3 h-3 text-amber-400" /> KIYI İSKELESİ
                </div>
                <div className="text-amber-300 font-bold mt-0.5">
                  {homeDock[0].toFixed(4)}N, {homeDock[1].toFixed(4)}E
                </div>
              </div>
              <div>
                <div className="text-slate-500">İNTİKAL MESAFESİ</div>
                <div className="text-cyan-300 font-bold mt-0.5">{transitDistanceM} metre</div>
              </div>
              <div>
                <div className="text-slate-500">AKILLI %15 RTL TETİK</div>
                <div className="text-amber-300 font-bold mt-0.5">
                  %{estimatedRtlThreshold.toFixed(1)} Şarj
                </div>
              </div>
            </div>
          </div>

          {/* 4. Interactive Zero-to-N Polygon Pinning & Home Dock Editor (PRD v2.7 Section 4 & 5) */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-200">
                  4. Sıfırdan Pinleme &amp; Kıyı İskelesi Seçimi ({polygonCoords.length} Pin)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Tüm pinleri silip istediğiniz deniz alanında sıfırdan Pin 1 &rarr; Pin 2 &rarr; Pin 3... ekleyebilir ve Başlangıç Kıyı İskelesini seçebilirsiniz.
                </p>
              </div>
            </div>

            {/* Pinning & Home Dock Mode Controls */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPinningSubMode('ADD_PINS')}
                className={`p-2 rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  pinningSubMode === 'ADD_PINS'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-md shadow-cyan-500/20'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>📍 1. Alan Pinlerini Seç/Ekle</span>
              </button>

              <button
                type="button"
                onClick={() => setPinningSubMode('SET_DOCK')}
                className={`p-2 rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  pinningSubMode === 'SET_DOCK'
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-md shadow-amber-500/20'
                    : 'bg-slate-950 text-amber-300 border-amber-500/40 hover:border-amber-400'
                }`}
              >
                <Anchor className="w-3.5 h-3.5" />
                <span>⚓ 2. Kıyı İskelesi Seç</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleClearAllPins}
                className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>🗑️ Tüm Pinleri Kaldır (Alanı Sıfırla)</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleUndoLastPin}
                  disabled={polygonCoords.length === 0}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>↩ Son Pini Geri Al</span>
                </button>

                {polygonCoords.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => handleInsertIntermediateVertex(0)}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Araya Köşe
                  </button>
                )}
              </div>
            </div>

            {customDockPending && (
              <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[11px] font-mono text-amber-200 flex items-center justify-between gap-2">
                <span>
                  ⚓ Yeni alan için Başlangıç Kıyı İskelesi seçilmedi. Pinleri ekledikten sonra haritadan kıyı iskelesini seçin:
                </span>
                <button
                  type="button"
                  onClick={() => setPinningSubMode('SET_DOCK')}
                  className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-bold shrink-0 cursor-pointer"
                >
                  ⚓ Şimdi İskele Seç
                </button>
              </div>
            )}

            {polygonCoords.length === 0 ? (
              <div className="p-3 rounded-lg bg-slate-950 border border-dashed border-cyan-500/50 text-xs font-mono text-cyan-300">
                📍 Harita temizlendi (0 Pin). Sağdaki haritada istediğiniz deniz alanına gidip tıklayarak <strong>Pin 1 &rarr; Pin 2 &rarr; Pin 3 &rarr; Pin 4...</strong> noktalarını tek tek ekleyin.
              </div>
            ) : (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {polygonCoords.map((pt, idx) => (
                  <div
                    key={idx}
                    className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono"
                  >
                    <span className="text-slate-300">
                      <strong className="text-cyan-400">Pin #{idx + 1}</strong> —{' '}
                      {pt[0].toFixed(5)}°N, {pt[1].toFixed(5)}°E
                    </span>
                    <div className="flex items-center gap-1.5">
                      {polygonCoords.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => handleInsertIntermediateVertex(idx)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-cyan-500/20 text-[10px] text-cyan-300 flex items-center gap-0.5 cursor-pointer"
                          title="Bu köşeden sonraki kenarın ortasına içbükey köşe ekle"
                        >
                          <CornerDownRight className="w-3 h-3" /> Araya Ekle
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveVertex(idx)}
                        className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                        title="Bu pini kaldır"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Action Buttons: Save Mission + Area, AI Strategy & Launch Swarm Mission */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={handleQuickSaveCurrentMission}
                disabled={savingTemplate || polygonCoords.length < 3}
                className="py-2.5 px-3 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 disabled:opacity-40 border border-cyan-400/50 text-cyan-200 text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4 text-cyan-300" />
                <span>💾 Görevi &amp; Alanı Kaydet</span>
              </button>

              <button
                type="button"
                onClick={handleAskAiStrategy}
                disabled={loadingAi}
                className="py-2.5 px-3 rounded-lg bg-purple-600/25 hover:bg-purple-600/35 border border-purple-500/40 text-purple-200 text-xs font-mono font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-purple-300" />
                {loadingAi ? 'Hesaplıyor...' : 'AI Sürü Stratejisi'}
              </button>

              <button
                type="button"
                onClick={handleDeployMission}
                disabled={
                  savingMission ||
                  selectedDroneIds.length === 0 ||
                  polygonCoords.length < 3
                }
                className="py-2.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-mono font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {savingMission
                  ? 'Başlatılıyor...'
                  : `Görevi Başlat (${selectedDroneIds.length} Drone)`}
              </button>
            </div>

            {aiStrategyText && (
              <div className="p-3 rounded-lg bg-slate-950 border border-purple-500/30 text-xs text-slate-200 space-y-1">
                <div className="text-[10px] font-mono text-purple-300 uppercase">
                  BlueCarbonX Otonom Sürü Stratejisi ({aiModelUsed || 'BlueCarbonX AI'})
                </div>
                <p className="leading-relaxed text-slate-300">{aiStrategyText}</p>
              </div>
            )}
          </div>
        </div>

        {/* Right Interactive Map Column (7 cols) */}
        <div className="lg:col-span-7 flex flex-col space-y-3">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden flex-1 min-h-[600px] flex flex-col">
            {/* Map Top Pinning & Home Dock Toolbar (PRD v2.7 Section 4 & 5) */}
            <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono text-slate-200 flex items-center gap-2">
                  <strong className="text-cyan-400">
                    CANLI HARİTA PİNLEME &amp; KIYI İSKELESİ SEÇİM ARACI
                  </strong>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      pinningSubMode === 'SET_DOCK'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    }`}
                  >
                    {pinningSubMode === 'SET_DOCK'
                      ? 'AKTİF MOD: ⚓ HARİTAYA TIKLAYARAK KIYI İSKELESİ SEÇİN'
                      : `AKTİF MOD: 📍 HARİTAYA TIKLAYARAK PİN EKLEYİN (${polygonCoords.length} Pin)`}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-slate-400">
                    Filo: <strong className="text-cyan-300">{regionName}</strong>
                  </span>
                  <span className="text-slate-400">
                    Alan:{' '}
                    <strong className="text-white">
                      {totalAreaM2.toLocaleString('tr-TR')} m²
                    </strong>
                  </span>
                  <span className="text-slate-400">
                    Waypoint:{' '}
                    <strong className="text-emerald-400">
                      {clippedWaypoints.length} nokta
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPinningSubMode('ADD_PINS')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer border ${
                    pinningSubMode === 'ADD_PINS'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-400'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>📍 1. Görev Alanı Pinlerini Seç / Ekle</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPinningSubMode('SET_DOCK')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer border ${
                    pinningSubMode === 'SET_DOCK'
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900 text-amber-300 border-amber-500/40 hover:border-amber-400'
                  }`}
                >
                  <Anchor className="w-3.5 h-3.5" />
                  <span>⚓ 2. Başlangıç Kıyı İskelesi (Home Dock) Seç</span>
                </button>

                <button
                  type="button"
                  onClick={handleUndoLastPin}
                  disabled={polygonCoords.length === 0}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-300 border border-slate-700 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>↩ Son Pini Geri Al</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearAllPins}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>🗑️ Tüm Pinleri Kaldır (Alanı Sıfırla)</span>
                </button>

                <button
                  type="button"
                  onClick={handleQuickSaveCurrentMission}
                  disabled={savingTemplate || polygonCoords.length < 3}
                  className="ml-auto px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>💾 Görevi ve Alanı Kaydet</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-[520px]">
              <MarineMap
                mode="mission_planner"
                telemetry={telemetry}
                fleet={fleet}
                missions={missions}
                seedingEvents={seedingEvents}
                draftPolygon={polygonCoords}
                draftWaypoints={clippedWaypoints}
                draftHomeDock={homeDock}
                draftSwarmSectors={draftSwarmSectors}
                pinningSubMode={pinningSubMode}
                onMapClickPoint={handleMapClickPoint}
                onSetHomeDock={handleSetHomeDockFromMap}
                onUpdatePolygonVertex={handleUpdatePolygonVertex}
                onDeletePolygonVertex={handleRemoveVertex}
                focusCoords={focusCoords}
                focusZoom={focusZoom}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
