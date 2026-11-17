import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Sun,
  Crosshair,
  Maximize2,
  Minimize2,
  ArrowUpDown,
  Navigation,
  Eye,
} from 'lucide-react';
import { TelemetryLog, SeedingEvent } from '../types';

interface UnderwaterCameraFeedProps {
  telemetry: TelemetryLog;
  onDeploySeed?: (snapshotDataUrl?: string) => void;
  recentSeedingEvents?: SeedingEvent[];
  canControl?: boolean;
  dualMode?: boolean;
}

const MARINE_OBJECTS = [
  'Sektör Şamandırası',
  'Kıyı İşaret Şamandırası',
  'Otonom Gözlem Şamandırası',
];

export function clampPercentage(rawVal: number): number {
  if (!Number.isFinite(rawVal)) return 0;
  const scaled = rawVal > 1 ? rawVal : rawVal * 100;
  return Math.min(100, Math.max(0, scaled));
}

export const UnderwaterCameraFeed: React.FC<UnderwaterCameraFeedProps> = ({
  telemetry,
  onDeploySeed,
  canControl = false,
  dualMode = true,
}) => {
  const surfaceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const underwaterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ledBrightness, setLedBrightness] = useState(80);
  const [showAiBoxes, setShowAiBoxes] = useState(true);
  const [swapped, setSwapped] = useState(false);
  const [fullscreenFeed, setFullscreenFeed] = useState<'none' | 'surface' | 'underwater'>('none');
  const [flashMessage, setFlashMessage] = useState('');

  // Keep latest telemetry in a ref so the 60fps animation loop reads live speed, heading, and sensors without resetting cycle state
  const telemetryRef = useRef<TelemetryLog>(telemetry);
  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  // Persistent cycle state for intermittent marine object pass-by (PRD v2.2 Section 5)
  const navCycleRef = useRef<{
    cycleMeters: number; // 0 .. 380m total cycle: 0..260m = CLEAR WATER (~68%), 260..380m = BUOY PASS-BY (120m -> 0m)
    objectIndex: number;
    side: 1 | -1;
  }>({
    cycleMeters: 40, // Starts in clear open water
    objectIndex: 0,
    side: 1,
  });

  // Render Surface Navigation & Driving HUD Camera (Kamera 1)
  useEffect(() => {
    const canvas = surfaceCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let idleTick = 0;
    let travelWaveTick = 0;
    let lastTime = performance.now();

    const renderSurface = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const cur = telemetryRef.current;
      const speedKnots = Math.max(0, cur.speed_knots || 0);
      const isMoving = speedKnots > 0.05;
      const speedMs = speedKnots * 0.514444;

      // Subtle stationary water bobbing vs forward travel flow driven strictly by speedKnots
      idleTick += dtSec * 1.1;
      if (isMoving) {
        travelWaveTick += dtSec * (speedKnots * 0.95);
        navCycleRef.current.cycleMeters += speedMs * dtSec * 7.2;
        if (navCycleRef.current.cycleMeters >= 380) {
          navCycleRef.current.cycleMeters = 0;
          navCycleRef.current.objectIndex =
            (navCycleRef.current.objectIndex + 1) % MARINE_OBJECTS.length;
          navCycleRef.current.side = navCycleRef.current.side === 1 ? -1 : 1;
        }
      }

      const w = canvas.width;
      const h = canvas.height;

      // Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.46);
      skyGrad.addColorStop(0, '#071A33');
      skyGrad.addColorStop(1, '#154360');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h * 0.46);

      // Distant Mediterranean coastal silhouette anchored to heading
      ctx.fillStyle = '#0B2239';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.46);
      for (let x = 0; x <= w; x += 40) {
        const ridge = Math.sin(x * 0.012 + cur.heading * 0.03) * 14 + 16;
        ctx.lineTo(x, h * 0.46 - ridge);
      }
      ctx.lineTo(w, h * 0.46);
      ctx.closePath();
      ctx.fill();

      // Sea surface gradient
      const seaGrad = ctx.createLinearGradient(0, h * 0.46, 0, h);
      seaGrad.addColorStop(0, '#083344');
      seaGrad.addColorStop(0.5, '#062635');
      seaGrad.addColorStop(1, '#02131D');
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, h * 0.46, w, h * 0.54);

      // Wave perspective lines: stationary slight surface shimmer at 0 kn, forward scrolling when moving
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 7; i++) {
        const baseY = h * 0.46 + Math.pow(i / 7, 1.6) * (h * 0.52);
        const travelDrop = isMoving ? ((travelWaveTick * 18 + i * 9) % 14) : 0;
        const y = baseY + travelDrop;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) {
          const wy =
            y +
            Math.sin(x * 0.04 + (isMoving ? travelWaveTick * 2.4 : idleTick * 0.9) + i) *
              (isMoving ? 2.4 : 1.0);
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }

      // Navigation Corridor Virtual Green/Cyan Lane Projection
      ctx.strokeStyle = isMoving ? 'rgba(16, 185, 129, 0.58)' : 'rgba(148, 163, 184, 0.4)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h);
      ctx.lineTo(w * 0.43, h * 0.52);
      ctx.moveTo(w * 0.82, h);
      ctx.lineTo(w * 0.57, h * 0.52);
      ctx.stroke();
      ctx.setLineDash([]);

      // Stationary vs Moving HUD status pill
      if (!isMoving) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(10, 36, 226, 20);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.strokeRect(10, 36, 226, 20);
        ctx.fillStyle = '#FCD34D';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillText('⏸ DURDU (0.0 kn) • SABİT GÖRÜNTÜ', 18, 49);
      }

      // Dynamic & Intermittent Marine Object Pass-By (frozen in place when speed == 0)
      const cyclePos = navCycleRef.current.cycleMeters;
      const isObjectVisible = cyclePos >= 260 && cyclePos <= 372;

      if (!isObjectVisible) {
        ctx.fillStyle = 'rgba(6, 78, 59, 0.82)';
        ctx.fillRect(w - 235, 36, 225, 20);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.5)';
        ctx.strokeRect(w - 235, 36, 225, 20);
        ctx.fillStyle = '#6EE7B7';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillText('● PRUVA HATTI AÇIK — ENGEL YOK', w - 227, 49);
      } else if (showAiBoxes) {
        const remainingMeters = Math.max(8, Math.round(120 - (cyclePos - 260)));
        const approachProgress = (120 - remainingMeters) / 112;
        const perspectiveScale = Math.pow(approachProgress, 1.45);

        const side = navCycleRef.current.side;
        const bobOffset = Math.sin(idleTick * 1.1) * 1.2;
        const objX =
          w * 0.5 +
          side * (28 + perspectiveScale * 175) +
          (isMoving ? Math.sin(travelWaveTick * 1.4) * 3 : 0);
        const objY =
          h * 0.48 +
          perspectiveScale * (h * 0.38) +
          bobOffset;

        const radius = 3.5 + perspectiveScale * 9;
        const boxW = Math.round(34 + perspectiveScale * 44);
        const boxH = Math.round(28 + perspectiveScale * 38);

        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.arc(objX, objY, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(objX - boxW / 2, objY - boxH / 2, boxW, boxH);

        const labelText = `${MARINE_OBJECTS[navCycleRef.current.objectIndex]} | ${remainingMeters}m`;
        const tagW = Math.max(145, labelText.length * 6.5);
        const tagX = Math.min(w - tagW - 8, Math.max(8, objX - boxW / 2));
        const tagY = Math.max(36, objY - boxH / 2 - 19);

        ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
        ctx.fillRect(tagX, tagY, tagW, 16);
        ctx.fillStyle = '#38BDF8';
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillText(labelText, tagX + 5, tagY + 12);
      }

      // Artificial Horizon Pitch/Roll Ladder HUD
      const cx = w / 2;
      const cy = h * 0.48;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 55, cy);
      ctx.lineTo(cx - 18, cy);
      ctx.moveTo(cx + 18, cy);
      ctx.lineTo(cx + 55, cy);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - 8, cy + 6);
      ctx.lineTo(cx, cy - 2);
      ctx.lineTo(cx + 8, cy + 6);
      ctx.stroke();

      // Top HUD Ribbon
      ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
      ctx.fillRect(0, 0, w, 30);
      ctx.fillStyle = '#38BDF8';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.fillText(
        `KAMERA-1: SU ÜSTÜ SÜRÜŞ HUD | ${cur.vessel_id} | PRUVA: ${cur.heading.toFixed(
          0
        )}° | HIZ: ${cur.speed_knots.toFixed(1)} kn`,
        10,
        19
      );

      // Bottom HUD Ribbon
      ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
      ctx.fillRect(0, h - 26, w, 26);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.fillText(
        `KIYI MESAFESİ: ${(cur.distance_to_shore_m || 340).toFixed(0)}m | RTL TETİK: %${clampPercentage(
          cur.rtl_trigger_battery_pct || 18.5
        ).toFixed(1)} | GPS: ${cur.lat.toFixed(4)}N, ${cur.lon.toFixed(4)}E`,
        10,
        h - 9
      );

      animId = requestAnimationFrame(renderSurface);
    };

    animId = requestAnimationFrame(renderSurface);
    return () => cancelAnimationFrame(animId);
  }, [showAiBoxes]);

  // Render Underwater AI Observation & Seeding Camera (Kamera 2) — Speed-locked flow (stops at 0.0 kn)
  useEffect(() => {
    const canvas = underwaterCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let forwardOffset = 0; // Strictly tied to drone.speed_knots — zero progress when stopped!
    let ambientSway = 0;   // Very subtle water current sway on stationary grass blades
    let lastTime = performance.now();

    const renderUnderwater = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const cur = telemetryRef.current;
      const speedKnots = Math.max(0, cur.speed_knots || 0);
      const isMoving = speedKnots > 0.05;

      // Forward scroll advances ONLY when vehicle speed > 0.05 kn
      if (isMoving) {
        forwardOffset += dtSec * speedKnots * 1.15;
      }
      ambientSway += dtSec * (isMoving ? 1.8 : 0.7);

      const w = canvas.width;
      const h = canvas.height;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      const brightnessFactor = ledBrightness / 100;
      grad.addColorStop(0, `rgba(4, 38, 58, ${0.95 * brightnessFactor + 0.2})`);
      grad.addColorStop(0.65, `rgba(5, 55, 68, ${0.9 * brightnessFactor + 0.2})`);
      grad.addColorStop(1, '#041620');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Seabed sandy patch + Posidonia oceanica meadow blades
      ctx.fillStyle = '#0A2530';
      ctx.fillRect(0, h * 0.68, w, h * 0.32);

      const seagrassPct = clampPercentage(cur.seagrass_density_index);
      const npuPct = Math.round(clampPercentage(cur.npu_usage_pct));

      const bladeCount = Math.floor(24 + (seagrassPct / 100) * 36);
      for (let i = 0; i < bladeCount; i++) {
        // Horizontal progression stops completely when speedKnots == 0
        const baseX = ((i * 39 + forwardOffset * 24) % (w + 40)) - 20;
        const baseY = h * 0.74 + (i % 5) * 11;
        const swayAmp = isMoving ? 9 : 3;
        const sway = Math.sin(ambientSway + i * 0.5) * swayAmp;
        const bladeHeight = 32 + (i % 4) * 12;

        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        ctx.quadraticCurveTo(
          baseX + sway * 0.5,
          baseY - bladeHeight * 0.5,
          baseX + sway,
          baseY - bladeHeight
        );
        ctx.strokeStyle = i % 3 === 0 ? '#10B981' : '#059669';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Stationary notice pill when speed == 0
      if (!isMoving) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(10, 36, 226, 20);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.strokeRect(10, 36, 226, 20);
        ctx.fillStyle = '#FCD34D';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.fillText('⏸ DURDU (0.0 kn) • SABİT KARE', 18, 49);
      }

      // YOLOv8 Posidonia & Bare Sediment Bounding Boxes (frozen horizontally when stationary)
      if (showAiBoxes) {
        const box1X = ((110 + forwardOffset * 16) % (w - 220)) + 20;
        const box1Y = h * 0.52;
        const densityStatus = seagrassPct >= 65 ? 'Yoğun' : seagrassPct >= 40 ? 'Orta' : 'Seyrek';
        const box1Label = `Posidonia oceanica %${seagrassPct.toFixed(1)} (${densityStatus})`;

        ctx.strokeStyle = '#10B981';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(box1X, box1Y, 155, 68);
        ctx.fillStyle = 'rgba(6, 78, 59, 0.88)';
        ctx.fillRect(box1X, box1Y - 18, 215, 18);
        ctx.fillStyle = '#A7F3D0';
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillText(box1Label, box1X + 5, box1Y - 5);

        const box2X = ((320 + forwardOffset * 12) % (w - 200)) + 20;
        const box2Y = h * 0.62;
        const suitabilityPct = Math.min(99.4, Math.max(82.0, 91.5 + Math.sin(forwardOffset + 0.8) * 4.2));
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(box2X, box2Y, 140, 54);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(120, 53, 15, 0.88)';
        ctx.fillRect(box2X, box2Y - 18, 195, 18);
        ctx.fillStyle = '#FDE68A';
        ctx.fillText(
          `Tohumlama Uygunluğu %${suitabilityPct.toFixed(1)}`,
          box2X + 5,
          box2Y - 5
        );
      }

      // Center Seeding Target Reticle
      const cx = w / 2;
      const cy = h / 2 + 12;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 36, cy);
      ctx.lineTo(cx - 12, cy);
      ctx.moveTo(cx + 12, cy);
      ctx.lineTo(cx + 36, cy);
      ctx.moveTo(cx, cy - 36);
      ctx.lineTo(cx, cy - 12);
      ctx.moveTo(cx, cy + 12);
      ctx.lineTo(cx, cy + 36);
      ctx.stroke();

      // Top HUD Ribbon
      ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
      ctx.fillRect(0, 0, w, 30);
      ctx.fillStyle = '#22D3EE';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.fillText(
        `KAMERA-2: SU ALTI AI & TOHUMLAMA | ${cur.vessel_id} | NPU: %${npuPct} | HIZ: ${speedKnots.toFixed(1)} kn | DERİNLİK: ${cur.depth_m.toFixed(1)}m`,
        10,
        19
      );

      // Bottom HUD Ribbon
      ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
      ctx.fillRect(0, h - 26, w, 26);
      ctx.fillStyle = '#A7F3D0';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.fillText(
        `pH: ${cur.ph.toFixed(2)} | DO: ${cur.dissolved_o2_mgl.toFixed(
          2
        )} mg/L | ÇAYIR ÖRTÜSÜ: %${seagrassPct.toFixed(1)} | KAPSÜL: ${cur.capsules_remaining}/200`,
        10,
        h - 9
      );

      animId = requestAnimationFrame(renderUnderwater);
    };

    animId = requestAnimationFrame(renderUnderwater);
    return () => cancelAnimationFrame(animId);
  }, [ledBrightness, showAiBoxes]);

  const handleCaptureSnapshot = (target: 'surface' | 'underwater') => {
    const canvas = target === 'surface' ? surfaceCanvasRef.current : underwaterCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    if (onDeploySeed) {
      onDeploySeed(dataUrl);
    }
    setFlashMessage(
      target === 'surface'
        ? 'Su Üstü Sürüş HUD karesi kaydedildi.'
        : 'Su Altı AI & Tohumlama karesi kaydedildi.'
    );
    setTimeout(() => setFlashMessage(''), 2500);
  };

  const renderSurfaceCard = () => (
    <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
      <div className="px-3 py-1.5 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Navigation className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-semibold text-white">
            Kamera 1 — Su Üstü Sürüş & Seyir Kamerası (WebRTC HUD)
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
            {telemetry.vessel_id} • 30 FPS
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSwapped((s) => !s)}
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 flex items-center gap-1 cursor-pointer"
            title="Kameraları Yer Değiştir"
          >
            <ArrowUpDown className="w-3 h-3" /> Swap
          </button>
          <button
            onClick={() =>
              setFullscreenFeed((f) => (f === 'surface' ? 'none' : 'surface'))
            }
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 flex items-center gap-1 cursor-pointer"
          >
            {fullscreenFeed === 'surface' ? (
              <>
                <Minimize2 className="w-3 h-3" /> Küçült
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" /> Tam Ekran
              </>
            )}
          </button>
        </div>
      </div>
      <canvas
        ref={surfaceCanvasRef}
        width={640}
        height={230}
        className={`w-full block bg-slate-950 ${
          fullscreenFeed === 'surface' ? 'h-[380px]' : 'h-[175px]'
        } object-cover`}
      />
    </div>
  );

  const renderUnderwaterCard = () => (
    <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
      <div className="px-3 py-1.5 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Eye className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-white">
            Kamera 2 — Su Altı AI Gözlem & Tohumlama Kamerası
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
            YOLOv8 AKTİF
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowAiBoxes((b) => !b)}
            className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
              showAiBoxes
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            AI Kutu: {showAiBoxes ? 'AÇIK' : 'KAPALI'}
          </button>
          <button
            onClick={() =>
              setFullscreenFeed((f) => (f === 'underwater' ? 'none' : 'underwater'))
            }
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-slate-300 flex items-center gap-1 cursor-pointer"
          >
            {fullscreenFeed === 'underwater' ? (
              <>
                <Minimize2 className="w-3 h-3" /> Küçült
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" /> Tam Ekran
              </>
            )}
          </button>
        </div>
      </div>
      <canvas
        ref={underwaterCanvasRef}
        width={640}
        height={240}
        className={`w-full block bg-slate-950 ${
          fullscreenFeed === 'underwater' ? 'h-[380px]' : 'h-[185px]'
        } object-cover`}
      />
    </div>
  );

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-lg overflow-hidden flex flex-col">
      <div className="px-3.5 py-2 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-semibold tracking-wider uppercase text-slate-200">
            ÇİFT KAMERA HUD SİSTEMİ ({telemetry.vessel_id} — SU ÜSTÜ SÜRÜŞ + SU ALTI AI)
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-mono text-[11px]">Lümen: %{ledBrightness}</span>
            <input
              type="range"
              min={20}
              max={100}
              value={ledBrightness}
              onChange={(e) => setLedBrightness(Number(e.target.value))}
              className="w-20 accent-cyan-400 cursor-pointer"
            />
          </div>

          {canControl && onDeploySeed && (
            <button
              onClick={() => handleCaptureSnapshot('underwater')}
              className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Kapsül Bırak & Kare Kaydet</span>
            </button>
          )}
        </div>
      </div>

      {flashMessage && (
        <div className="px-3 py-1 bg-emerald-500/20 border-b border-emerald-500/30 text-emerald-300 text-[11px] font-mono">
          ✓ {flashMessage}
        </div>
      )}

      <div className="p-2.5 space-y-2.5">
        {!dualMode ? (
          renderUnderwaterCard()
        ) : fullscreenFeed === 'surface' ? (
          renderSurfaceCard()
        ) : fullscreenFeed === 'underwater' ? (
          renderUnderwaterCard()
        ) : swapped ? (
          <>
            {renderUnderwaterCard()}
            {renderSurfaceCard()}
          </>
        ) : (
          <>
            {renderSurfaceCard()}
            {renderUnderwaterCard()}
          </>
        )}
      </div>
    </div>
  );
};
