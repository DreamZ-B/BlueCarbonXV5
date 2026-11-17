import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        onClick={() => {
          if (isInstallable) {
            install();
          } else {
            setShowModal(true);
          }
        }}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#102E4A] px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-[#00B4D8] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        title="Mobil veya Masaüstü Uygulama (PWA) Olarak Yükle"
      >
        <Download className="w-3.5 h-3.5 text-[#00B4D8]" />
        <span>Uygulamayı Yükle</span>
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A2540] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#00B4D8]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  BlueCarbonX Saha PWA Kurulumu
                </h3>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <p>
                BlueCarbonX, teknede ve sahada tam ekran <strong>Mobil-Öncelikli PWA</strong> olarak çalışacak şekilde yapılandırılmıştır:
              </p>
              {isIOS ? (
                <div className="rounded-xl bg-slate-100 dark:bg-[#071626] p-3.5 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Share className="w-4 h-4 text-[#00B4D8]" />
                    <span>iPhone / iPad (Safari) Kurulum Adımları:</span>
                  </div>
                  <p>1. Safari alt çubuğundaki <strong>Paylaş</strong> butonuna dokunun.</p>
                  <p>2. Aşağı kaydırıp <strong>Ana Ekrana Ekle</strong> seçeneğine basın.</p>
                </div>
              ) : (
                <div className="rounded-xl bg-slate-100 dark:bg-[#071626] p-3.5 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Tarayıcıdan Ana Ekrana Ekleme:
                  </p>
                  <p>
                    1. Tarayıcı adres çubuğunun sağındaki <strong>Uygulamayı Yükle</strong> simgesine veya menüden <strong>Ana Ekrana Ekle</strong> seçeneğine tıklayın.
                  </p>
                  <p>
                    2. Çevrimdışı önbellek (Service Worker) aktif olup açık denizde bağlantı koptuğunda yerel verilerle çalışmaya devam eder.
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-lg bg-[#00B4D8] text-slate-950 font-semibold text-xs hover:bg-[#00B4D8]/90 transition-colors"
              >
                Anlaşıldı
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineEdgeBanner: React.FC<{ edgeBufferCount: number; offlineSimulated: boolean }> = ({
  edgeBufferCount,
  offlineSimulated,
}) => {
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (browserOnline && !offlineSimulated && edgeBufferCount === 0) return null;

  return (
    <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <WifiOff className="w-4 h-4 text-amber-500 shrink-0" />
        <span>
          <strong>Gemstone O1 Yerel Edge Buffer Aktif:</strong> Açık deniz 4G/LTE kesintisi algılandı. Veriler kayıpsız olarak yerel yerleşik tampon belleğe yazılıyor.
        </span>
      </div>
      <span className="font-mono font-semibold whitespace-nowrap">
        Tampondaki Paket: {edgeBufferCount}
      </span>
    </div>
  );
};
