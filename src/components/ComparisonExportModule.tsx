import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Download,
  Share2,
  Sparkles,
  FolderArchive,
  Trash2,
  SlidersHorizontal,
  Globe,
  CheckCircle2,
} from 'lucide-react';
import type { Mission, StoredDocument } from '../types';

interface ComparisonExportModuleProps {
  missions: Mission[];
  documents: StoredDocument[];
  isPublicMode?: boolean;
  onRefreshDocuments: () => Promise<void>;
}

export const ComparisonExportModule: React.FC<ComparisonExportModuleProps> = ({
  missions,
  documents,
  isPublicMode = false,
  onRefreshDocuments,
}) => {
  const [missionAId, setMissionAId] = useState<string>(missions[missions.length - 1]?.id || 'MSN-11');
  const [missionBId, setMissionBId] = useState<string>(missions[0]?.id || 'MSN-12');
  const [splitSliderPct, setSplitSliderPct] = useState<number>(52);
  const [aiReportText, setAiReportText] = useState<string>('');
  const [aiModelUsed, setAiModelUsed] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mA = missions.find((m) => m.id === missionAId) || missions[0];
  const mB = missions.find((m) => m.id === missionBId) || missions[1] || missions[0];

  if (!mA || !mB) return null;

  const deltaSeagrass = Number((mB.avg_seagrass_pct - mA.avg_seagrass_pct).toFixed(1));
  const deltaTurbidity = Number((mB.avg_turbidity - mA.avg_turbidity).toFixed(2));
  const deltaO2 = Number((mB.avg_o2 - mA.avg_o2).toFixed(2));
  const deltaPh = Number((mB.avg_ph - mA.avg_ph).toFixed(2));
  const deltaCarbon = Number((mB.estimated_carbon_tco2 - mA.estimated_carbon_tco2).toFixed(1));

  // Generate high-resolution watermarked comparison chart image on a hidden canvas for PNG export
  const buildComparisonChartDataUrl = (): string => {
    const canvas = chartCanvasRef.current || document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Background
    ctx.fillStyle = '#0A2540';
    ctx.fillRect(0, 0, 960, 540);

    // Draw official circular BlueCarbonX emblem
    ctx.save();
    ctx.translate(58, 52);
    const arcs = [
      { r: 22, color: '#00B4D8' },
      { r: 16, color: '#10B981' },
      { r: 10, color: '#38BDF8' },
    ];
    arcs.forEach((arc) => {
      ctx.beginPath();
      ctx.arc(0, 0, arc.r, Math.PI * 1.05, Math.PI * 1.9);
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 3;
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(-24, 6);
    ctx.quadraticCurveTo(-8, -2, 0, 6);
    ctx.quadraticCurveTo(10, 14, 24, 4);
    ctx.strokeStyle = '#00B4D8';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();

    // Header
    ctx.fillStyle = '#00B4D8';
    ctx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('BlueCarbonX — Karşılaştırmalı Mavi Karbon & Su Kalitesi Analizi', 96, 48);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '13px "JetBrains Mono", monospace';
    ctx.fillText(`Tarih A: ${mA.title}   vs.   Tarih B: ${mB.title}`, 96, 74);

    // Draw 4 Bar Comparison Groups
    const metrics = [
      { label: 'Deniz Çayırı (%)', valA: mA.avg_seagrass_pct, valB: mB.avg_seagrass_pct, max: 100 },
      { label: 'Mavi Karbon (tCO2e)', valA: mA.estimated_carbon_tco2, valB: mB.estimated_carbon_tco2, max: 60 },
      { label: 'Çözünmüş O2 (mg/L)', valA: mA.avg_o2, valB: mB.avg_o2, max: 12 },
      { label: 'Bulanıklık (NTU)', valA: mA.avg_turbidity, valB: mB.avg_turbidity, max: 6 },
    ];

    metrics.forEach((item, idx) => {
      const baseX = 70 + idx * 215;
      const baseY = 420;
      const maxH = 260;

      const hA = Math.min(maxH, (item.valA / item.max) * maxH);
      const hB = Math.min(maxH, (item.valB / item.max) * maxH);

      // Bar A (Before / Date A)
      ctx.fillStyle = '#475569';
      ctx.fillRect(baseX, baseY - hA, 54, hA);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = 'bold 13px "JetBrains Mono", monospace';
      ctx.fillText(String(item.valA), baseX + 8, baseY - hA - 10);

      // Bar B (After / Date B)
      ctx.fillStyle = '#10B981';
      ctx.fillRect(baseX + 66, baseY - hB, 54, hB);
      ctx.fillStyle = '#10B981';
      ctx.fillText(String(item.valB), baseX + 74, baseY - hB - 10);

      // Label
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(item.label, baseX - 4, baseY + 28);
    });

    // Watermark Footer
    ctx.fillStyle = '#071626';
    ctx.fillRect(0, 480, 960, 60);
    ctx.fillStyle = '#00B4D8';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.fillText(
      `BLUECARBONX VERIFIED TELEMETRY · DELTA KARBON: +${deltaCarbon} tCO2e · TARİH: ${new Date().toISOString().slice(0, 10)}`,
      36,
      516
    );

    return canvas.toDataURL('image/png');
  };

  const handleGenerateAiEsgReport = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'esg_report',
          compareMissionId: mA.id,
          missionId: mB.id,
        }),
      });
      const data = await res.json();
      if (data.text) {
        setAiReportText(data.text);
        setAiModelUsed(data.modelUsed || 'BlueCarbonX AI');
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleExport = async (format: 'xlsx' | 'csv' | 'pdf' | 'png' | 'geojson' | 'kml') => {
    setExportingFormat(format);
    try {
      const imageDataUrl = format === 'png' ? buildComparisonChartDataUrl() : undefined;
      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          missionAId: mA.id,
          missionBId: mB.id,
          aiSummaryText: aiReportText || undefined,
          imageDataUrl,
          createdBy: isPublicMode ? 'Vatandaş Portalı Kullanıcısı' : 'Operatör & Analitik Motoru',
        }),
      });
      const data = await res.json();
      if (data.success && data.document) {
        await onRefreshDocuments();
        // Trigger browser download immediately
        const link = document.createElement('a');
        link.href = data.document.download_url;
        link.download = data.document.file_name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        setExportToast(
          `${data.document.file_name} cihazınıza indirildi ve Kurumsal Rapor Arşivine kaydedildi.`
        );
        setTimeout(() => setExportToast(null), 5000);
      }
    } finally {
      setExportingFormat(null);
    }
  };

  const handleWebShare = async () => {
    const shareData = {
      title: `BlueCarbonX — ${mB.region_name} Deniz Sağlığı Karşılaştırması`,
      text: `${mB.region_name} sahasında deniz çayırı yoğunluğu %${mA.avg_seagrass_pct} seviyesinden %${mB.avg_seagrass_pct} seviyesine yükseldi (+${deltaCarbon} tCO2e Mavi Karbon).`,
      url: window.location.href,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // User dismissed share sheet
      }
    } else {
      await handleExport('png');
    }
  };

  const handleDeleteDocument = async (id: string) => {
    await fetch(`/api/documents/${id}`, { method: 'DELETE' });
    await onRefreshDocuments();
  };

  return (
    <div className="space-y-6">
      <canvas ref={chartCanvasRef} className="hidden" />

      {/* 1. Mission / Temporal Selector Bar (Date A vs. Date B) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#102E4A] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Zamansal ve Bölgesel Veri Karşılaştırma Motoru (Tarih A vs. Tarih B)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              İki farklı tarihteki veya koydaki tarama ve mikro-tohumlama görevlerini seçerek değişim (Δ) analizini inceleyin ve dışa aktarın.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-[320px] lg:min-w-[520px]">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Baz Görev / Tarih A (Öncesi):
              </label>
              <select
                value={missionAId}
                onChange={(e) => setMissionAId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {missions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.start_time.slice(0, 10)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Karşılaştırılan Görev / Tarih B (Sonrası):
              </label>
              <select
                value={missionBId}
                onChange={(e) => setMissionBId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {missions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.start_time.slice(0, 10)})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Delta (Δ) Key Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-[#071626] p-3.5 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Deniz Çayırı Değişimi (Δ)</div>
            <div className="mt-1 text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {deltaSeagrass >= 0 ? `+${deltaSeagrass}%` : `${deltaSeagrass}%`}
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums">
              %{mA.avg_seagrass_pct} → %{mB.avg_seagrass_pct}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#071626] p-3.5 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Ek Mavi Karbon (Δ tCO2e)</div>
            <div className="mt-1 text-xl font-mono font-bold text-[#00B4D8] tabular-nums">
              {deltaCarbon >= 0 ? `+${deltaCarbon}` : deltaCarbon} <span className="text-xs">tCO2e</span>
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums">
              {mA.estimated_carbon_tco2} → {mB.estimated_carbon_tco2} tCO2e
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#071626] p-3.5 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Bulanıklık Değişimi (Δ NTU)</div>
            <div className="mt-1 text-xl font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {deltaTurbidity > 0 ? `+${deltaTurbidity}` : deltaTurbidity} <span className="text-xs">NTU</span>
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums">
              {mA.avg_turbidity} → {mB.avg_turbidity} NTU
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#071626] p-3.5 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">Çözünmüş Oksijen (Δ O2)</div>
            <div className="mt-1 text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
              {deltaO2 >= 0 ? `+${deltaO2}` : deltaO2} <span className="text-xs">mg/L</span>
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums">
              {mA.avg_o2} → {mB.avg_o2} mg/L
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#071626] p-3.5 border border-slate-200 dark:border-slate-800 col-span-2 lg:col-span-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">pH &amp; Atılan Kapsül</div>
            <div className="mt-1 text-xl font-mono font-bold text-[#FF6B00] tabular-nums">
              {mB.capsules_deployed} <span className="text-xs">Kapsül</span>
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-500 tabular-nums">
              Δ pH: {deltaPh >= 0 ? `+${deltaPh}` : deltaPh}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Split-Screen Heatmap Slider & Side-by-Side Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Split-Screen Slider Visual Heatmap Comparison */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#102E4A] p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#00B4D8]" />
                <span>Kaydırmalı Isı Haritası Kıyaslama (Split-Screen Slider)</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Çubuğu sağa-sola kaydırarak tohumlama öncesi ve sonrası deniz çayırı yoğunluk değişimini inceleyin.
              </p>
            </div>
            <span className="font-mono text-xs text-[#00B4D8] tabular-nums">%{splitSliderPct}</span>
          </div>

          {/* Interactive Split-Screen Viewport */}
          <div className="relative h-64 w-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 select-none bg-[#061829]">
            {/* AFTER (Right / Full Underlay): High Density Green Posidonia Heatmap */}
            <div className="absolute inset-0 bg-gradient-to-br from-[#072238] via-[#063847] to-[#064E3B] p-4 flex flex-col justify-between">
              <div className="flex justify-end">
                <span className="text-xs font-mono font-bold text-emerald-300 bg-black/50 px-2.5 py-1 rounded-md">
                  SONRASI: {mB.id} (Yoğunluk %{mB.avg_seagrass_pct})
                </span>
              </div>
              <svg viewBox="0 0 400 180" className="w-full h-36 opacity-90">
                <circle cx="110" cy="95" r="65" fill="#10B981" fillOpacity="0.45" />
                <circle cx="210" cy="80" r="75" fill="#10B981" fillOpacity="0.55" />
                <circle cx="305" cy="100" r="62" fill="#00B4D8" fillOpacity="0.48" />
                <polyline
                  points="30,130 95,60 165,125 235,55 310,120 370,65"
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
              </svg>
              <div className="text-right text-xs font-mono text-emerald-200">
                Karbon: {mB.estimated_carbon_tco2} tCO2e · Bulanıklık: {mB.avg_turbidity} NTU
              </div>
            </div>

            {/* BEFORE (Left Clipped Overlay): Sparse Yellow/Amber Heatmap */}
            <div
              className="absolute inset-y-0 left-0 overflow-hidden bg-gradient-to-br from-[#1E293B] via-[#33271A] to-[#3B1D1D] border-r-2 border-white"
              style={{ width: `${splitSliderPct}%` }}
            >
              <div className="w-[540px] h-full p-4 flex flex-col justify-between">
                <div>
                  <span className="text-xs font-mono font-bold text-amber-300 bg-black/50 px-2.5 py-1 rounded-md">
                    ÖNCESİ: {mA.id} (Yoğunluk %{mA.avg_seagrass_pct})
                  </span>
                </div>
                <svg viewBox="0 0 400 180" className="w-full h-36 opacity-85">
                  <circle cx="110" cy="95" r="45" fill="#F59E0B" fillOpacity="0.4" />
                  <circle cx="210" cy="80" r="48" fill="#EF4444" fillOpacity="0.35" />
                  <circle cx="305" cy="100" r="38" fill="#F59E0B" fillOpacity="0.38" />
                </svg>
                <div className="text-xs font-mono text-amber-200">
                  Karbon: {mA.estimated_carbon_tco2} tCO2e · Bulanıklık: {mA.avg_turbidity} NTU
                </div>
              </div>
            </div>
          </div>

          <input
            type="range"
            min={5}
            max={95}
            value={splitSliderPct}
            onChange={(e) => setSplitSliderPct(Number(e.target.value))}
            className="w-full accent-[#00B4D8] cursor-pointer"
          />
        </div>

        {/* Multi-Metric Visual Bar Chart Comparison */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#102E4A] p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Çoklu Görev / Bölge Performans Grafiği
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {mA.region_name} vs. {mB.region_name} temel su kalitesi ve restorasyon göstergeleri.
              </p>
            </div>
            <button
              onClick={handleWebShare}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#00B4D8]"
            >
              <Share2 className="w-3.5 h-3.5 text-[#00B4D8]" />
              <span>Paylaş</span>
            </button>
          </div>

          <div className="space-y-3.5 my-auto">
            {[
              {
                label: 'Deniz Çayırı Kaplama Oranı (%)',
                valA: mA.avg_seagrass_pct,
                valB: mB.avg_seagrass_pct,
                max: 100,
                unit: '%',
              },
              {
                label: 'Tahmini Mavi Karbon Tutulumu (tCO2e)',
                valA: mA.estimated_carbon_tco2,
                valB: mB.estimated_carbon_tco2,
                max: 60,
                unit: 'tCO2e',
              },
              {
                label: 'Çözünmüş Oksijen Seviyesi (mg/L)',
                valA: mA.avg_o2,
                valB: mB.avg_o2,
                max: 10,
                unit: 'mg/L',
              },
              {
                label: 'Su Berraklığı / Bulanıklık (NTU - Düşük Daha İyi)',
                valA: mA.avg_turbidity,
                valB: mB.avg_turbidity,
                max: 5,
                unit: 'NTU',
              },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{row.label}</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    Öncesi: {row.valA} {row.unit} · Sonrası:{' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      {row.valB} {row.unit}
                    </strong>
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#071626] overflow-hidden">
                    <div
                      className="h-full bg-slate-400 dark:bg-slate-600 rounded-full"
                      style={{ width: `${Math.min(100, (row.valA / row.max) * 100)}%` }}
                    />
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#071626] overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${Math.min(100, (row.valB / row.max) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span>Gri Çubuk: {mA.id} (Tarih A)</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Yeşil Çubuk: {mB.id} (Tarih B)
            </span>
          </div>
        </div>
      </div>

      {/* 3. Corporate ESG Report Generator & 1-Click Export Formats */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#102E4A] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              Tek Tıkla Dışa Aktarma &amp; Kurumsal ESG Rapor Motoru
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              İndirilen tüm raporlar Kurumsal Veri ve Rapor Arşivine otomatik olarak kaydedilir.
            </p>
          </div>

          <button
            onClick={handleGenerateAiEsgReport}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#00B4D8] text-slate-950 font-bold text-xs hover:bg-[#00B4D8]/90 transition-colors min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {aiLoading
                ? 'AI ESG Rapor Metni Oluşturuluyor...'
                : 'AI ile ESG Rapor Metni Oluştur'}
            </span>
          </button>
        </div>

        {aiReportText && (
          <div className="rounded-xl border border-[#00B4D8]/40 bg-slate-50 dark:bg-[#071626] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#00B4D8] font-mono">
              <span>ÜRETİLEN KURUMSAL ESG &amp; EKOLOJİK DEĞERLENDİRME METNİ</span>
              <span>Model: {aiModelUsed}</span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {aiReportText}
            </pre>
          </div>
        )}

        {/* Export Format Buttons Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            onClick={() => handleExport('xlsx')}
            disabled={!!exportingFormat}
            className="flex flex-col justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] hover:border-emerald-500 transition-colors text-left min-h-[96px]"
          >
            <div className="flex items-center justify-between w-full">
              <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
              <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">.XLSX</span>
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">Çok Sayfalı Excel İndir</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Özet + Ham Sensör + Tohumlama
              </div>
            </div>
          </button>

          <button
            onClick={() => handleExport('csv')}
            disabled={!!exportingFormat}
            className="flex flex-col justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] hover:border-[#00B4D8] transition-colors text-left min-h-[96px]"
          >
            <div className="flex items-center justify-between w-full">
              <FileText className="w-5 h-5 text-[#00B4D8]" />
              <span className="text-xs font-mono font-bold text-[#00B4D8]">.CSV</span>
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">Ham Veri Seti (UTF-8)</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Python, MATLAB ve R Uyumlu
              </div>
            </div>
          </button>

          <button
            onClick={() => handleExport('png')}
            disabled={!!exportingFormat}
            className="flex flex-col justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] hover:border-amber-500 transition-colors text-left min-h-[96px]"
          >
            <div className="flex items-center justify-between w-full">
              <ImageIcon className="w-5 h-5 text-amber-500" />
              <span className="text-xs font-mono font-bold text-amber-500">.PNG</span>
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">Görsel Grafik &amp; Tablo</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Filigranlı Sunum Çıktısı
              </div>
            </div>
          </button>

          <button
            onClick={() => handleExport('pdf')}
            disabled={!!exportingFormat}
            className="flex flex-col justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] hover:border-[#FF6B00] transition-colors text-left min-h-[96px]"
          >
            <div className="flex items-center justify-between w-full">
              <Download className="w-5 h-5 text-[#FF6B00]" />
              <span className="text-xs font-mono font-bold text-[#FF6B00]">.PDF</span>
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">Kurumsal ESG Raporu</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Belediye &amp; Karbon Özeti
              </div>
            </div>
          </button>

          <button
            onClick={() => handleExport('geojson')}
            disabled={!!exportingFormat}
            className="flex flex-col justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071626] hover:border-indigo-400 transition-colors text-left min-h-[96px]"
          >
            <div className="flex items-center justify-between w-full">
              <Globe className="w-5 h-5 text-indigo-400" />
              <span className="text-xs font-mono font-bold text-indigo-400">.GEOJSON</span>
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">CBS / Mekansal Veri</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                QGIS, ArcGIS &amp; Google Earth
              </div>
            </div>
          </button>
        </div>

        {exportToast && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{exportToast}</span>
          </div>
        )}
      </div>

      {/* 4. Corporate Document and Camera Archive */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#102E4A] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderArchive className="w-5 h-5 text-[#00B4D8]" />
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Kurumsal Belge ve Kamera Gözlem Arşivi
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kurumsal veri arşivinde indekslenen ve güvenli sunucuda saklanan tüm raporlar ve su altı gözlem kareleri.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            Toplam Belge: {documents.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Belge Başlığı &amp; Özeti</th>
                <th className="py-2.5 px-3 font-semibold">Görev</th>
                <th className="py-2.5 px-3 font-semibold">Format</th>
                <th className="py-2.5 px-3 font-semibold">Boyut</th>
                <th className="py-2.5 px-3 font-semibold">Tarih</th>
                <th className="py-2.5 pl-3 text-right font-semibold">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50 dark:hover:bg-[#0A2540]/60">
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{doc.title}</div>
                    <div className="text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                      {doc.summary_text}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {doc.mission_id}
                  </td>
                  <td className="py-3 px-3 font-mono uppercase text-[#00B4D8] font-semibold whitespace-nowrap">
                    .{doc.format}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {(doc.file_size_bytes / 1024).toFixed(1)} KB
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {doc.created_at.slice(0, 16).replace('T', ' ')}
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <a
                        href={doc.download_url}
                        download={doc.file_name}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00B4D8]/15 text-[#00B4D8] font-semibold hover:bg-[#00B4D8] hover:text-slate-950 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>İndir</span>
                      </a>
                      {!isPublicMode && (
                        <button
                          onClick={() => handleDeleteDocument(doc.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors"
                          title="Belgeyi Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
