import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Trash2,
  ShieldCheck,
  UserPlus,
  Copy,
  Check,
  Compass,
  BatteryCharging,
  KeyRound,
  Ship,
} from 'lucide-react';
import { AdminUserRecord, DroneRole, TelemetryLog, RegionRecord } from '../types';
import { VERIFIED_MARINE_PRESETS } from '../utils/polygonGeometry';
import { clampPercentage } from './UnderwaterCameraFeed';

interface FleetAdminModuleProps {
  fleet: TelemetryLog[];
  admins: AdminUserRecord[];
  regions?: RegionRecord[];
  activeVesselId: string;
  onSelectVessel: (vesselId: string) => void;
  onRefreshFleet: () => Promise<void>;
  onRefreshAdmins: () => Promise<void>;
  onRefreshRegions?: () => Promise<void>;
}

interface GeneratedCredentialCard {
  id: string;
  name: string;
  title: string;
  email: string;
  password: string;
  twoFactorCode: string;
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

export const FleetAdminModule: React.FC<FleetAdminModuleProps> = ({
  fleet,
  admins,
  regions: propRegions,
  activeVesselId,
  onSelectVessel,
  onRefreshFleet,
  onRefreshAdmins,
  onRefreshRegions,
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
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchRegions();
  }, [fetchRegions]);

  const activeRegions = localRegions.length > 0 ? localRegions : FALLBACK_REGIONS;

  // Section A: Add Unlimited Drone Form State
  const nextDefaultCode = `BCX-CAT-${String(fleet.length + 1).padStart(2, '0')}`;
  const [droneCode, setDroneCode] = useState<string>(nextDefaultCode);
  const [droneName, setDroneName] = useState<string>('');
  const [droneRegion, setDroneRegion] = useState<string>(activeRegions[0].name);
  const [useCustomRegionName, setUseCustomRegionName] = useState<boolean>(false);
  const [customDroneRegionInput, setCustomDroneRegionInput] = useState<string>('');
  const [droneRole, setDroneRole] = useState<DroneRole>('balanced');
  const [droneBattery, setDroneBattery] = useState<number>(100);
  const [droneCapsules, setDroneCapsules] = useState<number>(200);
  const [addingDrone, setAddingDrone] = useState<boolean>(false);
  const [droneError, setDroneError] = useState<string>('');
  const [droneNotice, setDroneNotice] = useState<string>('');

  // Section B: Register New System Admin Form State
  const [adminName, setAdminName] = useState<string>('');
  const [adminTitle, setAdminTitle] = useState<string>('Bölge Operasyon Mühendisi');
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [adminPasswordInput, setAdminPasswordInput] = useState<string>('');
  const [admin2FAInput, setAdmin2FAInput] = useState<string>('');
  const [addingAdmin, setAddingAdmin] = useState<boolean>(false);
  const [adminError, setAdminError] = useState<string>('');
  const [generatedCard, setGeneratedCard] = useState<GeneratedCredentialCard | null>(null);
  const [copiedField, setCopiedField] = useState<string>('');

