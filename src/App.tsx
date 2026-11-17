import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Activity,
  Compass,
  Sliders,
  BarChart3,
  Sun,
  Moon,
  Lock,
  LogOut,
  ArrowUpRight,
  ArrowDownRight,
  BatteryCharging,
  Radio,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Waves,
  Anchor,
  Ship,
  X,
  KeyRound,
} from 'lucide-react';
import {
  User,
  AdminUserRecord,
  TelemetryLog,
  Mission,
  SeedingEvent,
  StoredDocument,
  PublicSummary,
  TelemetryMetricKey,
  SwarmCommMessage,
  RegionRecord,
} from './types';
import { MarineMap } from './components/MarineMap';
import { UnderwaterCameraFeed, clampPercentage } from './components/UnderwaterCameraFeed';
import { TeleOperationPanel } from './components/TeleOperationPanel';
import { MissionPlannerModule } from './components/MissionPlannerModule';
import { ComparisonExportModule } from './components/ComparisonExportModule';
import { FleetAdminModule } from './components/FleetAdminModule';
import { TickerChartModal, TELEMETRY_METRICS_META } from './components/TickerChartModal';
import { BlueCarbonXLogo } from './components/BlueCarbonXLogo';

const FALLBACK_TELEMETRY: TelemetryLog = {
  timestamp: new Date().toISOString(),
  mission_id: 'MSN-12',
  vessel_id: 'BCX-CAT-01',
  vessel_name: 'BCX-CAT-01 (Öncü Sürü Lideri)',
  vessel_color: '#FF6B00',
  drone_role: 'balanced',
  lat: 36.8554,
  lon: 30.6368,
  home_lat: 36.8585,
  home_lon: 30.6335,
  distance_to_shore_m: 455,
  rtl_trigger_battery_pct: 22.1,
  battery_swap_required: false,
  operational_phase: 'active_scan',
  heading: 88,
  depth_m: 6.8,
  ph: 8.14,
  dissolved_o2_mgl: 7.65,
  temp_c: 22.3,
  turbidity_ntu: 1.75,
  seagrass_density_index: 76.4,
  battery_pct: 84.2,
  solar_watt: 215,
  npu_usage_pct: 68,
  rssi_dbm: -55,
  speed_knots: 2.2,
  port_rpm: 1160,
  starboard_rpm: 1160,
  control_mode: 'auto',
  capsules_remaining: 158,
  jam_sensor_ok: true,
  edge_buffer_queued: 0,
  geofence_warning: false,
  shallow_warning: false,
  stage: 'seeding',
  progress_pct: 68,
};

