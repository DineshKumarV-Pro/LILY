import { useState } from 'react';
import {
  Camera,
  EyeOff,
  Pause,
  Play,
  Rotate3d,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { PaletteId } from '../types/lily';
import { BOTANICAL_PALETTES, PALETTE_ORDER } from '../utils/bouquetMath';

interface ControlDockProps {
  paletteId: PaletteId;
  bloomLevel: number;
  paused: boolean;
  auto360: boolean;
  soundOn: boolean;
  isOrbited: boolean;
  savedFeedback: boolean;
  onSelectPalette: (id: PaletteId) => void;
  onChangeBloom: (val: number) => void;
  onTogglePause: () => void;
  onToggle360: () => void;
  onToggleSound: () => void;
  onResetView: () => void;
  onCapture: () => void;
  onHideUi: () => void;
}

export function ControlDock({
  paletteId,
  bloomLevel,
  paused,
  auto360,
  soundOn,
  isOrbited,
  savedFeedback,
  onSelectPalette,
  onChangeBloom,
  onTogglePause,
  onToggle360,
  onToggleSound,
  onResetView,
  onCapture,
  onHideUi,
}: ControlDockProps) {
  const [styleOpen, setStyleOpen] = useState(false);
  const activePalette = BOTANICAL_PALETTES[paletteId];

  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 flex flex-col items-center pointer-events-none">
      {!styleOpen && (
        <div className="pointer-events-auto mb-2 flex items-center gap-2">
          <button
            type="button"
            onClick={onToggle360}
            aria-pressed={auto360}
            aria-label={auto360 ? 'Pause 360 degree rotation' : 'Start 360 degree rotation'}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full border text-xs font-medium active:scale-[0.98] transition-all cursor-pointer shadow-lg ${
              auto360
                ? 'border-white/30 bg-white/16 text-white'
                : 'border-white/15 bg-[#120b10]/92 text-rose-100/80 hover:text-white'
            }`}
          >
            <Rotate3d className="w-3.5 h-3.5" />
            <span>360°</span>
          </button>

          {isOrbited && (
            <button
              type="button"
              onClick={onResetView}
              aria-label="Reset camera view"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full border border-white/15 bg-[#120b10]/92 text-xs font-medium text-rose-100 hover:text-white active:scale-[0.98] transition-transform cursor-pointer shadow-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset view</span>
            </button>
          )}
        </div>
      )}

      {styleOpen && (
        <section
          aria-label="Palette and bloom settings"
          className="pointer-events-auto w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-b-0 sm:border-b border-white/14 bg-[#0d080c]/95 px-4 pt-2.5 pb-4 sm:mb-2 shadow-2xl"
        >
          <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-2.5" aria-hidden="true" />

          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-rose-200/75">
              Style &amp; Bloom
            </h2>
            <button
              type="button"
              onClick={() => setStyleOpen(false)}
              aria-label="Close style panel"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-rose-100/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-4" role="group" aria-label="Color palettes">
            {PALETTE_ORDER.map((id) => {
              const p = BOTANICAL_PALETTES[id];
              const active = paletteId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectPalette(id)}
                  aria-pressed={active}
                  className={`min-h-[48px] flex items-center gap-2.5 px-3 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/14 border-white/30 text-white'
                      : 'bg-white/5 border-white/8 text-rose-100/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                    style={{ backgroundColor: p.accentHex }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{p.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="bloom-slider"
              className="text-xs font-medium text-rose-100/85 whitespace-nowrap"
            >
              Bloom
            </label>
            <div className="flex-1 min-h-[44px] flex items-center">
              <input
                id="bloom-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(bloomLevel * 100)}
                onChange={(e) => onChangeBloom(Number(e.target.value) / 100)}
                className="lily-slider w-full"
                aria-label="Petal bloom openness"
              />
            </div>
            <span className="w-9 text-right text-xs tabular-nums text-rose-200/75">
              {Math.round(bloomLevel * 100)}%
            </span>
          </div>
        </section>
      )}

      <div
        role="toolbar"
        aria-label="Bouquet controls"
        className="pointer-events-auto w-full sm:w-auto sm:min-w-[400px] sm:max-w-md sm:mb-4 rounded-t-2xl sm:rounded-2xl border-t sm:border border-white/14 bg-[#0d080c]/92 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3 sm:py-2 shadow-2xl"
      >
        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? 'Resume animation' : 'Pause animation'}
            className="min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-rose-100/85 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            {paused ? <Play className="w-[18px] h-[18px]" /> : <Pause className="w-[18px] h-[18px]" />}
            <span>{paused ? 'Play' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={() => setStyleOpen((o) => !o)}
            aria-expanded={styleOpen}
            aria-label="Colors and bloom"
            className={`min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium active:scale-95 transition-all cursor-pointer ${
              styleOpen
                ? 'bg-white/14 text-white'
                : 'text-rose-100/85 hover:text-white hover:bg-white/10'
            }`}
          >
            <span
              className="w-[18px] h-[18px] rounded-full border border-white/40 shrink-0"
              style={{ backgroundColor: activePalette.accentHex }}
              aria-hidden="true"
            />
            <span>Style</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Mute ambient sound' : 'Play ambient sound'}
            className={`min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium active:scale-95 transition-all cursor-pointer ${
              soundOn
                ? 'text-white bg-white/10'
                : 'text-rose-100/85 hover:text-white hover:bg-white/10'
            }`}
          >
            {soundOn ? <Volume2 className="w-[18px] h-[18px]" /> : <VolumeX className="w-[18px] h-[18px]" />}
            <span>{soundOn ? 'Mute' : 'Sound'}</span>
          </button>

          <button
            type="button"
            onClick={onCapture}
            aria-label="Save portrait image"
            className="min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-rose-100/85 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <Camera className="w-[18px] h-[18px]" />
            <span>{savedFeedback ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={onHideUi}
            aria-label="Hide controls"
            className="min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-rose-100/85 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <EyeOff className="w-[18px] h-[18px]" />
            <span>Hide</span>
          </button>
        </div>
      </div>
    </div>
  );
}
