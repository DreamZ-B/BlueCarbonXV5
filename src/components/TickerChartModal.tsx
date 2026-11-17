import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  TrendingUp,
  TrendingDown,
  Pause,
  Play,
  Download,
  Camera,
  FileSpreadsheet,
  Activity,
  Layers,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { TelemetryLog, TelemetryMetricKey, StoredDocument } from '../types';

export interface MetricMeta {
  key: TelemetryMetricKey;
  label: string;
  unit: string;
  category: 'environmental' | 'system';
  decimals: number;
  safeMin: number;
  safeMax: number;
  safeRangeText: string;
  color: string;
  evaluateStatus: (val: number) => { label: string; tone: 'optimal' | 'warning' | 'critical' };
}

export const TELEMETRY_METRICS_META: Record<TelemetryMetricKey, MetricMeta> = {
  ph: {
    key: 'ph',
    label: 'Deniz Suyu pH Değeri',
    unit: 'pH',
    category: 'environmental',
    decimals: 2,
    safeMin: 7.9,
    safeMax: 8.35,
    safeRangeText: '7.90 – 8.35 pH',
    color: '#00E5FF',
    evaluateStatus: (v) =>
      v >= 7.95 && v <= 8.35
        ? { label: 'Optimal Alkalinite', tone: 'optimal' }
        : v >= 7.75
        ? { label: 'Hafif Asidifikasyon', tone: 'warning' }
        : { label: 'Asidik Stres Riski', tone: 'critical' },
  },
  dissolved_o2_mgl: {
    key: 'dissolved_o2_mgl',
    label: 'Çözünmüş Oksijen (DO)',
    unit: 'mg/L',
    category: 'environmental',
    decimals: 2,
    safeMin: 6.5,
    safeMax: 9.8,
    safeRangeText: '6.50 – 9.80 mg/L',
    color: '#10B981',
    evaluateStatus: (v) =>
      v >= 7.0
        ? { label: 'Yüksek Oksijen Doygunluğu', tone: 'optimal' }
        : v >= 5.5
        ? { label: 'Orta Doygunluk', tone: 'warning' }
        : { label: 'Hipoksi Tehlikesi', tone: 'critical' },
  },
  temp_c: {
    key: 'temp_c',
    label: 'Su Sıcaklığı (Biyosensör)',
    unit: '°C',
    category: 'environmental',
    decimals: 1,
    safeMin: 18.0,
    safeMax: 25.5,
    safeRangeText: '18.0 – 25.5 °C',
    color: '#F59E0B',
    evaluateStatus: (v) =>
      v >= 18 && v <= 25.5
        ? { label: 'Normal Termoklin', tone: 'optimal' }
        : v <= 27.5
        ? { label: 'Termal Isınma', tone: 'warning' }
        : { label: 'Termal Stres Eşiği', tone: 'critical' },
  },
  turbidity_ntu: {
    key: 'turbidity_ntu',
    label: 'Su Bulanıklığı (Turbidity)',
    unit: 'NTU',
    category: 'environmental',
    decimals: 2,
    safeMin: 0.4,
    safeMax: 3.5,
    safeRangeText: '0.40 – 3.50 NTU',
    color: '#38BDF8',
    evaluateStatus: (v) =>
      v <= 2.5
        ? { label: 'Berrak Su / Yüksek Işık', tone: 'optimal' }
        : v <= 4.5
        ? { label: 'Orta Tortu Yoğunluğu', tone: 'warning' }
        : { label: 'Yüksek Bulanıklık', tone: 'critical' },
  },
  depth_m: {
    key: 'depth_m',
    label: 'Dip Derinliği (Sonar)',
    unit: 'm',
    category: 'environmental',
    decimals: 1,
    safeMin: 3.5,
    safeMax: 25.0,
    safeRangeText: '3.5 – 25.0 m (Posidonia Zonu)',
    color: '#818CF8',
    evaluateStatus: (v) =>
      v >= 4.0 && v <= 24.0
        ? { label: 'Fotik Çayır Zonu', tone: 'optimal' }
        : v >= 2.2
        ? { label: 'Sığ Kıyı Bandı', tone: 'warning' }
        : { label: 'Kritik Sığ Su Riski', tone: 'critical' },
  },
  battery_pct: {
    key: 'battery_pct',
    label: 'LiFePO4 Batarya Doluluğu',
    unit: '%',
    category: 'system',
    decimals: 1,
    safeMin: 25.0,
    safeMax: 100.0,
    safeRangeText: '%25.0 – %100.0 (RTL > %15)',
    color: '#22C55E',
    evaluateStatus: (v) =>
      v >= 35
        ? { label: 'Nominal Deşarj Eğrisi', tone: 'optimal' }
        : v >= 20
        ? { label: 'Kıyı Dönüş Eşiği Yakın', tone: 'warning' }
        : { label: 'Acil Batarya Değişimi / RTL', tone: 'critical' },
  },
  solar_watt: {
    key: 'solar_watt',
    label: 'Solar Panel Üretimi (MPPT)',
    unit: 'W',
    category: 'system',
    decimals: 0,
    safeMin: 60,
    safeMax: 185,
    safeRangeText: '60 – 185 W',
    color: '#FBBF24',
    evaluateStatus: (v) =>
      v >= 90
        ? { label: 'Yüksek MPPT Şarj Verimi', tone: 'optimal' }
        : v >= 45
        ? { label: 'Parçalı Bulutlu Üretim', tone: 'warning' }
        : { label: 'Düşük Solar Kazanç', tone: 'critical' },
  },
  npu_usage_pct: {
    key: 'npu_usage_pct',
    label: 'Gemstone O1 NPU AI Yükü',
    unit: '%',
    category: 'system',
    decimals: 0,
    safeMin: 25,
    safeMax: 85,
    safeRangeText: '%25 – %85 (YOLOv8 + Kamera)',
    color: '#A855F7',
    evaluateStatus: (v) =>
      v <= 80
        ? { label: 'Gerçek Zamanlı Çıkarım Aktif', tone: 'optimal' }
        : v <= 92
        ? { label: 'Yoğun Tensor Yükü', tone: 'warning' }
        : { label: 'Termal Throttling Sınırı', tone: 'critical' },
  },
  rssi_dbm: {
    key: 'rssi_dbm',
    label: '4G / RF Telemetri Sinyali (RSSI)',
    unit: 'dBm',
    category: 'system',
    decimals: 0,
    safeMin: -82,
    safeMax: -45,
    safeRangeText: '-45 dBm ile -82 dBm arası',
    color: '#F97316',
    evaluateStatus: (v) =>
      v >= -75
        ? { label: 'TamBant Düşük Gecikme', tone: 'optimal' }
        : v >= -85
        ? { label: 'Orta Sinyal Kalitesi', tone: 'warning' }
        : { label: 'Edge Buffer Kuyruklama', tone: 'critical' },
  },
};