export default function App() {
  // PRD v2.0 Section 2.1: Opens directly into 100% Public Portal
  const [viewMode, setViewMode] = useState<'public' | 'admin'>('public');
  const [adminTab, setAdminTab] = useState<
    'monitoring' | 'mission_planner' | 'manual_control' | 'fleet_admin' | 'comparison'
  >('monitoring');
  const [daylightMode, setDaylightMode] = useState<boolean>(false);

  // Stealth Corporate Login Modal state (PRD v2.4 Section 3 — Always empty inputs)
  const [showStealthAuthModal, setShowStealthAuthModal] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authOtp, setAuthOtp] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');

  const openStealthAuthModal = useCallback(() => {
    setAuthEmail('');
    setAuthPassword('');
    setAuthOtp('');
    setAuthError('');
    setShowStealthAuthModal(true);
  }, []);

  // PRD v2.2 Section 1: Persistent & Locked Selected Drone State (Never reset by background polling)
  const initialSavedVessel = (() => {
    try {
      return localStorage.getItem('bcx_selected_drone_id') || 'BCX-CAT-01';
    } catch {
      return 'BCX-CAT-01';
    }
  })();

  const [activeVesselId, setActiveVesselId] = useState<string>(initialSavedVessel);
  const selectedDroneIdRef = useRef<string>(initialSavedVessel);

  const [telemetry, setTelemetry] = useState<TelemetryLog>(FALLBACK_TELEMETRY);
  const [fleet, setFleet] = useState<TelemetryLog[]>([FALLBACK_TELEMETRY]);
  const [telemetryHistory, setTelemetryHistory] = useState<TelemetryLog[]>([
    FALLBACK_TELEMETRY,
  ]);
  const [fleetHistory, setFleetHistory] = useState<Record<string, TelemetryLog[]>>({
    'BCX-CAT-01': [FALLBACK_TELEMETRY],
  });
  const [swarmMessages, setSwarmMessages] = useState<SwarmCommMessage[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [regions, setRegions] = useState<RegionRecord[]>([]);
  const [seedingEvents, setSeedingEvents] = useState<SeedingEvent[]>([]);
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [publicSummary, setPublicSummary] = useState<PublicSummary | null>(null);

  // PRD v2.0 Section 2.3: Active Ticker Chart Modal Metric Key
  const [activeTickerMetric, setActiveTickerMetric] =
    useState<TelemetryMetricKey | null>(null);

  // PRD v2.2 Section 2: Hide map floating controls whenever any modal is open
  useEffect(() => {
    const anyModalOpen = Boolean(showStealthAuthModal || activeTickerMetric);
    document.body.classList.toggle('bcx-modal-open', anyModalOpen);
    return () => {
      document.body.classList.remove('bcx-modal-open');
    };
  }, [showStealthAuthModal, activeTickerMetric]);

  // AI Ecological Summary state
  const [aiEcologicalText, setAiEcologicalText] = useState<string>('');
  const [aiEcologicalModel, setAiEcologicalModel] = useState<string>('');
  const [loadingAiEco, setLoadingAiEco] = useState<boolean>(false);

  // Keyboard Shortcut Ctrl + Shift + L for Corporate Admin Modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault();
        if (user) {
          setViewMode((v) => (v === 'admin' ? 'public' : 'admin'));
        } else {
          openStealthAuthModal();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, openStealthAuthModal]);

  // Helper that updates fleet state while strictly locking telemetry to selectedDroneIdRef.current
  const applyFleetUpdate = useCallback(
    (
      primary?: TelemetryLog,
      incomingFleet?: TelemetryLog[],
      incomingMsgs?: SwarmCommMessage[]
    ) => {
      const lockedId = selectedDroneIdRef.current;

      if (incomingFleet && incomingFleet.length > 0) {
        setFleet(incomingFleet);
        setFleetHistory((prev) => {
          const next = { ...prev };
          incomingFleet.forEach((v) => {
            const arr = next[v.vessel_id] ? [...next[v.vessel_id], v] : [v];
            next[v.vessel_id] = arr.slice(-300);
          });
          return next;
        });

        const matchedVessel =
          incomingFleet.find((v) => v.vessel_id === lockedId) ||
          (primary && primary.vessel_id === lockedId ? primary : incomingFleet[0]);

        if (matchedVessel) {
          setTelemetry(matchedVessel);
          setTelemetryHistory((prev) => [...prev.slice(-299), matchedVessel]);
        }
      } else if (primary && primary.vessel_id === lockedId) {
        setTelemetry(primary);
        setTelemetryHistory((prev) => [...prev.slice(-299), primary]);
      }

      if (incomingMsgs && incomingMsgs.length > 0) {
        setSwarmMessages(incomingMsgs);
      }
    },
    []
  );

  const refreshFleet = useCallback(async () => {
    try {
      const res = await fetch('/api/telemetry/live');
      if (res.ok) {
        const data = await res.json();
        applyFleetUpdate(data.telemetry, data.fleet, data.swarmMessages);
      }
    } catch {
      // ignore
    }
  }, [applyFleetUpdate]);

  const refreshAdmins = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/users');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.admins)) {
          setAdmins(data.admins);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshRegions = useCallback(async () => {
    try {
      const res = await fetch('/api/regions');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.regions)) {
          setRegions(data.regions);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchInitialData = useCallback(async () => {
    try {
      const [pubRes, histRes, msnRes, docsRes, admRes, regRes] = await Promise.all([
        fetch('/api/public/summary'),
        fetch('/api/telemetry/history?limit=120'),
        fetch('/api/missions'),
        fetch('/api/reports'),
        fetch('/api/admin/users'),
        fetch('/api/regions'),
      ]);

      if (pubRes.ok) {
        const pubData: PublicSummary = await pubRes.json();
        setPublicSummary(pubData);
        applyFleetUpdate(
          pubData.latestTelemetry,
          pubData.fleet,
          pubData.swarmMessages
        );
        if (pubData.seedingEvents) setSeedingEvents(pubData.seedingEvents);
      }

      if (histRes.ok) {
        const histData = await histRes.json();
        const logsArray: TelemetryLog[] = Array.isArray(histData)
          ? histData
          : histData.logs || [];
        if (logsArray.length > 0) {
          setTelemetryHistory(logsArray);
          const grouped: Record<string, TelemetryLog[]> = {};
          logsArray.forEach((l: TelemetryLog) => {
            const vId = l.vessel_id || 'BCX-CAT-01';
            if (!grouped[vId]) grouped[vId] = [];
            grouped[vId].push(l);
          });
          setFleetHistory((prev) => ({ ...prev, ...grouped }));
        }
      }

      if (msnRes.ok) {
        const msnData = await msnRes.json();
        const list: Mission[] = Array.isArray(msnData)
          ? msnData
          : msnData.missions || [];
        if (list.length > 0) setMissions(list);
      }

      if (docsRes.ok) {
        const docsData = await docsRes.json();
        const docsList: StoredDocument[] = Array.isArray(docsData)
          ? docsData
          : docsData.documents || [];
        setDocuments(docsList);
      }

      if (admRes.ok) {
        const admData = await admRes.json();
        if (Array.isArray(admData.admins)) setAdmins(admData.admins);
      }

      if (regRes.ok) {
        const regData = await regRes.json();
        if (Array.isArray(regData.regions)) setRegions(regData.regions);
      }
    } catch {
      // ignore initial network hiccup
    }
  }, [applyFleetUpdate]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // WebSocket 1 Hz Live Stream + HTTP Polling Fallback (Never resets selectedDroneIdRef.current)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          const evtName = msg.event || msg.type;
          const payload = msg.payload || msg;

          if (evtName === 'telemetry:tick' || evtName === 'init' || evtName === 'telemetry:init') {
            applyFleetUpdate(
              payload.telemetry || payload.data,
              payload.fleet,
              payload.swarmMessages
            );
          } else if (
            (evtName === 'seeding:created' || evtName === 'seeding:event') &&
            (payload.event || payload.data)
          ) {
            const ev = payload.event || payload.data;
            setSeedingEvents((prev) => [ev, ...prev.slice(0, 49)]);
          } else if (evtName === 'missions:updated' && Array.isArray(payload)) {
            setMissions(payload);
          } else if (evtName === 'regions:updated' && Array.isArray(payload)) {
            setRegions(payload);
          } else if (evtName === 'mission:created' && payload.data) {
            setMissions((prev) => [
              payload.data,
              ...prev.map((m) => ({ ...m, status: 'completed' as const })),
            ]);
          }
        } catch {
          // ignore malformed packet
        }
      };
    } catch {
      // fallback to polling
    }

    fallbackTimer = setInterval(async () => {
      if (ws && ws.readyState === WebSocket.OPEN) return;
      try {
        const res = await fetch('/api/telemetry/live');
        if (res.ok) {
          const data = await res.json();
          applyFleetUpdate(data.telemetry, data.fleet, data.swarmMessages);
        }
      } catch {
        // ignore
      }
    }, 1500);

    return () => {
      if (ws) ws.close();
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }, [applyFleetUpdate]);

  const handleSendCommand = async (
    eventOrType: string,
    payload: Record<string, unknown>
  ) => {
    try {
      const res = await fetch('/api/control/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: eventOrType,
          type: eventOrType,
          payload,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        applyFleetUpdate(data.telemetry, data.fleet, data.swarmMessages);
        if (data.seedingEvent) {
          setSeedingEvents((prev) => [data.seedingEvent, ...prev]);
        }
      }
    } catch {
      // ignore
    }
  };

  // PRD v2.2 Section 1: Explicit user action is the ONLY place that changes selectedDroneIdRef
  const handleSelectVessel = (vesselId: string) => {
    selectedDroneIdRef.current = vesselId;
    setActiveVesselId(vesselId);
    try {
      localStorage.setItem('bcx_selected_drone_id', vesselId);
    } catch {
      // ignore storage quota
    }
    const found = fleet.find((v) => v.vessel_id === vesselId);
    if (found) {
      setTelemetry(found);
    }
    handleSendCommand('control:select_vessel', { vessel_id: vesselId });
  };

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: authEmail.trim(),
          password: authPassword.trim(),
          otp: authOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        setAuthError(data.error || 'Geçersiz kurumsal e-posta, şifre veya 2FA kodu.');
        return;
      }
      setUser(data.user);
      setShowStealthAuthModal(false);
      setAuthEmail('');
      setAuthPassword('');
      setAuthOtp('');
      setViewMode('admin');
    } catch {
      setAuthError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    }
  };

  const handleRequestAiEcoAnalysis = async () => {
    setLoadingAiEco(true);
    try {
      const res = await fetch('/api/ai/ecological-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telemetry,
          mission: missions[0],
        }),
      });
      const data = await res.json();
      setAiEcologicalText(data.analysis || '');
      setAiEcologicalModel(data.model_used || 'BlueCarbonX AI');
    } finally {
      setLoadingAiEco(false);
    }
  };

  const refreshDocuments = async () => {
    try {
      const res = await fetch('/api/reports');
      if (res.ok) {
        const data = await res.json();
        const docsList: StoredDocument[] = Array.isArray(data)
          ? data
          : data.documents || [];
        setDocuments(docsList);
      }
    } catch {
      // ignore
    }
  };

  // Vessels needing battery swap or currently in Smart 15% Battery RTL
  const batteryAlertVessels = useMemo(() => {
    return fleet.filter(
      (v) =>
        v.battery_swap_required ||
        v.operational_phase === 'smart_battery_rtl' ||
        v.operational_phase === 'battery_swap_needed'
    );
  }, [fleet]);

  // Compute previous reading for each metric to show live up/down arrow on the 9 cards
  const previousTelemetry = useMemo(() => {
    const vesselLogs = fleetHistory[activeVesselId] || telemetryHistory;
    if (vesselLogs.length >= 2) {
      return vesselLogs[vesselLogs.length - 2];
    }
    return telemetry;
  }, [fleetHistory, activeVesselId, telemetryHistory, telemetry]);

  const nineTelemetryCards: {
    key: TelemetryMetricKey;
    title: string;
    subtitle: string;
  }[] = [
    { key: 'ph', title: 'Deniz Suyu pH', subtitle: 'Alkalinite & Asidifikasyon' },
    { key: 'dissolved_o2_mgl', title: 'Çözünmüş Oksijen (DO)', subtitle: 'Fotosentetik Üretim' },
    { key: 'temp_c', title: 'Su Sıcaklığı', subtitle: 'Termoklin Biyosensör' },
    { key: 'turbidity_ntu', title: 'Bulanıklık (NTU)', subtitle: 'Işık Geçirgenliği' },
    { key: 'depth_m', title: 'Dip Derinliği (Sonar)', subtitle: 'Fotik Posidonia Zonu' },
    {
      key: 'battery_pct',
      title: 'LiFePO4 Batarya',
      subtitle: `RTL Eşiği: %${clampPercentage(telemetry.rtl_trigger_battery_pct || 18.2).toFixed(1)}`,
    },
    { key: 'solar_watt', title: 'Solar Panel (MPPT)', subtitle: 'Katamaran Üstü Güneş' },
    { key: 'npu_usage_pct', title: 'Gemstone O1 NPU', subtitle: 'YOLOv8 + Sürü AI Yükü' },
    { key: 'rssi_dbm', title: '4G / RF Sinyal (RSSI)', subtitle: 'Çift Hat Telemetri' },
  ];

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        daylightMode
          ? 'bg-slate-50 text-slate-900'
          : 'bg-[#040914] text-slate-100'
      }`}
    >
      {/* PRD v2.3 Section 5 & 8: Clean Compact Single-Row Header + Official Circular Logo */}
      <header
        className={`sticky top-0 z-40 h-16 px-4 lg:px-6 border-b backdrop-blur-md flex items-center justify-between gap-3 ${
          daylightMode
            ? 'bg-white/95 border-slate-200'
            : 'bg-[#050C1A]/90 border-slate-800/80'
        }`}
      >
        {/* Zone 1: Brand Identity with Official Circular Logo */}
        <div className="flex items-center gap-2.5 shrink-0">
          <BlueCarbonXLogo size={36} />
          <span className="font-bold tracking-tight text-base whitespace-nowrap">
            BlueCarbonX
          </span>
        </div>

        {/* Zone 2: Fixed Side-by-Side Navigation Links (Zero Horizontal Scroll) */}
        <nav className="flex items-center gap-1 shrink-0">
          {viewMode === 'public' ? (
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              <span className="px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
                🌊 Mavi Karbon Portalı
              </span>
              {user && (
                <button
                  onClick={() => setViewMode('admin')}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
                >
                  Operasyon Konsoluna Dön →
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {[
                { id: 'monitoring', label: 'Canlı İzleme', icon: Activity },
                { id: 'mission_planner', label: 'Görev Planlama', icon: Compass },
                { id: 'manual_control', label: 'Manuel Kontrol', icon: Sliders },
                { id: 'fleet_admin', label: 'Yönetici & Filo', icon: Ship },
                { id: 'comparison', label: 'Raporlar & Arşiv', icon: BarChart3 },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = adminTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() =>
                      setAdminTab(
                        tab.id as
                          | 'monitoring'
                          | 'mission_planner'
                          | 'manual_control'
                          | 'fleet_admin'
                          | 'comparison'
                      )
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-cyan-500 text-slate-950 font-bold shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* Zone 3: Live Telemetry Badge (Double-Click Stealth Trigger) + Daylight Toggle + Auth Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Double-clicking this badge opens the Corporate Admin Modal */}
          <div
            onDoubleClick={() => {
              if (user) {
                setViewMode((v) => (v === 'admin' ? 'public' : 'admin'));
              } else {
                openStealthAuthModal();
              }
            }}
            title="Canlı Telemetri Bağlantısı Aktif (Yönetici Konsolu için çift tıklayın veya Ctrl+Shift+L)"
            className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-[11px] font-mono text-emerald-400 select-none cursor-pointer whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              {activeVesselId} • {fleet.length} DRONE AKTİF
            </span>
          </div>

          <button
            onClick={() => setDaylightMode((d) => !d)}
            className="p-2 rounded-lg border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white cursor-pointer"
            title={daylightMode ? 'Gece Moduna Geç' : 'Güneş Işığı Moduna Geç'}
          >
            {daylightMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {user && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  setViewMode((v) => (v === 'admin' ? 'public' : 'admin'))
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-cyan-300 border border-slate-700 cursor-pointer whitespace-nowrap"
              >
                {viewMode === 'admin' ? 'Halk Görünümü' : 'Yönetici Konsolu'}
              </button>
              <button
                onClick={() => {
                  setUser(null);
                  setViewMode('public');
                }}
                className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                title="Yönetici Oturumunu Kapat"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* PRD v2.0 Section 2.5.2: Smart 15% Battery Reserve & Swap Banner */}
      {batteryAlertVessels.length > 0 && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-mono text-amber-200">
            <BatteryCharging className="w-5 h-5 text-amber-400 animate-bounce shrink-0" />
            <div>
              <strong className="text-amber-300">
                🔋 BATARYA DEĞİŞİM / AKILLI %15 RTL UYARISI:
              </strong>{' '}
              {batteryAlertVessels.map((v) => (
                <span key={v.vessel_id} className="mr-3">
                  Araç <b>[{v.vessel_id}]</b>{' '}
                  {v.battery_swap_required
                    ? `kıyı iskelesine (%${clampPercentage(v.battery_pct).toFixed(
                        1
                      )} şarj ile) güvenli yanaştı. Göreve devam için batarya değişimi bekleniyor.`
                    : `kıyıya ${v.distance_to_shore_m.toFixed(
                        0
                      )}m mesafeden %15 rezervle dönmek üzere Akıllı RTL moduna geçti (Şarj: %${clampPercentage(
                        v.battery_pct
                      ).toFixed(1)}).`}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {batteryAlertVessels.map((v) => (
              <button
                key={v.vessel_id}
                onClick={() =>
                  handleSendCommand('control:battery_swap', {
                    vessel_id: v.vessel_id,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-bold text-xs cursor-pointer shadow-md"
              >
                🔋 {v.vessel_id}: Batarya Değiştirildi (%100) — Kaldığı Noktadan Devam Et
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-5 space-y-6">
        {viewMode === 'public' ? (
          /* =====================================================================
             100% PUBLIC SEA HEALTH & BLUE CARBON PORTAL (DEFAULT LANDING VIEW)
             ===================================================================== */
          <div className="space-y-6">
            {/* Hero Sea Health Score & Blue Carbon Impact Banner */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 via-[#071529] to-slate-950 border border-cyan-500/25 rounded-2xl p-5 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-cyan-300 bg-cyan-500/10 px-2.5 py-1 rounded border border-cyan-500/20">
                    <Waves className="w-3.5 h-3.5" />
                    CANLI EKOLOJİK DENİZ SAĞLIĞI ENDEKSİ
                  </div>
                  <h1 className="text-2xl lg:text-3xl font-bold text-white tracking-tight">
                    Akdeniz & Ege Mavi Karbon Gözlem Ağı
                  </h1>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Otonom güneş enerjili BlueCarbonX katamaran sürüsü tarafından{' '}
                    <strong>Posidonia oceanica</strong> deniz çayırları gerçek zamanlı taranmakta ve seyrek bölgeler biyo-kapsüllerle tohumlanmaktadır.
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <div className="text-[11px] text-slate-400">Deniz Sağlığı Skoru</div>
                    <div className="text-2xl font-black font-mono text-emerald-400">
                      {publicSummary?.healthScore ?? 88}
                      <span className="text-xs text-slate-400">/100</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Su Berraklığı</div>
                    <div className="text-xs font-bold text-cyan-300 mt-1">
                      {telemetry.turbidity_ntu <= 2.2 ? 'Çok Yüksek' : 'Dengeli'} (
                      {telemetry.turbidity_ntu.toFixed(2)} NTU)
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Oksijen Seviyesi</div>
                    <div className="text-xs font-bold text-emerald-300 mt-1">
                      Optimal ({telemetry.dissolved_o2_mgl.toFixed(2)} mg/L)
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">pH Dengesi</div>
                    <div className="text-xs font-bold text-slate-200 mt-1">
                      İdeal ({telemetry.ph.toFixed(2)} pH)
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Blue Carbon Impact Counters */}
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                  <div className="text-xs text-slate-400">Taranan Deniz Çayırı Alanı</div>
                  <div className="text-2xl font-bold font-mono text-white my-2">
                    {(publicSummary?.totalScannedAreaM2 ?? 62900).toLocaleString('tr-TR')}
                    <span className="text-xs text-cyan-400 ml-1">m²</span>
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400">
                    ● {fleet.length} Otonom Katamaran Aktif
                  </div>
                </div>

                <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                  <div className="text-xs text-slate-400">Bırakılan Biyo-Kapsül Tohum</div>
                  <div className="text-2xl font-bold font-mono text-emerald-400 my-2">
                    {(publicSummary?.totalCapsulesDeployed ?? 312).toLocaleString('tr-TR')}
                    <span className="text-xs text-slate-400 ml-1">adet</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Biyobozunur Posidonia Kapsülü
                  </div>
                </div>

                <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                  <div className="text-xs text-slate-400">Tahmini Mavi Karbon Tutulumu</div>
                  <div className="text-2xl font-bold font-mono text-cyan-300 my-2">
                    {publicSummary?.estimatedCarbonTco2 ?? 54.8}
                    <span className="text-xs text-slate-400 ml-1">tCO₂e/yıl</span>
                  </div>
                  <div className="text-[11px] font-mono text-cyan-400">
                    Yağmur Ormanlarından 35x Hızlı
                  </div>
                </div>

                <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
                  <div className="text-xs text-slate-400">Karasal Ağaç Eşdeğeri</div>
                  <div className="text-2xl font-bold font-mono text-amber-300 my-2">
                    {(publicSummary?.equivalentTreesCount ?? 2490).toLocaleString('tr-TR')}
                    <span className="text-xs text-slate-400 ml-1">Ağaç</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Doğrulanmış ESG Karbon Etkisi
                  </div>
                </div>
              </div>
            </div>

            {/* Public Interactive Map + Live Underwater Observation Feed */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden flex flex-col min-h-[470px]">
                <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      Canlı Mavi Karbon & Otonom Sürü Haritası (Kaş / Göcek / Marmaris)
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Yeşil: Sağlıklı Çayır • Mavi: Yeni Tohumlanan Alan • Turuncu: Risk Altındaki Seyrek Alan
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {fleet.map((v) => {
                      const isSelected = v.vessel_id === activeVesselId;
                      return (
                        <button
                          key={v.vessel_id}
                          onClick={() => handleSelectVessel(v.vessel_id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-all cursor-pointer flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-cyan-500/25 text-white border-cyan-400 font-bold shadow-sm'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: v.vessel_color || '#FF6B00' }}
                          />
                          <span>{v.vessel_id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex-1 min-h-[410px]">
                  <MarineMap
                    mode="public"
                    telemetry={telemetry}
                    fleet={fleet}
                    missions={missions}
                    seedingEvents={seedingEvents}
                    zones={publicSummary?.zones || []}
                    onSelectVessel={handleSelectVessel}
                  />
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4">
                <UnderwaterCameraFeed
                  telemetry={telemetry}
                  recentSeedingEvents={seedingEvents}
                  canControl={false}
                  dualMode={true}
                />
              </div>
            </div>

            {/* Public Before/After Comparison & Open Data Downloads */}
            <ComparisonExportModule
              missions={missions}
              documents={documents}
              isPublicMode={true}
              onRefreshDocuments={refreshDocuments}
            />
          </div>
        ) : (
          /* =====================================================================
             AUTHENTICATED ADMIN & OPERATOR CONSOLE (4 TABS)
             ===================================================================== */
          <div className="space-y-5">
            {adminTab === 'monitoring' && (
              <div className="space-y-5">
                {/* Active Swarm Vessel Switcher & Operational Actions Bar */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono uppercase text-slate-400 mr-1">
                      AKTİF SÜRÜ FİLOSU ({fleet.length} DRONE):
                    </span>
                    {fleet.map((v) => {
                      const active = v.vessel_id === activeVesselId;
                      return (
                        <button
                          key={v.vessel_id}
                          onClick={() => handleSelectVessel(v.vessel_id)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-mono flex items-center gap-2 cursor-pointer transition-all ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-400 text-white font-bold shadow-md'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: v.vessel_color || '#FF6B00' }}
                          />
                          <span>{v.vessel_id}</span>
                          <span className="text-[10px] text-emerald-400">
                            %{clampPercentage(v.battery_pct).toFixed(0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() =>
                        handleSendCommand('control:simulate_low_battery', {
                          vessel_id: telemetry.vessel_id,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-mono flex items-center gap-1.5 cursor-pointer"
                    >
                      <Anchor className="w-3.5 h-3.5" />
                      {telemetry.vessel_id}: %15 Akıllı RTL Başlat
                    </button>

                    <button
                      onClick={handleRequestAiEcoAnalysis}
                      disabled={loadingAiEco}
                      className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-mono flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                      {loadingAiEco ? 'Analiz Ediliyor...' : 'AI Ekolojik Analiz'}
                    </button>
                  </div>
                </div>

                {aiEcologicalText && (
                  <div className="p-4 rounded-xl bg-slate-900/95 border border-purple-500/35 text-xs text-slate-200 space-y-1">
                    <div className="text-[10px] font-mono uppercase text-purple-300">
                      Yapay Zeka Ekolojik Değerlendirme ({aiEcologicalModel || 'BlueCarbonX AI'})
                    </div>
                    <p className="leading-relaxed">{aiEcologicalText}</p>
                  </div>
                )}

                {/* 9 Interactive Telemetry Cards with Top-Right Graph Button */}
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h2 className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                      CANLI SENSÖR &amp; SİSTEM TELEMETRİSİ (9 KART — GRAFİK VE KAYIT TABLOSUNU AÇMAK İÇİN OKA TIKLAYIN)
                    </h2>
                    <span className="text-[11px] font-mono text-slate-400">
                      Seçili Katamaran: <strong className="text-white">{telemetry.vessel_id}</strong> • Kıyıya Uzaklık:{' '}
                      <strong className="text-amber-300">
                        {(telemetry.distance_to_shore_m || 320).toFixed(0)}m
                      </strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {nineTelemetryCards.map(({ key, title, subtitle }) => {
                      const meta = TELEMETRY_METRICS_META[key];
                      const rawVal = Number(telemetry[key]);
                      const currentVal =
                        key === 'battery_pct' || key === 'npu_usage_pct'
                          ? clampPercentage(rawVal)
                          : rawVal;
                      const prevVal = Number(previousTelemetry[key]);
                      const isUp = currentVal >= prevVal;
                      const evalState = meta.evaluateStatus(currentVal);

                      return (
                        <div
                          key={key}
                          onClick={() => setActiveTickerMetric(key)}
                          className="group bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/50 rounded-xl p-4 transition-all cursor-pointer relative overflow-hidden"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 transition-colors">
                                {title}
                              </div>
                              <div className="text-[11px] text-slate-500">{subtitle}</div>
                            </div>

                            {/* Interactive Top-Right Arrow Button */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveTickerMetric(key);
                              }}
                              title="Canlı Sensör Grafiği ve Veri Kayıt Tablosunu Aç"
                              className={`px-2 py-1 rounded-lg border text-xs font-mono flex items-center gap-1 transition-all cursor-pointer ${
                                isUp
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 group-hover:bg-emerald-500 group-hover:text-slate-950'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30 group-hover:bg-amber-400 group-hover:text-slate-950'
                              }`}
                            >
                              {isUp ? (
                                <ArrowUpRight className="w-4 h-4" />
                              ) : (
                                <ArrowDownRight className="w-4 h-4" />
                              )}
                              <span className="text-[10px] font-bold">Grafiği Görüntüle</span>
                            </button>
                          </div>

                          <div className="mt-3 flex items-baseline justify-between">
                            <div className="text-2xl font-bold font-mono text-white">
                              <span style={{ color: meta.color }}>
                                {currentVal.toFixed(meta.decimals)}
                              </span>
                              <span className="text-xs text-slate-400 ml-1">{meta.unit}</span>
                            </div>

                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 rounded flex items-center gap-1 ${
                                evalState.tone === 'optimal'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : evalState.tone === 'warning'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {evalState.tone === 'optimal' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <AlertTriangle className="w-3 h-3" />
                              )}
                              {evalState.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Swarm Map + V2V Mesh Communication Feed */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-8 bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden min-h-[440px] flex flex-col">
                    <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-cyan-400">
                        SÜRÜ (SWARM) HARİTASI & KIYI İSKELESİ İNTİKAL / RTL HATTI
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        Seçili Araç: <strong className="text-white">{telemetry.vessel_id}</strong> • Durum:{' '}
                        {telemetry.operational_phase.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex-1 min-h-[390px]">
                      <MarineMap
                        mode="operator"
                        telemetry={telemetry}
                        fleet={fleet}
                        missions={missions}
                        seedingEvents={seedingEvents}
                        zones={publicSummary?.zones || []}
                        onSelectVessel={handleSelectVessel}
                      />
                    </div>
                  </div>

                  {/* PRD v2.0 Section 2.6.3: V2V Swarm Mesh & Autonomous Decision Log */}
                  <div className="lg:col-span-4 bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                        <h3 className="text-xs font-mono uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                          <Radio className="w-4 h-4 text-purple-400" />
                          Sürü İçi Haberleşme (V2V Mesh) & Karar Günlüğü
                        </h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                          CANLI AKAR
                        </span>
                      </div>

                      <div className="mt-3 space-y-2 max-h-[330px] overflow-y-auto pr-1">
                        {swarmMessages.length === 0 ? (
                          <div className="text-xs text-slate-500 font-mono">
                            V2V Mesh paketleri bekleniyor...
                          </div>
                        ) : (
                          swarmMessages.slice(0, 15).map((m) => (
                            <div
                              key={m.id}
                              className={`p-2.5 rounded-lg border text-xs font-mono ${
                                m.severity === 'warning'
                                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                                  : m.severity === 'critical'
                                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                                  : 'bg-slate-950/90 border-slate-800 text-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                                <span className="text-cyan-400 font-bold">
                                  [{m.channel}] {m.from_vessel} → {m.to_vessel}
                                </span>
                                <span>
                                  {new Date(m.timestamp).toLocaleTimeString('tr-TR')}
                                </span>
                              </div>
                              <div className="text-[11px] leading-snug">{m.message}</div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 text-[11px] font-mono text-slate-400 flex items-center justify-between">
                      <span>Protokol: IEEE 802.11s Deniz Üstü Mesh</span>
                      <span className="text-emerald-400">Gecikme: 14 ms</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {adminTab === 'mission_planner' && (
              <MissionPlannerModule
                missions={missions}
                telemetry={telemetry}
                fleet={fleet}
                seedingEvents={seedingEvents}
                regions={regions}
                onMissionCreated={(newMission) => {
                  setMissions((prev) => [newMission, ...prev]);
                  fetchInitialData();
                }}
                onRefreshRegions={refreshRegions}
                onRefreshFleet={refreshFleet}
                onNavigateToFleetAdmin={() => setAdminTab('fleet_admin')}
              />
            )}

            {adminTab === 'manual_control' && (
              <TeleOperationPanel
                telemetry={telemetry}
                fleet={fleet}
                missions={missions}
                seedingEvents={seedingEvents}
                onSendCommand={handleSendCommand}
                onSelectVessel={handleSelectVessel}
                canControl={true}
              />
            )}

            {adminTab === 'fleet_admin' && (
              <FleetAdminModule
                fleet={fleet}
                admins={admins}
                regions={regions}
                activeVesselId={activeVesselId}
                onSelectVessel={handleSelectVessel}
                onRefreshFleet={refreshFleet}
                onRefreshAdmins={refreshAdmins}
                onRefreshRegions={refreshRegions}
              />
            )}

            {adminTab === 'comparison' && (
              <ComparisonExportModule
                missions={missions}
                documents={documents}
                isPublicMode={false}
                onRefreshDocuments={refreshDocuments}
              />
            )}
          </div>
        )}
      </main>

      {/* Footer with Stealth Admin Trigger (`🔒 Sistem Yönetimi`) */}
      <footer className="mt-auto border-t border-slate-900 bg-[#030711] px-4 lg:px-6 py-4">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            <span>BlueCarbonX Otonom Deniz Çayırı Restorasyon Platformu</span>
            <span>•</span>
            <span>Kurumsal Mavi Karbon &amp; Otonom Sürü Telemetri Ağı</span>
            <span>•</span>
            <span>Doğrulanmış ESG Veri Arşivi</span>
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={() => {
                if (user) {
                  setViewMode((v) => (v === 'admin' ? 'public' : 'admin'));
                } else {
                  openStealthAuthModal();
                }
              }}
              className="text-[11px] font-mono text-slate-400 opacity-45 hover:opacity-100 transition-opacity flex items-center gap-1 cursor-pointer"
            >
              <Lock className="w-3 h-3" />
              <span>{user ? `Sistem Yönetimi (${user.name})` : '🔒 Sistem Yönetimi'}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Sensor Graph & Time-Series Log Modal */}
      {activeTickerMetric && (
        <TickerChartModal
          metricKey={activeTickerMetric}
          history={telemetryHistory}
          fleetHistory={fleetHistory}
          activeVesselId={activeVesselId}
          onSelectMetric={(k) => setActiveTickerMetric(k)}
          onClose={() => setActiveTickerMetric(null)}
          onDocumentSaved={(doc) => setDocuments((prev) => [doc, ...prev])}
        />
      )}

      {/* PRD v2.4 Section 3: Clean Empty Form Auth Only (No Quick Login Button, No Pre-fill) */}
      {showStealthAuthModal && (
        <div
          style={{ zIndex: 99999 }}
          className="fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[#071022] border border-cyan-500/35 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <BlueCarbonXLogo size={38} />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    BlueCarbonX Sistem Yönetimi &amp; Tele-Operasyon Girişi
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Yetkili Yönetici Kurumsal Kimlik Doğrulaması (JWT + 2FA)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowStealthAuthModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              <form onSubmit={handleCredentialsLogin} autoComplete="off" className="space-y-3.5">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Kurumsal E-Posta
                  </label>
                  <input
                    type="email"
                    autoComplete="off"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="ornek@bluecarbonx.com.tr"
                    className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono placeholder:text-slate-600"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Kurumsal Parola
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono placeholder:text-slate-600"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      2FA Doğrulama Kodu
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={authOtp}
                      onChange={(e) => setAuthOtp(e.target.value)}
                      placeholder="6 Haneli Kod"
                      className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-cyan-300 font-mono placeholder:text-slate-600"
                      required
                    />
                  </div>
                </div>

                {authError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Doğrula ve Yönetim Konsolunu Aç</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