  const handleCopy = (label: string, val: string) => {
    try {
      navigator.clipboard.writeText(val);
      setCopiedField(label);
      setTimeout(() => setCopiedField(''), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleAddDrone = async (e: React.FormEvent) => {
    e.preventDefault();
    setDroneError('');
    setDroneNotice('');
    const targetRegion = useCustomRegionName
      ? customDroneRegionInput.trim()
      : droneRegion.trim();
    if (!targetRegion) {
      setDroneError('Lütfen bir bölge / filo adı seçin veya yazın.');
      return;
    }

    setAddingDrone(true);
    try {
      const code = droneCode.trim().toUpperCase() || nextDefaultCode;
      const res = await fetch('/api/drones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vessel_id: code,
          vessel_name: droneName.trim() || `${code} (Otonom Katamaran)`,
          current_region: targetRegion,
          drone_role: droneRole,
          battery_pct: droneBattery,
          capsules_remaining: droneCapsules,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDroneError(data.error || 'Yeni araç kaydedilemedi.');
        return;
      }
      if (Array.isArray(data.regions)) {
        setLocalRegions(data.regions);
      }
      await onRefreshFleet();
      if (onRefreshRegions) await onRefreshRegions();
      setDroneRegion(targetRegion);
      setUseCustomRegionName(false);
      setCustomDroneRegionInput('');
      setDroneNotice(`${code} filoya eklendi ve ${targetRegion} hangarında göreve hazır.`);
      setDroneCode(`BCX-CAT-${String(fleet.length + 2).padStart(2, '0')}`);
      setDroneName('');
    } catch {
      setDroneError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setAddingDrone(false);
    }
  };

  const handleDeleteDrone = async (vid: string) => {
    setDroneError('');
    const res = await fetch(`/api/drones/${encodeURIComponent(vid)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setDroneError(data.error || 'Araç silinemedi.');
      return;
    }
    await onRefreshFleet();
  };

  const handleRegisterAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');
    setAddingAdmin(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: adminName,
          title: adminTitle,
          email: adminEmail,
          password: adminPasswordInput.trim() || undefined,
          twoFactorCode: admin2FAInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdminError(data.error || 'Sistem yöneticisi kaydedilemedi.');
        return;
      }
      if (data.credentials) {
        setGeneratedCard(data.credentials);
      }
      setAdminName('');
      setAdminEmail('');
      setAdminPasswordInput('');
      setAdmin2FAInput('');
      await onRefreshAdmins();
    } catch {
      setAdminError('Yönetici kayıt isteği başarısız.');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (id: string) => {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      await onRefreshAdmins();
    }
  };

  return (
    <div className="space-y-6">
      {/* BÖLÜM A: SINIRSIZ FİLO & YENİ DRONE EKLEME */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-400" />
              <span>Yeni Drone / Otonom Katamaran Ekle</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Filoya sınırsız sayıda yeni araç tanımlayın ve bağlı olduğu bölge filosunu belirleyin.
            </p>
          </div>

          <form onSubmit={handleAddDrone} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  Drone Kodu / ID *
                </label>
                <input
                  type="text"
                  required
                  value={droneCode}
                  onChange={(e) => setDroneCode(e.target.value)}
                  placeholder="BCX-CAT-05"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  Operasyon Rolü
                </label>
                <select
                  value={droneRole}
                  onChange={(e) => setDroneRole(e.target.value as DroneRole)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="balanced">Dengeli (Tarama + Tohumlama)</option>
                  <option value="seeder">Posidonia Tohumlama Uzmanı</option>
                  <option value="scout">Hızlı Gözlem & Haritalama</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Araç Tanımlayıcı Adı
              </label>
              <input
                type="text"
                value={droneName}
                onChange={(e) => setDroneName(e.target.value)}
                placeholder="Örn: BCX-CAT-05 (Akdeniz Öncü Birimi)"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-mono text-slate-400">
                  Konuşlandırılacak Başlangıç Bölgesi / Filosu ({activeRegions.length} Filo)
                </label>
                <button
                  type="button"
                  onClick={() => setUseCustomRegionName((p) => !p)}
                  className="text-[10px] font-mono text-cyan-400 hover:underline cursor-pointer"
                >
                  {useCustomRegionName
                    ? 'Mevcut Filolardan Seç'
                    : '+ Yeni 5./6. Bölge Filosu Yaz'}
                </button>
              </div>

              {useCustomRegionName ? (
                <input
                  type="text"
                  required
                  value={customDroneRegionInput}
                  onChange={(e) => setCustomDroneRegionInput(e.target.value)}
                  placeholder="Yeni Bölge / Filo Adı (Örn: Muğla Bodrum veya İzmir Çeşme)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-cyan-500/60 text-xs text-white"
                />
              ) : (
                <select
                  value={droneRegion}
                  onChange={(e) => setDroneRegion(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {activeRegions.map((r, idx) => (
                    <option key={r.id} value={r.name}>
                      #{idx + 1} {r.name} (⚓ {r.home_dock[0].toFixed(4)}°N, {r.home_dock[1].toFixed(4)}°E)
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  Başlangıç Batarya (%)
                </label>
                <input
                  type="number"
                  min={20}
                  max={100}
                  value={droneBattery}
                  onChange={(e) => setDroneBattery(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  Tohum Kapsülü Kapasitesi
                </label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={droneCapsules}
                  onChange={(e) => setDroneCapsules(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white"
                />
              </div>
            </div>

            {droneError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                {droneError}
              </div>
            )}
            {droneNotice && (
              <div className="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
                ✓ {droneNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={addingDrone}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{addingDrone ? 'Filoya Ekleniyor...' : '+ Yeni Drone Filoya Ekle'}</span>
            </button>
          </form>
        </div>

        {/* Active Dynamic Swarm Fleet Table */}
        <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Ship className="w-4 h-4 text-cyan-400" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Kayıtlı Sürü Filosu Envanteri ({fleet.length} Katamaran)
                </h3>
                <p className="text-xs text-slate-400">
                  Her araç kendi atandığı bölgede izole olarak çalışır; görev atamaları birbirini etkilemez.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950/90 sticky top-0 text-[11px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Araç Kodu</th>
                  <th className="py-2.5 px-3">Bulunduğu Bölge</th>
                  <th className="py-2.5 px-3">Durum</th>
                  <th className="py-2.5 px-3">Batarya / Kapsül</th>
                  <th className="py-2.5 px-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono">
                {fleet.map((v) => {
                  const isSelected = v.vessel_id === activeVesselId;
                  return (
                    <tr
                      key={v.vessel_id}
                      className={`hover:bg-slate-800/40 ${
                        isSelected ? 'bg-cyan-500/10' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: v.vessel_color || '#FF6B00' }}
                          />
                          <div>
                            <div className="font-bold text-white">{v.vessel_id}</div>
                            <div className="text-[10px] text-slate-400">{v.drone_role}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">
                        <div className="flex items-center gap-1">
                          <Compass className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span>{v.current_region || 'Antalya Konyaaltı'}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {v.lat.toFixed(4)}°N, {v.lon.toFixed(4)}°E
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] ${
                            v.operational_phase === 'docked' || v.drone_status === 'HANGAR_IDLE'
                              ? 'bg-slate-800 text-slate-300 border border-slate-700'
                              : v.operational_phase === 'smart_battery_rtl'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {v.operational_phase === 'docked' || v.drone_status === 'HANGAR_IDLE'
                            ? '🏠 HANGARDA BOŞTA BEKLEMEDE (0.0 kn)'
                            : v.operational_phase === 'smart_battery_rtl'
                            ? 'AKILLI RTL (%15)'
                            : `AKTİF GÖREV (${v.mission_id})`}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">
                        <div className="flex items-center gap-1 text-emerald-400">
                          <BatteryCharging className="w-3.5 h-3.5" />
                          <span>%{clampPercentage(v.battery_pct).toFixed(1)}</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Kapsül: {v.capsules_remaining} adet
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => onSelectVessel(v.vessel_id)}
                            className={`px-2 py-1 rounded text-[10px] cursor-pointer border ${
                              isSelected
                                ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-bold'
                                : 'bg-slate-800 text-cyan-300 border-slate-700 hover:border-cyan-500/50'
                            }`}
                          >
                            {isSelected ? 'Seçili' : 'Seç'}
                          </button>
                          {fleet.length > 1 && (
                            <button
                              onClick={() => handleDeleteDrone(v.vessel_id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                              title="Filodan Çıkar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* BÖLÜM B: YENİ SİSTEM YÖNETİCİSİ KAYIT & OTOMATİK ŞİFRE / 2FA ÜRETİM SİSTEMİ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-400" />
              <span>Yeni Sistem Yöneticisi Kaydet</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Ad Soyad, Unvan ve Kurumsal E-Posta girildiğinde sistem otomatik güçlü Kurumsal Parola ve 6 haneli 2FA Kodu üretir.
            </p>
          </div>

          <form onSubmit={handleRegisterAdmin} className="space-y-3">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Yönetici Adı Soyadı *
              </label>
              <input
                type="text"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Örn: Dr. Selin Yılmaz"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Unvan / Kurumsal Görev
              </label>
              <input
                type="text"
                value={adminTitle}
                onChange={(e) => setAdminTitle(e.target.value)}
                placeholder="Örn: Mavi Karbon Operasyon Koordinatörü"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Kurumsal E-Posta Adresi *
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="selin.yilmaz@bluecarbonx.com.tr"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  Kurumsal Parola (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={adminPasswordInput}
                  onChange={(e) => setAdminPasswordInput(e.target.value)}
                  placeholder="Boşsa otomatik üretilir"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono text-slate-400 mb-1">
                  2FA Kodu (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={admin2FAInput}
                  onChange={(e) => setAdmin2FAInput(e.target.value)}
                  placeholder="6 hane (otomatik)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-amber-300"
                />
              </div>
            </div>

            {adminError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
                {adminError}
              </div>
            )}

            <button
              type="submit"
              disabled={addingAdmin}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {addingAdmin
                  ? 'Kimlik Bilgileri Üretiliyor...'
                  : 'Yöneticiyi Kaydet & Parola / 2FA Üret'}
              </span>
            </button>
          </form>

          {/* Auto-generated Copyable Credential Card */}
          {generatedCard && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold text-emerald-300 uppercase">
                  ✓ YENİ YÖNETİCİ KİMLİK KARTI HAZIR
                </span>
                <span className="text-[10px] font-mono text-slate-400">{generatedCard.name}</span>
              </div>

              <div className="space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between bg-slate-950/90 px-3 py-1.5 rounded border border-slate-800">
                  <span className="text-slate-400">E-Posta:</span>
                  <div className="flex items-center gap-2">
                    <strong className="text-white">{generatedCard.email}</strong>
                    <button
                      type="button"
                      onClick={() => handleCopy('email', generatedCard.email)}
                      className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      {copiedField === 'email' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between bg-slate-950/90 px-3 py-1.5 rounded border border-slate-800">
                  <span className="text-slate-400">Otomatik Parola:</span>
                  <div className="flex items-center gap-2">
                    <strong className="text-emerald-300">{generatedCard.password}</strong>
                    <button
                      type="button"
                      onClick={() => handleCopy('password', generatedCard.password)}
                      className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      {copiedField === 'password' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between bg-slate-950/90 px-3 py-1.5 rounded border border-slate-800">
                  <span className="text-slate-400">2FA Doğrulama Kodu:</span>
                  <div className="flex items-center gap-2">
                    <strong className="text-amber-300">{generatedCard.twoFactorCode}</strong>
                    <button
                      type="button"
                      onClick={() => handleCopy('2fa', generatedCard.twoFactorCode)}
                      className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      {copiedField === '2fa' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Bu bilgilerle giriş ekranındaki formdan doğrudan yönetici oturumu açılabilir.
              </p>
            </div>
          )}
        </div>

        {/* Registered System Administrators List */}
        <div className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Yetkili Sistem Yöneticileri ({admins.length} Hesap)
                </h3>
                <p className="text-xs text-slate-400">
                  Platform kontrol konsolu ve otonom görev yetkilendirmesine sahip tüm kayıtlı yöneticiler.
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950/90 sticky top-0 text-[11px] font-mono uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Ad Soyad &amp; Unvan</th>
                  <th className="py-2.5 px-3">Kurumsal E-Posta</th>
                  <th className="py-2.5 px-3">Kurumsal Parola</th>
                  <th className="py-2.5 px-3">2FA Kodu</th>
                  <th className="py-2.5 px-3">Kayıt Tarihi</th>
                  <th className="py-2.5 px-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {admins.map((adm) => {
                  const fullBundle = `E-Posta: ${adm.email}\nParola: ${adm.password || ''}\n2FA Kodu: ${adm.two_factor_code || ''}`;
                  const isCopied = copiedField === `row-${adm.id}`;
                  return (
                    <tr key={adm.id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-white">{adm.name}</div>
                        <div className="text-[11px] text-slate-400">{adm.title || 'Sistem Yöneticisi'}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-cyan-300">{adm.email}</td>
                      <td className="py-2.5 px-3 font-mono text-emerald-300 font-semibold">
                        {adm.password || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-amber-300 font-semibold">
                        {adm.two_factor_code || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        {adm.created_at.slice(0, 10)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(`row-${adm.id}`, fullBundle)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-cyan-300 border border-slate-700 inline-flex items-center gap-1 cursor-pointer"
                            title="E-Posta, Parola ve 2FA Kodunu Kopyala"
                          >
                            {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{isCopied ? 'Kopyalandı' : 'Bilgileri Kopyala'}</span>
                          </button>

                          {adm.id !== 'usr-admin-1' ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteAdmin(adm.id)}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                              title="Yöneticiyi Kaldır"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                              ANA YÖNETİCİ
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