interface TickerChartModalProps {
  metricKey: TelemetryMetricKey;
  history: TelemetryLog[];
  fleetHistory: Record<string, TelemetryLog[]>;
  activeVesselId: string;
  onSelectMetric: (key: TelemetryMetricKey) => void;
  onClose: () => void;
  onDocumentSaved?: (doc: StoredDocument) => void;
}

export const TickerChartModal: React.FC<TickerChartModalProps> = ({
  metricKey,
  history,
  fleetHistory,
  activeVesselId,
  onSelectMetric,
  onClose,
  onDocumentSaved,
}) => {
  const meta = TELEMETRY_METRICS_META[metricKey];
  const [timeframeSec, setTimeframeSec] = useState<number>(60); // 60, 300, 900, 9999
  const [compareMultiDrone, setCompareMultiDrone] = useState<boolean>(false);
  const [streamPaused, setStreamPaused] = useState<boolean>(false);
  const [frozenHistory, setFrozenHistory] = useState<TelemetryLog[]>(history);
  const [frozenFleetHistory, setFrozenFleetHistory] = useState<Record<string, TelemetryLog[]>>(fleetHistory);
  const [exportNotice, setExportNotice] = useState<string>('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!streamPaused) {
      setFrozenHistory(history);
      setFrozenFleetHistory(fleetHistory);
    }
  }, [history, fleetHistory, streamPaused]);

  const activeSeries = useMemo(() => {
    const vesselLogs = frozenFleetHistory[activeVesselId] || frozenHistory;
    if (!vesselLogs || vesselLogs.length === 0) return frozenHistory.slice(-timeframeSec);
    return vesselLogs.slice(-timeframeSec);
  }, [frozenFleetHistory, activeVesselId, frozenHistory, timeframeSec]);

  const stats = useMemo(() => {
    const values = activeSeries
      .map((item) => Number(item[metricKey]))
      .filter((v) => Number.isFinite(v));

    if (values.length === 0) {
      return {
        current: 0,
        first: 0,
        delta: 0,
        deltaPct: 0,
        min: 0,
        max: 0,
        ma30: 0,
      };
    }

    const current = values[values.length - 1];
    const first = values[0];
    const delta = current - first;
    const deltaPct = first !== 0 ? (delta / Math.abs(first)) * 100 : 0;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const last30 = values.slice(-30);
    const ma30 = last30.reduce((acc, v) => acc + v, 0) / last30.length;

    return { current, first, delta, deltaPct, min, max, ma30 };
  }, [activeSeries, metricKey]);

  // Draw High-Frequency Financial Ticker Chart on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#040914';
    ctx.fillRect(0, 0, w, h);

    const padLeft = 58;
    const padRight = 78;
    const padTop = 26;
    const padBottom = 34;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;

    // Collect min/max across either single vessel or all compared vessels
    let allValues: number[] = [];
    if (compareMultiDrone) {
      Object.values(frozenFleetHistory).forEach((arr) => {
        arr.slice(-timeframeSec).forEach((row) => {
          const val = Number(row[metricKey]);
          if (Number.isFinite(val)) allValues.push(val);
        });
      });
    } else {
      allValues = activeSeries.map((r) => Number(r[metricKey])).filter((v) => Number.isFinite(v));
    }

    if (allValues.length === 0) allValues = [meta.safeMin, meta.safeMax];

    const rawMin = Math.min(...allValues);
    const rawMax = Math.max(...allValues);
    const spread = Math.max(0.05, (rawMax - rawMin) * 0.25);
    const yMin = rawMin - spread;
    const yMax = rawMax + spread;

    const toY = (val: number) => {
      const ratio = (val - yMin) / Math.max(0.0001, yMax - yMin);
      return padTop + plotH - ratio * plotH;
    };

    // Horizontal & Vertical Grid
    ctx.strokeStyle = 'rgba(30, 58, 95, 0.35)';
    ctx.lineWidth = 1;
    const rows = 5;
    for (let i = 0; i <= rows; i++) {
      const y = padTop + (plotH / rows) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();

      const labelVal = yMax - ((yMax - yMin) / rows) * i;
      ctx.fillStyle = '#64748B';
      ctx.font = '11px JetBrains Mono, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(labelVal.toFixed(meta.decimals), padLeft - 8, y + 4);
    }

    const cols = 6;
    for (let j = 0; j <= cols; j++) {
      const x = padLeft + (plotW / cols) * j;
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
      ctx.stroke();
    }

    // Safe threshold shaded band
    const safeTopY = Math.max(padTop, Math.min(padTop + plotH, toY(meta.safeMax)));
    const safeBotY = Math.max(padTop, Math.min(padTop + plotH, toY(meta.safeMin)));
    if (safeBotY > safeTopY) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.05)';
      ctx.fillRect(padLeft, safeTopY, plotW, safeBotY - safeTopY);
    }

    const drawSeries = (logs: TelemetryLog[], strokeColor: string, isPrimary: boolean) => {
      if (logs.length === 0) return;
      const pts = logs.map((item, idx) => {
        const x =
          logs.length === 1
            ? padLeft + plotW
            : padLeft + (idx / (logs.length - 1)) * plotW;
        const y = toY(Number(item[metricKey]));
        return { x, y, val: Number(item[metricKey]), ts: item.timestamp };
      });

      if (isPrimary) {
        const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
        grad.addColorStop(0, `${strokeColor}44`);
        grad.addColorStop(1, `${strokeColor}02`);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, padTop + plotH);
        pts.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.lineTo(pts[pts.length - 1].x, padTop + plotH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      ctx.beginPath();
      pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isPrimary ? 2.5 : 1.75;
      ctx.stroke();

      const last = pts[pts.length - 1];
      if (isPrimary && last) {
        // Horizontal dashed Current Value Line (Ticker Reference Line)
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(padLeft, last.y);
        ctx.lineTo(w - padRight, last.y);
        ctx.stroke();
        ctx.restore();

        // Price/Value Tag on Right Axis
        ctx.fillStyle = strokeColor;
        ctx.fillRect(w - padRight + 4, last.y - 10, padRight - 8, 20);
        ctx.fillStyle = '#030816';
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(
          `${last.val.toFixed(meta.decimals)} ${meta.unit}`,
          w - padRight + 8,
          last.y + 4
        );

        // Pulsing latest dot
        ctx.beginPath();
        ctx.arc(last.x, last.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = `${strokeColor}44`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(last.x, last.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = strokeColor;
        ctx.fill();
      }
    };

    if (compareMultiDrone) {
      const palette = ['#FF6B00', '#00B4D8', '#10B981', '#A855F7', '#F59E0B', '#EC4899', '#38BDF8', '#22C55E'];
      Object.entries(frozenFleetHistory).forEach(([vId, logs], idx) => {
        const sliced = logs.slice(-timeframeSec);
        const vesselColor = logs[logs.length - 1]?.vessel_color || palette[idx % palette.length];
        drawSeries(sliced, vesselColor, vId === activeVesselId);
      });
    } else {
      drawSeries(activeSeries, meta.color, true);
    }

    // Bottom X-axis timestamps
    if (activeSeries.length > 1) {
      ctx.fillStyle = '#64748B';
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      const step = Math.max(1, Math.floor((activeSeries.length - 1) / 4));
      for (let idx = 0; idx < activeSeries.length; idx += step) {
        const x = padLeft + (idx / (activeSeries.length - 1)) * plotW;
        const timeStr = new Date(activeSeries[idx].timestamp).toLocaleTimeString('tr-TR');
        ctx.fillText(timeStr, x, h - 10);
      }
    }
  }, [activeSeries, frozenFleetHistory, compareMultiDrone, timeframeSec, metricKey, meta, activeVesselId]);

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');

    try {
      const res = await fetch('/api/reports/save-png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Canlı Sensör Grafiği — ${meta.label} (${activeVesselId})`,
          mission_id: activeSeries[activeSeries.length - 1]?.mission_id || 'MSN-12',
          dataUrl,
        }),
      });
      const data = await res.json();
      if (data.document && onDocumentSaved) {
        onDocumentSaved(data.document);
      }
    } catch {
      // Fallback direct download
    }

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `BCX_SensorChart_${metricKey}_${activeVesselId}_${Date.now()}.png`;
    link.click();
    setExportNotice('Grafik PNG formatında Kurumsal Rapor Arşivine kaydedildi ve cihazınıza indirildi.');
    setTimeout(() => setExportNotice(''), 3500);
  };

  const handleExportTable = async (format: 'xlsx' | 'csv') => {
    try {
      const missionId = activeSeries[activeSeries.length - 1]?.mission_id || 'MSN-12';
      const res = await fetch('/api/reports/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mission_id: missionId,
          format,
          title: `${meta.label} Canlı Veri Kayıt Tablosu (${activeVesselId})`,
        }),
      });
      const data = await res.json();
      if (data.document) {
        if (onDocumentSaved) onDocumentSaved(data.document);
        const a = document.createElement('a');
        a.href = data.document.download_url;
        a.download = data.document.file_name;
        a.click();
        setExportNotice(
          `${format.toUpperCase()} dosyası Kurumsal Rapor Arşivine kaydedildi ve cihazınıza indirildi.`
        );
        setTimeout(() => setExportNotice(''), 3500);
      }
    } catch {
      // ignore
    }
  };

  // Build table rows (newest first) with delta against previous reading
  const tableRows = useMemo(() => {
    const combined = compareMultiDrone
      ? Object.values(frozenFleetHistory)
          .flat()
          .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
          .slice(-80)
      : activeSeries.slice(-60);

    return combined
      .map((item, idx, arr) => {
        const val = Number(item[metricKey]);
        const prev = idx > 0 ? Number(arr[idx - 1][metricKey]) : val;
        const diff = val - prev;
        const evalResult = meta.evaluateStatus(val);
        return {
          row: item,
          val,
          diff,
          evalResult,
        };
      })
      .reverse();
  }, [activeSeries, frozenFleetHistory, compareMultiDrone, metricKey, meta]);

  const currentEval = meta.evaluateStatus(stats.current);

  return (
    <div
      style={{ zIndex: 99999 }}
      className="fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 lg:p-6"
    >
      <div className="w-full max-w-6xl bg-[#070E1C] border border-cyan-500/30 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Bar */}
        <div className="px-5 py-3.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-3 h-8 rounded-sm"
              style={{ backgroundColor: meta.color }}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                  CANLI SENSÖR GRAFİĞİ & ZAMAN SERİSİ KAYITLARI (1 Hz STREAM)
                </span>
                <span className="text-xs font-mono text-slate-400">
                  Araç: <strong className="text-white">{activeVesselId}</strong>
                </span>
              </div>
              <h2 className="text-lg font-bold text-white tracking-tight mt-0.5">
                {meta.label} ({meta.unit})
              </h2>
            </div>
          </div>

          {/* Quick Metric Switcher Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(TELEMETRY_METRICS_META) as TelemetryMetricKey[]).map((k) => {
              const m = TELEMETRY_METRICS_META[k];
              const active = k === metricKey;
              return (
                <button
                  key={k}
                  onClick={() => onSelectMetric(k)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors border ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50 font-semibold'
                      : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {k === 'dissolved_o2_mgl'
                    ? 'O2'
                    : k === 'turbidity_ntu'
                    ? 'NTU'
                    : k === 'battery_pct'
                    ? 'LiFePO4'
                    : k === 'npu_usage_pct'
                    ? 'NPU'
                    : k === 'solar_watt'
                    ? 'Solar'
                    : k === 'rssi_dbm'
                    ? 'RSSI'
                    : k.toUpperCase()}
                </button>
              );
            })}
            <button
              onClick={onClose}
              className="ml-2 p-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700"
              title="Paneli Kapat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* SECTION A: Financial Ticker Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] text-slate-400">Anlık Değer (Canlı)</div>
              <div className="text-2xl font-bold font-mono text-white mt-0.5 flex items-baseline gap-1.5">
                <span style={{ color: meta.color }}>
                  {stats.current.toFixed(meta.decimals)}
                </span>
                <span className="text-xs text-slate-400">{meta.unit}</span>
              </div>
              <div className="text-[10px] font-mono text-emerald-400 mt-1">
                ● 1 Hz Canlı Akış Aktif
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] text-slate-400">Görev Başlangıcına Göre Δ</div>
              <div
                className={`text-xl font-bold font-mono mt-0.5 flex items-center gap-1.5 ${
                  stats.delta >= 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {stats.delta >= 0 ? (
                  <TrendingUp className="w-4 h-4" />
                ) : (
                  <TrendingDown className="w-4 h-4" />
                )}
                <span>
                  {stats.delta >= 0 ? '+' : ''}
                  {stats.delta.toFixed(meta.decimals)} {meta.unit}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-1">
                Değişim Oranı: {stats.deltaPct >= 0 ? '+' : ''}
                {stats.deltaPct.toFixed(2)}%
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] text-slate-400">Min / Maks (Seçili Aralık)</div>
              <div className="text-base font-bold font-mono text-slate-200 mt-1">
                <span className="text-cyan-400">{stats.min.toFixed(meta.decimals)}</span>
                <span className="text-slate-500 mx-1.5">/</span>
                <span className="text-amber-400">{stats.max.toFixed(meta.decimals)}</span>
                <span className="text-xs text-slate-400 ml-1">{meta.unit}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-1">
                Genlik: {(stats.max - stats.min).toFixed(meta.decimals)} {meta.unit}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] text-slate-400">30 Sn Hareketli Ortalama (MA-30)</div>
              <div className="text-xl font-bold font-mono text-cyan-300 mt-0.5">
                {stats.ma30.toFixed(meta.decimals)}{' '}
                <span className="text-xs text-slate-400">{meta.unit}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-1">
                Filtrelenmiş Trend Değeri
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[11px] text-slate-400">Güvenli Eşik & Durum</div>
              <div className="text-xs font-mono text-slate-200 mt-1">{meta.safeRangeText}</div>
              <div
                className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded ${
                  currentEval.tone === 'optimal'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : currentEval.tone === 'warning'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}
              >
                {currentEval.tone === 'optimal' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {currentEval.label}
              </div>
            </div>
          </div>

          {/* Chart Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-lg border border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400 mr-1 flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-cyan-400" /> Zaman Aralığı:
              </span>
              {[
                { label: 'Son 1 Dk (60sn)', sec: 60 },
                { label: 'Son 5 Dk', sec: 300 },
                { label: 'Son 15 Dk', sec: 900 },
                { label: 'Tüm Görev', sec: 9999 },
              ].map((tf) => (
                <button
                  key={tf.sec}
                  onClick={() => setTimeframeSec(tf.sec)}
                  className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                    timeframeSec === tf.sec
                      ? 'bg-cyan-500 text-slate-950 font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Multi-Drone Comparison Toggle */}
              <button
                onClick={() => setCompareMultiDrone((prev) => !prev)}
                className={`px-3 py-1.5 rounded text-xs font-mono flex items-center gap-1.5 border transition-colors ${
                  compareMultiDrone
                    ? 'bg-purple-500/20 text-purple-200 border-purple-400/50 font-semibold'
                    : 'bg-slate-800/90 text-slate-300 border-slate-700 hover:border-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                {compareMultiDrone
                  ? `Çoklu Drone Karşılaştırması: AÇIK (${Object.keys(frozenFleetHistory).length} Katamaran)`
                  : 'Çoklu Drone Karşılaştırması (Swarm Overlay)'}
              </button>

              <button
                onClick={() => setStreamPaused((p) => !p)}
                className={`px-3 py-1.5 rounded text-xs font-mono flex items-center gap-1.5 border ${
                  streamPaused
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {streamPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5" /> Akışı Sürdür
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" /> Akışı Duraklat (İnceleme)
                  </>
                )}
              </button>

              <button
                onClick={handleDownloadPng}
                className="px-3 py-1.5 rounded text-xs font-mono bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" /> Grafiği .PNG İndir
              </button>
            </div>
          </div>

          {/* Canvas Sensor Time-Series Chart */}
          <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#040914]">
            <canvas
              ref={canvasRef}
              width={1060}
              height={300}
              className="w-full h-[280px] block"
            />
            {compareMultiDrone && (
              <div className="absolute top-3 left-16 flex flex-wrap items-center gap-3 bg-slate-950/85 px-3 py-1.5 rounded border border-slate-800 text-[11px] font-mono">
                {Object.entries(frozenFleetHistory).map(([vId, logs], idx) => {
                  const palette = ['#FF6B00', '#00B4D8', '#10B981', '#A855F7', '#F59E0B', '#EC4899'];
                  const dotColor = logs[logs.length - 1]?.vessel_color || palette[idx % palette.length];
                  return (
                    <span key={vId} className="flex items-center gap-1.5 text-slate-200">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: dotColor }} />
                      {vId}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {exportNotice && (
            <div className="px-4 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-mono">
              ✓ {exportNotice}
            </div>
          )}

          {/* SECTION B: Live Corporate Data Log Table */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <span>Bölüm B — Canlı Sensör Veri Kayıt Tablosu</span>
                  <span className="text-[11px] font-mono text-cyan-400">
                    ({tableRows.length} satır gösteriliyor)
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  Kurumsal veri arşivine her saniye anlık kaydedilen yüksek çözünürlüklü sensör kayıtları
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportTable('xlsx')}
                  className="px-3 py-1.5 rounded text-xs font-mono bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Tabloyu .XLSX İndir
                </button>
                <button
                  onClick={() => handleExportTable('csv')}
                  className="px-3 py-1.5 rounded text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> .CSV İndir
                </button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-950/90 sticky top-0 text-[11px] font-mono uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Zaman Damgası (ms)</th>
                    <th className="py-2.5 px-3">Araç ID</th>
                    <th className="py-2.5 px-3">Enlem / Boylam (GPS)</th>
                    <th className="py-2.5 px-3">Ölçülen Değer</th>
                    <th className="py-2.5 px-3">Önceki Fark (Δ)</th>
                    <th className="py-2.5 px-3">Ekolojik / Sistem Durumu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                  {tableRows.map(({ row, val, diff, evalResult }, i) => {
                    const d = new Date(row.timestamp);
                    const timeStr = `${d.toLocaleTimeString('tr-TR')}.${String(
                      d.getMilliseconds()
                    ).padStart(3, '0')}`;
                    return (
                      <tr
                        key={`${row.vessel_id}-${row.timestamp}-${i}`}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2 px-3 text-slate-300">{timeStr}</td>
                        <td className="py-2 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                            {row.vessel_id}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-400">
                          {row.lat.toFixed(5)}°N, {row.lon.toFixed(5)}°E
                        </td>
                        <td className="py-2 px-3 font-bold text-white">
                          {val.toFixed(meta.decimals)} {meta.unit}
                        </td>
                        <td
                          className={`py-2 px-3 ${
                            diff > 0
                              ? 'text-emerald-400'
                              : diff < 0
                              ? 'text-amber-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {diff >= 0 ? '+' : ''}
                          {diff.toFixed(meta.decimals)} {meta.unit}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] ${
                              evalResult.tone === 'optimal'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : evalResult.tone === 'warning'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {evalResult.label}
                          </span>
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
    </div>
  );
};
