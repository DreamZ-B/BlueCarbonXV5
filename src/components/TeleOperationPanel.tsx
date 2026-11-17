import React, { useState } from 'react';
import {
  ShieldAlert,
  Navigation,
  Anchor,
  PauseCircle,
  Crosshair,
  Gauge,
  Compass,
  Radio,
  BatteryCharging,
  MapPin,
} from 'lucide-react';
import { TelemetryLog, ControlMode, SeedingEvent, Mission } from '../types';
import { UnderwaterCameraFeed } from './UnderwaterCameraFeed';
import { MarineMap } from './MarineMap';

interface TeleOperationPanelProps {
  telemetry: TelemetryLog;
  fleet: TelemetryLog[];
  missions: Mission[];
  seedingEvents: SeedingEvent[];
  onSendCommand: (type: string, payload: Record<string, unknown>) => void;
  onSelectVessel: (vesselId: string) => void;
  canControl: boolean;
}

export const TeleOperationPanel: React.FC<TeleOperationPanelProps> = ({
  telemetry,
  fleet,
  missions,
  seedingEvents,
  onSendCommand,
  onSelectVessel,
  canControl,
}) => {
  const [portSlider, setPortSlider] = useState<number>(telemetry.port_rpm || 1200);
  const [starboardSlider, setStarboardSlider] = useState<number>(
    telemetry.starboard_rpm || 1200
  );

  const handleModeChange = (mode: ControlMode) => {
    if (!canControl) return;
    onSendCommand('control:mode', {
      vessel_id: telemetry.vessel_id,
      mode,
    });
  };

  const handleVectorDrive = (direction: 'forward' | 'reverse' | 'left' | 'right' | 'stop') => {
    if (!canControl) return;
    let port = 0;
    let starboard = 0;

    if (direction === 'forward') {
      port = 1550;
      starboard = 1550;
    } else if (direction === 'reverse') {
      port = -900;
      starboard = -900;
    } else if (direction === 'left') {
      port = 750;
      starboard = 1650;
    } else if (direction === 'right') {
      port = 1650;
      starboard = 750;
    } else {
      port = 0;
      starboard = 0;
    }

    setPortSlider(port);
    setStarboardSlider(starboard);
    onSendCommand('control:thrusters', {
      vessel_id: telemetry.vessel_id,
      port_rpm: port,
      starboard_rpm: starboard,
    });
  };

  const handleApplySliders = (newPort: number, newStarboard: number) => {
    setPortSlider(newPort);
    setStarboardSlider(newStarboard);
    if (!canControl) return;
    onSendCommand('control:thrusters', {
      vessel_id: telemetry.vessel_id,
      port_rpm: newPort,
      starboard_rpm: newStarboard,
    });
  };

  const handleDeployCapsule = (snapshotDataUrl?: string) => {
    if (!canControl) return;
    onSendCommand('control:seed', {
      vessel_id: telemetry.vessel_id,
      snapshotDataUrl,
    });
  };

  const vesselsList = fleet.length > 0 ? fleet : [telemetry];

  return (
    <div className="space-y-4">
      {/* PRD v2.0 Section 2.2.1: Multi-Drone Selector Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5" />
            AKTİF DRONE SEÇİCİ (MULTI-DRONE TELE-OPERASYON SEÇİMİ)
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Seçtiğiniz katamaranı Manuel Moda aldığınızda diğer sürü dronları arka planda otonom tarama görevlerine kesintisiz devam eder.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {vesselsList.map((v) => {
            const isSelected = v.vessel_id === telemetry.vessel_id;
            const modeText =
              v.operational_phase === 'smart_battery_rtl'
                ? 'AKILLI RTL (%15)'
                : v.operational_phase === 'battery_swap_needed'
                ? 'PİL DEĞİŞİMİ'
                : v.control_mode === 'manual'
                ? 'MANUELDE'
                : v.control_mode === 'rtl'
                ? 'RTL DÖNÜŞ'
                : 'Otonom';
            return (
              <button
                key={v.vessel_id}
                onClick={() => onSelectVessel(v.vessel_id)}
                className={`px-3 py-2 rounded-lg border text-xs font-mono transition-all flex items-center gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-lg shadow-cyan-500/10'
                    : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: v.vessel_color || '#FF6B00' }}
                />
                <div className="text-left">
                  <div className="font-bold">
                    {v.vessel_id}{' '}
                    <span className="text-[10px] text-cyan-300">[{modeText}]</span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    🔋 %{v.battery_pct.toFixed(0)} • Kıyı: {(v.distance_to_shore_m || 310).toFixed(0)}m
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Tele-Operation Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN (4 cols): Mode Switcher + Differential Twin-Hull Thrusters */}
        <div className="lg:col-span-4 space-y-4">
          {/* Operational Mode Matrix */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                1. Sürüş Modu & Güvenlik ({telemetry.vessel_id})
              </h3>
              <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 uppercase">
                {telemetry.control_mode}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleModeChange('auto')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  telemetry.control_mode === 'auto'
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Navigation className="w-4 h-4" /> Otonom Görev
              </button>

              <button
                onClick={() => handleModeChange('manual')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  telemetry.control_mode === 'manual'
                    ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Compass className="w-4 h-4" /> Manuel Sürüş
              </button>

              <button
                onClick={() => handleModeChange('loiter')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  telemetry.control_mode === 'loiter'
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <PauseCircle className="w-4 h-4" /> Konum Koru (Loiter)
              </button>

              <button
                onClick={() => handleModeChange('rtl')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  telemetry.control_mode === 'rtl'
                    ? 'bg-orange-500 text-slate-950 border-orange-400'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <Anchor className="w-4 h-4" /> Kıyıya Dön (RTL)
              </button>
            </div>

            <button
              onClick={() => handleModeChange('emergency_stop')}
              className="w-full py-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              ACİL DURDUR (E-STOP — TÜM İTKİYİ KES)
            </button>
          </div>

          {/* Differential Twin-Hull Propulsion Vector Pad */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-cyan-400" />
                2. Diferansiyel İtki (İskele / Sancak RPM)
              </h3>
              <span className="text-xs font-mono text-emerald-400">
                {telemetry.speed_knots.toFixed(1)} kn
              </span>
            </div>

            {/* 5-Button Directional Vector Pad */}
            <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
              <div />
              <button
                onClick={() => handleVectorDrive('forward')}
                className="py-2.5 rounded-lg bg-slate-800 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400 text-xs font-mono text-white cursor-pointer"
              >
                ▲ İLERİ
              </button>
              <div />
              <button
                onClick={() => handleVectorDrive('left')}
                className="py-2.5 rounded-lg bg-slate-800 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400 text-xs font-mono text-white cursor-pointer"
              >
                ◄ İSKELE
              </button>
              <button
                onClick={() => handleVectorDrive('stop')}
                className="py-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-mono text-rose-300 font-bold cursor-pointer"
              >
                ■ DUR
              </button>
              <button
                onClick={() => handleVectorDrive('right')}
                className="py-2.5 rounded-lg bg-slate-800 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400 text-xs font-mono text-white cursor-pointer"
              >
                SANCAK ►
              </button>
              <div />
              <button
                onClick={() => handleVectorDrive('reverse')}
                className="py-2.5 rounded-lg bg-slate-800 hover:bg-cyan-500/20 border border-slate-700 hover:border-cyan-400 text-xs font-mono text-white cursor-pointer"
              >
                ▼ GERİ
              </button>
              <div />
            </div>

            {/* Independent Port & Starboard Sliders */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div>
                <div className="flex justify-between text-xs font-mono mb-1">
                  <span className="text-slate-400">İskele (Sol Gövde) Motoru</span>
                  <span className="text-cyan-300 font-bold">{portSlider} RPM</span>
                </div>
                <input
                  type="range"
                  min={-1500}
                  max={2200}
                  step={50}
                  value={portSlider}
                  onChange={(e) =>
                    handleApplySliders(Number(e.target.value), starboardSlider)
                  }
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-mono mb-1">
                  <span className="text-slate-400">Sancak (Sağ Gövde) Motoru</span>
                  <span className="text-emerald-300 font-bold">{starboardSlider} RPM</span>
                </div>
                <input
                  type="range"
                  min={-1500}
                  max={2200}
                  step={50}
                  value={starboardSlider}
                  onChange={(e) =>
                    handleApplySliders(portSlider, Number(e.target.value))
                  }
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* CENTER COLUMN (5 cols): Simultaneous Dual Camera HUD + Integrated Live Mini Satellite Map */}
        <div className="lg:col-span-5 space-y-4">
          <UnderwaterCameraFeed
            telemetry={telemetry}
            onDeploySeed={handleDeployCapsule}
            recentSeedingEvents={seedingEvents}
            canControl={canControl}
            dualMode={true}
          />

          {/* PRD v2.0 Section 2.2.3: Entegre Canlı Mini Harita ve Anlık Koordinat Kutusu */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  CANLI MİNİ HARİTA & ANLIK KONUM / PRUVA VEKTÖRÜ
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-400">
                Pruva: {telemetry.heading.toFixed(0)}° • Derinlik: {telemetry.depth_m.toFixed(1)}m
              </span>
            </div>

            <div className="h-[220px] w-full">
              <MarineMap
                mode="mini_hud"
                telemetry={telemetry}
                fleet={fleet}
                missions={missions}
                seedingEvents={seedingEvents}
                onSelectVessel={onSelectVessel}
              />
            </div>

            {/* Coordinate & Shore Distance Strip */}
            <div className="px-3.5 py-2.5 bg-slate-950 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
              <div>
                <div className="text-slate-500">ANLIK KOORDİNAT</div>
                <div className="text-white font-semibold">
                  {telemetry.lat.toFixed(5)}°N, {telemetry.lon.toFixed(5)}°E
                </div>
              </div>
              <div>
                <div className="text-slate-500">PRUVA & HIZ</div>
                <div className="text-cyan-300 font-semibold">
                  {telemetry.heading.toFixed(0)}° | {telemetry.speed_knots.toFixed(1)} kn
                </div>
              </div>
              <div>
                <div className="text-slate-500">KIYI İSKELESİNE MESAFE</div>
                <div className="text-amber-300 font-semibold">
                  {(telemetry.distance_to_shore_m || 320).toFixed(0)} metre
                </div>
              </div>
              <div>
                <div className="text-slate-500">%15 AKILLI RTL TETİK</div>
                <div className="text-emerald-300 font-semibold">
                  %{(telemetry.rtl_trigger_battery_pct || 18.2).toFixed(1)} Şarjda Dönüş
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (3 cols): Payload Seeding Drum + Smart Battery RTL Calculator */}
        <div className="lg:col-span-3 space-y-4">
          {/* Micro-Seeding Payload Drum */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-emerald-400" />
              3. Biyo-Kapsül Tohumlama Tamburu
            </h3>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-400">Kalan Biyo-Kapsül</div>
                <div className="text-2xl font-bold font-mono text-emerald-400">
                  {telemetry.capsules_remaining}{' '}
                  <span className="text-xs text-slate-500">/ 200</span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-400">Tambur Sensörü</div>
                <div className="text-xs font-mono text-emerald-300 mt-0.5">
                  {telemetry.jam_sensor_ok ? '● SIKIŞMA YOK (OK)' : '⚠ KONTROL EDİN'}
                </div>
              </div>
            </div>

            <button
              onClick={() => handleDeployCapsule()}
              className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
              MANUEL KAPSÜL BIRAK (TETİKLE)
            </button>
          </div>

          {/* Smart 15% Battery Reserve & RTL Telemetry Box */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <BatteryCharging className="w-4 h-4 text-amber-400" />
              4. Mesafe Duyarlı %15 Akıllı RTL
            </h3>

            <div className="space-y-2 text-xs font-mono bg-slate-950 p-3 rounded-lg border border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-400">Anlık LiFePO4 Şarj:</span>
                <span className="text-white font-bold">
                  %{telemetry.battery_pct.toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kıyı Üssüne Uzaklık:</span>
                <span className="text-cyan-300">
                  {(telemetry.distance_to_shore_m || 320).toFixed(0)} m
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Hesaplanan RTL Eşiği:</span>
                <span className="text-amber-300 font-bold">
                  %{(telemetry.rtl_trigger_battery_pct || 18.2).toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kıyıya Varış Hedefi:</span>
                <span className="text-emerald-400 font-bold">%15.0 Güvenli Rezerv</span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={() =>
                  onSendCommand('control:simulate_low_battery', {
                    vessel_id: telemetry.vessel_id,
                  })
                }
                className="w-full py-2 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono cursor-pointer"
              >
                ⚡ %15 Akıllı Batarya RTL Protokolünü Başlat
              </button>

              {telemetry.battery_swap_required && (
                <button
                  onClick={() =>
                    onSendCommand('control:battery_swap', {
                      vessel_id: telemetry.vessel_id,
                    })
                  }
                  className="w-full py-2.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs font-mono cursor-pointer"
                >
                  🔋 Batarya Değiştirildi (%100) — Göreve Devam Et
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
