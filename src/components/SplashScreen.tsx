import React, { useEffect } from 'react';
import {
  ArrowRight,
  Download,
  FlaskConical,
  ImagePlus,
  Shapes,
  Sparkles,
  X,
} from 'lucide-react';
import { BuyMeCoffeeButton } from './BuyMeCoffeeButton';

interface SplashScreenProps {
  isOpen: boolean;
  hideOnStartup: boolean;
  onToggleHideOnStartup: (hide: boolean) => void;
  onClose: () => void;
}

const FEATURES = [
  {
    icon: Shapes,
    title: '6 Custom Coaster Shapes',
    description:
      'Circle, rounded square, hexagon, octagon, squircle, or scalloped bases with chamfered edges, condensation rims, and underside cork recesses.',
  },
  {
    icon: FlaskConical,
    title: '360° Text Ring & Chemistry',
    description:
      'Auto-sized single 360° text rings with exact border offset, custom .TTF/.OTF uploads, and Chemical Formula Mode (H₂O, SO₄²⁻, →, ⇌).',
  },
  {
    icon: ImagePlus,
    title: '0.1 mm Precision SVG Artwork',
    description:
      'Drag and drop any .SVG or use built-in icons & molecules, then resize and nudge placement with exact millimeter accuracy.',
  },
  {
    icon: Download,
    title: 'Watertight 3MF & STL Export',
    description:
      'Export multi-color .3mf assemblies (Raised, Flush AMS/MMU inlay, or Engraved) or boolean-unified .stl meshes ready for your slicer.',
  },
];

export const SplashScreen: React.FC<SplashScreenProps> = ({
  isOpen,
  hideOnStartup,
  onToggleHideOnStartup,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="splash-title"
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hero Banner */}
        <div className="relative bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-950 px-4 sm:px-6 pt-5 sm:pt-6 pb-4 sm:pb-5 border-b border-slate-800">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close welcome screen"
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/25 shrink-0">
              <Shapes className="h-6 w-6 text-slate-950 stroke-[2.4]" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 mb-1">
                <Sparkles className="h-3 w-3" />
                <span>Watertight Manifold 3D Studio</span>
              </div>
              <h1
                id="splash-title"
                className="text-xl font-bold tracking-tight text-white"
              >
                Welcome to CoasterCraft <span className="text-amber-400">3D</span>
              </h1>
            </div>
          </div>

          <p className="mt-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
            Design custom 3D-printable coasters with curved 360° text rings, chemical
            equations, and vector SVG artwork — then export directly to Bambu Studio,
            OrcaSlicer, PrusaSlicer, or Cura.
          </p>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto">
          {/* Feature Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="rounded-xl bg-slate-800/45 border border-slate-700/60 p-3.5 flex items-start gap-3"
              >
                <div className="h-8 w-8 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-100">{title}</div>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Quick 3-Step Flow */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <span className="font-semibold text-amber-300">Quick Workflow:</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-800/90 px-2 py-1">
                1. Pick Base or Template
              </span>
              <ArrowRight className="h-3 w-3 text-slate-500" />
              <span className="rounded-md bg-slate-800/90 px-2 py-1">
                2. Customize Text &amp; SVGs
              </span>
              <ArrowRight className="h-3 w-3 text-slate-500" />
              <span className="rounded-md bg-slate-800/90 px-2 py-1">
                3. Export 3MF / STL
              </span>
            </div>
          </div>

          {/* Support / Buy Me a Coffee Card */}
          <div className="rounded-xl bg-gradient-to-r from-amber-500/10 via-slate-800/60 to-slate-800/40 border border-amber-500/30 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-center sm:text-left">
              <div className="text-xs font-semibold text-amber-200">
                Enjoying CoasterCraft 3D?
              </div>
              <div className="text-[11px] text-slate-400">
                Support ongoing development and new 3D printing features.
              </div>
            </div>
            <BuyMeCoffeeButton compact={false} />
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-950/70 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none hover:text-slate-300">
            <input
              type="checkbox"
              checked={hideOnStartup}
              onChange={(e) => onToggleHideOnStartup(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 accent-amber-500 cursor-pointer"
            />
            <span>Don&apos;t show this screen on startup</span>
          </label>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-5 py-2.5 transition-colors shadow-md shadow-amber-500/20"
          >
            <span>Start Designing</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
