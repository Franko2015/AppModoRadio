import { HistoryList } from "@/components/HistoryList";
import { PlayerCard } from "@/components/PlayerCard";
import { PlayerProvider } from "@/components/PlayerProvider";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { ShareSection } from "@/components/ShareSection";
import { DevicesPanel, Footer, Header, MiniPlayer } from "@/components/SiteChrome";
import { SpatialNavigation } from "@/components/SpatialNavigation";
import { StreamHelp } from "@/components/StreamHelp";
import { TvMode } from "@/components/TvMode";

export default function Home() {
  return (
    <PlayerProvider>
      <SpatialNavigation />
      <Header />

      <main id="contenido" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-10">
        {/* 1. Reproductor principal + ecualizador */}
        <PlayerCard />

        {/* 2. Historial + dispositivos / instalar */}
        <div className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <HistoryList />
          <DevicesPanel />
        </div>

        {/* 5. Compartir y redes */}
        <ShareSection />
      </main>

      <Footer />
      <MiniPlayer />

      {/* 3. Modo TV (overlay) y ayuda de reproducción */}
      <TvMode />
      <StreamHelp />

      {/* 4. PWA */}
      <ServiceWorkerRegister />
    </PlayerProvider>
  );
}
