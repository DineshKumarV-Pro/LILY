import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { LilyCanvas, type LilyCanvasHandle } from './components/LilyCanvas';
import type { PaletteId } from './types/lily';
import { lilyAudio } from './utils/lilyAudio';

function prefersInstantBloom(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return autostart || Boolean(reducedMotion);
}

export default function App() {
  const [paletteId, setPaletteId] = useState<PaletteId>('stargazer');
  const [bloomLevel, setBloomLevel] = useState<number>(() =>
    prefersInstantBloom() ? 1.0 : 0.25,
  );
  const [paused, setPaused] = useState(false);
  const [auto360, setAuto360] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [isOrbited, setIsOrbited] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const canvasRef = useRef<LilyCanvasHandle | null>(null);

  useEffect(() => {
    if (prefersInstantBloom()) return;
    const timer = window.setTimeout(() => {
      setBloomLevel(1.0);
    }, 120);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    document.body.dataset.state = uiHidden ? 'cinema' : paused ? 'paused' : 'active';
    document.body.dataset.palette = paletteId;
    document.body.dataset.orbited = isOrbited ? '1' : '0';
    document.body.dataset.auto360 = auto360 ? '1' : '0';
  }, [uiHidden, paused, paletteId, isOrbited, auto360]);

  useEffect(() => {
    return () => {
      lilyAudio.stop();
    };
  }, []);

  const handleResetView = useCallback(() => {
    canvasRef.current?.resetOrbit();
    setIsOrbited(false);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      if (next) {
        lilyAudio.start();
      } else {
        lilyAudio.stop();
      }
      return next;
    });
  }, []);

  const handleCapturePortrait = useCallback(() => {
    const dataUrl = canvasRef.current?.capturePortrait();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.download = `stargazer-lilies-${paletteId}.png`;
    link.href = dataUrl;
    link.click();
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2000);
  }, [paletteId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (typing) return;

      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'h' || e.key === 'H') {
        setUiHidden((h) => !h);
      } else if (e.key === 'r' || e.key === 'R') {
        handleResetView();
      } else if (e.key === 'Escape') {
        if (uiHidden) {
          setUiHidden(false);
        } else if (isOrbited) {
          handleResetView();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uiHidden, isOrbited, handleResetView]);

  return (
    <main className="relative h-full w-full overflow-hidden select-none">
      <LilyCanvas
        ref={canvasRef}
        paletteId={paletteId}
        bloomLevel={bloomLevel}
        paused={paused}
        auto360={auto360}
        onOrbitChange={setIsOrbited}
      />

      {!uiHidden && (
        <ControlDock
          paletteId={paletteId}
          bloomLevel={bloomLevel}
          paused={paused}
          auto360={auto360}
          soundOn={soundOn}
          isOrbited={isOrbited}
          savedFeedback={savedFeedback}
          onSelectPalette={setPaletteId}
          onChangeBloom={setBloomLevel}
          onTogglePause={() => setPaused((p) => !p)}
          onToggle360={() => setAuto360((v) => !v)}
          onToggleSound={handleToggleSound}
          onResetView={handleResetView}
          onCapture={handleCapturePortrait}
          onHideUi={() => setUiHidden(true)}
        />
      )}

      {uiHidden && (
        <button
          type="button"
          onClick={() => setUiHidden(false)}
          aria-label="Show controls"
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-20 inline-flex items-center gap-1.5 min-h-[44px] min-w-[44px] px-4 rounded-xl border border-white/15 bg-[#0d080c]/90 text-xs font-medium text-rose-100/90 hover:text-white active:scale-95 transition-all cursor-pointer whitespace-nowrap shadow-lg"
        >
          <Eye className="w-4 h-4" />
          <span>Show Controls</span>
        </button>
      )}
    </main>
  );
}
