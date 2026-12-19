import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  FlaskConical,
  ImagePlus,
  Link2,
  Link2Off,
  Maximize2,
  Plus,
  RefreshCw,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  BaseConfig,
  CustomFontEntry,
  DesignLayer,
  ExtrusionMode,
  SvgLayer,
  TextLayer,
} from '../types/coaster';
import {
  BUILTIN_FONTS,
  MAX_SINGLE_TURN_DEG,
  computeRingTextLayout,
  getCoasterBorderInnerRadius,
} from '../engine/fonts';
import { computeSvgDimensionsMm } from '../engine/svgParser';
import { svgToPreviewDataUrl } from '../engine/validation';
import { ColorPickerField, SliderField, ToggleRow } from './ControlPrimitives';

interface LayersPanelProps {
  base: BaseConfig;
  layers: DesignLayer[];
  selectedLayerId: string | null;
  customFonts: CustomFontEntry[];
  onSelectLayer: (id: string) => void;
  onAddText: () => void;
  onOpenSvgPicker: (mode: 'add' | 'replace') => void;
  onUpdateLayer: (id: string, patch: Partial<DesignLayer>) => void;
  onDeleteLayer: (id: string) => void;
  onDuplicateLayer: (id: string) => void;
  onUploadFont: (file: File) => void;
}

const MODE_OPTIONS: { id: ExtrusionMode; label: string; hint: string }[] = [
  { id: 'raised', label: 'Raised', hint: 'Embossed relief above the top surface' },
  {
    id: 'flush',
    label: 'Flush 3MF',
    hint: 'Smooth flat multi-color inlay (AMS / MMU)',
  },
  { id: 'recessed', label: 'Engraved', hint: 'Debossed groove carved into the base' },
];

const CHEM_QUICK_SYMBOLS: { label: string; insert: string; title: string }[] = [
  { label: '→', insert: ' -> ', title: 'Reaction arrow (->)' },
  { label: '⇌', insert: ' <=> ', title: 'Equilibrium arrow (<=>)' },
  { label: '↔', insert: ' <-> ', title: 'Resonance arrow (<->)' },
  { label: '·', insert: '*', title: 'Hydrate dot (*)' },
  { label: 'Δ', insert: 'Δ', title: 'Heat symbol (Delta)' },
  { label: '²⁺', insert: '^2+', title: 'Superscript 2+ charge' },
  { label: '⁻', insert: '^-', title: 'Superscript negative charge' },
];

const CHEM_QUICK_FORMULAS: { label: string; value: string }[] = [
  { label: 'Caffeine', value: 'C8H10N4O2  *  CAFFEINE  *  ' },
  { label: 'Water Rxn', value: '2H2 + O2 -> 2H2O  *  ' },
  { label: 'Photosynthesis', value: '6CO2 + 6H2O -> C6H12O6 + 6O2  *  ' },
  { label: 'Ethanol', value: 'C2H5OH  *  ETHANOL  *  ' },
];

const MODE_BADGE: Record<ExtrusionMode, string> = {
  raised: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  flush: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  recessed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

export const LayersPanel: React.FC<LayersPanelProps> = ({
  base,
  layers,
  selectedLayerId,
  customFonts,
  onSelectLayer,
  onAddText,
  onOpenSvgPicker,
  onUpdateLayer,
  onDeleteLayer,
  onDuplicateLayer,
  onUploadFont,
}) => {
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const isDraggingPadRef = useRef(false);
  const [nudgeStepMm, setNudgeStepMm] = useState<number>(0.5);

  const selected = layers.find((l) => l.id === selectedLayerId) ?? layers[0] ?? null;
  const coasterDiameter = base.diameter;
  const borderInnerR = getCoasterBorderInnerRadius(base);
  const maxOffset = Number((coasterDiameter * 0.48).toFixed(1));
  const maxBorderOffset = Math.max(4, Number((borderInnerR - 10).toFixed(1)));

  const updatePadPosition = (clientX: number, clientY: number) => {
    if (!padRef.current || !selected) return;
    const rect = padRef.current.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const x = Number(
      Math.max(-maxOffset, Math.min(maxOffset, nx * maxOffset)).toFixed(1)
    );
    const y = Number(
      Math.max(-maxOffset, Math.min(maxOffset, ny * maxOffset)).toFixed(1)
    );
    onUpdateLayer(selected.id, { x, y });
  };

  const nudgePosition = (dx: number, dy: number) => {
    if (!selected) return;
    const nextX = Number(
      Math.max(-maxOffset, Math.min(maxOffset, selected.x + dx)).toFixed(1)
    );
    const nextY = Number(
      Math.max(-maxOffset, Math.min(maxOffset, selected.y + dy)).toFixed(1)
    );
    onUpdateLayer(selected.id, { x: nextX, y: nextY });
  };

  const selectedRingLayout =
    selected?.type === 'text' ? computeRingTextLayout(selected, base) : null;

  const selectedSvgDims =
    selected?.type === 'svg' ? computeSvgDimensionsMm(selected) : null;

  const fitSvgInsideCoaster = (svgLayer: SvgLayer) => {
    // If there's a visible text ring layer, fit neatly inside the inner edge of that ring
    let safeR = borderInnerR - 3;
    for (const l of layers) {
      if (l.visible && l.type === 'text' && l.curveRadius !== 0) {
        const ring = computeRingTextLayout(l, base);
        const innerTextR = ring.radius - ring.fontSize * 0.45 - 3;
        safeR = Math.min(safeR, innerTextR);
      }
    }
    const targetMaxDim = Number(Math.max(8, Math.min(coasterDiameter * 0.85, safeR * 1.55)).toFixed(1));
    const dims = computeSvgDimensionsMm({
      ...svgLayer,
      size: targetMaxDim,
      widthMm: undefined,
      heightMm: undefined,
      lockAspect: true,
    });
    onUpdateLayer(svgLayer.id, {
      size: targetMaxDim,
      widthMm: dims.widthMm,
      heightMm: dims.heightMm,
      lockAspect: true,
      x: 0,
      y: 0,
    } as Partial<SvgLayer>);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Quick Add Buttons */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onAddText}
          className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs py-2.5 px-3 transition-colors shadow-sm"
        >
          <Plus className="h-4 w-4" />
          <span>Add Text</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenSvgPicker('add')}
          className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600/80 font-semibold text-xs py-2.5 px-3 transition-colors"
        >
          <ImagePlus className="h-4 w-4 text-amber-400" />
          <span>Add SVG</span>
        </button>
      </div>

      {/* Layers Stack */}
      <section className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Design Layers ({layers.length})</span>
          <span className="font-normal normal-case text-slate-500">Click to edit</span>
        </div>

        {layers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-800/30 p-5 text-center space-y-1">
            <div className="text-xs font-medium text-slate-300">No artwork layers yet</div>
            <div className="text-[11px] text-slate-500">
              Add text or drop an SVG file onto the 3D view to start customizing.
            </div>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
            {layers.map((layer) => {
              const isSelected = selected?.id === layer.id;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-slate-800 border-amber-400/70 shadow-sm'
                      : 'bg-slate-800/40 border-slate-700/60 hover:border-slate-600'
                  } ${!layer.visible ? 'opacity-50' : ''}`}
                >
                  <span
                    className="h-3 w-3 rounded-full shrink-0 border border-white/25"
                    style={{
                      backgroundColor:
                        layer.mode === 'recessed' ? '#64748b' : layer.color,
                    }}
                  />
                  {layer.type === 'text' ? (
                    <Type className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-xs font-medium text-slate-100">
                      {layer.type === 'text'
                        ? layer.text.replace(/\n/g, ' ') || 'Empty Text'
                        : layer.sourceName}
                    </div>
                    {layer.type === 'text' && layer.curveRadius !== 0 && (
                      <div className="truncate text-[10px] text-amber-300/80">
                        Text Ring · {(layer.borderOffset ?? 3.5).toFixed(1)} mm from border
                        {layer.chemicalMode ? ' · Chem' : ''}
                      </div>
                    )}
                    {layer.type === 'text' && layer.curveRadius === 0 && layer.chemicalMode && (
                      <div className="truncate text-[10px] text-emerald-300/80">
                        Chemical Formula
                      </div>
                    )}
                  </div>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium capitalize ${
                      MODE_BADGE[layer.mode]
                    }`}
                  >
                    {layer.mode === 'recessed' ? 'Engraved' : layer.mode}
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title={layer.visible ? 'Hide layer' : 'Show layer'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateLayer(layer.id, { visible: !layer.visible });
                      }}
                      className="p-1 rounded-md text-slate-400 hover:bg-slate-700 hover:text-white"
                    >
                      {layer.visible ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Duplicate layer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateLayer(layer.id);
                      }}
                      className="p-1 rounded-md text-slate-400 hover:bg-slate-700 hover:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete layer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteLayer(layer.id);
                      }}
                      className="p-1 rounded-md text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Selected Layer Inspector */}
      {selected && (
        <div className="space-y-4 rounded-xl bg-slate-800/40 border border-slate-700/60 p-3.5">
          {/* 3D Relief / Mode Selector */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              3D Style
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900/70 p-1 border border-slate-700/60">
              {MODE_OPTIONS.map((opt) => {
                const active = selected.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateLayer(selected.id, { mode: opt.id })}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400">
              {MODE_OPTIONS.find((m) => m.id === selected.mode)?.hint}
            </p>
          </div>

          <SliderField
            label={
              selected.mode === 'raised'
                ? 'Relief Height'
                : selected.mode === 'flush'
                ? 'Inlay Depth'
                : 'Engraving Depth'
            }
            value={selected.depth}
            min={0.2}
            max={3.0}
            step={0.1}
            onChange={(depth) => onUpdateLayer(selected.id, { depth })}
          />

          {selected.mode !== 'recessed' && (
            <ColorPickerField
              label="Filament Color"
              value={selected.color}
              onChange={(color) => onUpdateLayer(selected.id, { color })}
            />
          )}

          {/* TEXT SPECIFIC CONTROLS */}
          {selected.type === 'text' && selectedRingLayout && (
            <div className="space-y-3.5 pt-2 border-t border-slate-700/60">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">
                  {selected.curveRadius !== 0 ? 'Ring Text Content' : 'Text Content'}
                </label>
                <textarea
                  rows={2}
                  value={selected.text}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, {
                      text: e.target.value,
                      name: e.target.value.split('\n')[0].slice(0, 24) || 'Text Layer',
                    } as Partial<TextLayer>)
                  }
                  placeholder={
                    selected.chemicalMode
                      ? 'e.g. C8H10N4O2 * 2H2 + O2 -> 2H2O '
                      : 'Enter coaster text...'
                  }
                  className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none resize-none"
                />
              </div>

              {/* Chemical Formula Mode Toggle & Quick-Insert Strip */}
              <div className="space-y-2.5 rounded-lg bg-slate-900/50 border border-slate-700/50 p-2.5">
                <ToggleRow
                  label="Chemical Formula Mode"
                  description="Auto-subscripts (H2O), ion charges (^2+), arrows (-> <=>)"
                  checked={Boolean(selected.chemicalMode)}
                  onChange={(chemicalMode) =>
                    onUpdateLayer(selected.id, { chemicalMode } as Partial<TextLayer>)
                  }
                />

                {selected.chemicalMode && (
                  <div className="space-y-2 pt-2 border-t border-slate-700/50">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-300 mr-1">
                        <FlaskConical className="h-3 w-3" />
                        Insert:
                      </span>
                      {CHEM_QUICK_SYMBOLS.map((sym) => (
                        <button
                          key={sym.label}
                          type="button"
                          title={sym.title}
                          onClick={() =>
                            onUpdateLayer(selected.id, {
                              text: `${selected.text}${sym.insert}`,
                            } as Partial<TextLayer>)
                          }
                          className="rounded-md bg-slate-800 hover:bg-emerald-500/20 hover:border-emerald-400/50 border border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-200 transition-colors"
                        >
                          {sym.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-medium text-slate-400 mr-1">
                        Examples:
                      </span>
                      {CHEM_QUICK_FORMULAS.map((ex) => (
                        <button
                          key={ex.label}
                          type="button"
                          onClick={() =>
                            onUpdateLayer(selected.id, {
                              text: ex.value,
                              name: ex.label,
                            } as Partial<TextLayer>)
                          }
                          className="rounded-md bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 px-2 py-0.5 text-[10px] font-medium text-amber-300 transition-colors"
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">Font Family</label>
                  <button
                    type="button"
                    onClick={() => fontInputRef.current?.click()}
                    className="flex items-center gap-1 text-[11px] font-medium text-amber-400 hover:text-amber-300"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Upload .TTF / .OTF</span>
                  </button>
                  <input
                    ref={fontInputRef}
                    type="file"
                    accept=".ttf,.otf,.woff,font/ttf,font/otf,font/woff,application/x-font-ttf,application/x-font-opentype,application/font-sfnt,application/octet-stream"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUploadFont(f);
                      e.target.value = '';
                    }}
                  />
                </div>
                <select
                  value={selected.fontId}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, {
                      fontId: e.target.value,
                    } as Partial<TextLayer>)
                  }
                  className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                >
                  {customFonts.length > 0 && (
                    <optgroup label="Uploaded Fonts">
                      {customFonts.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Built-in Print-Ready Fonts">
                    {BUILTIN_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.category})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {selected.curveRadius !== 0 && selected.autoFitArc ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs">
                  <div>
                    <div className="font-medium text-amber-200">
                      Font Size (Auto-Fit Single Ring)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Spans {selectedRingLayout.actualSpanDeg.toFixed(0)}° (max 360° single turn)
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-amber-300 bg-slate-900/80 border border-amber-500/30 rounded-md px-2 py-0.5 shrink-0">
                    {selectedRingLayout.fontSize.toFixed(1)} mm
                  </span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <SliderField
                    label="Font Size"
                    value={selected.fontSize}
                    min={3}
                    max={36}
                    step={0.5}
                    inputStep={0.1}
                    onChange={(fontSize) =>
                      onUpdateLayer(selected.id, { fontSize } as Partial<TextLayer>)
                    }
                  />
                  {selected.curveRadius !== 0 && selectedRingLayout.clampedTo360 && (
                    <div className="rounded-md bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 text-[11px] text-amber-200">
                      Auto-resized to{' '}
                      <span className="font-mono font-semibold text-amber-300">
                        {selectedRingLayout.fontSize.toFixed(1)} mm
                      </span>{' '}
                      so text fits within a single 360° turn.
                    </div>
                  )}
                </div>
              )}

              <SliderField
                label="Letter Spacing"
                value={selected.letterSpacing}
                min={-1}
                max={6}
                step={0.2}
                inputStep={0.1}
                onChange={(letterSpacing) =>
                  onUpdateLayer(selected.id, { letterSpacing } as Partial<TextLayer>)
                }
              />

              {/* Single Ring Text Controls */}
              <div className="space-y-3 rounded-lg bg-slate-900/50 border border-slate-700/50 p-2.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-300">Text Ring Layout</span>
                    {selected.curveRadius !== 0 && (
                      <span className="font-mono text-[10px] text-sky-300">
                        R = {selectedRingLayout.radius.toFixed(1)} mm ·{' '}
                        {selectedRingLayout.actualSpanDeg.toFixed(0)}°
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selected.id, {
                          curveRadius: 1,
                          borderOffset: selected.borderOffset ?? 3.5,
                          autoFitArc: true,
                          arcSpanDeg: MAX_SINGLE_TURN_DEG,
                          x: 0,
                          y: 0,
                        } as Partial<TextLayer>)
                      }
                      className={`px-1.5 py-1 rounded text-[10px] font-semibold transition-colors ${
                        selected.curveRadius > 0 &&
                        (selected.arcSpanDeg ?? 0) >= 320
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      360° Ring
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selected.id, {
                          curveRadius: 1,
                          borderOffset: selected.borderOffset ?? 3.5,
                          autoFitArc: true,
                          arcSpanDeg:
                            selected.curveRadius > 0 && (selected.arcSpanDeg ?? 0) < 320
                              ? selected.arcSpanDeg
                              : 160,
                          x: 0,
                          y: 0,
                        } as Partial<TextLayer>)
                      }
                      className={`px-1.5 py-1 rounded text-[10px] font-semibold transition-colors ${
                        selected.curveRadius > 0 &&
                        (selected.arcSpanDeg ?? 0) < 320
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Top Arc
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selected.id, {
                          curveRadius: -1,
                          borderOffset: selected.borderOffset ?? 3.5,
                          autoFitArc: true,
                          arcSpanDeg:
                            selected.curveRadius < 0
                              ? (selected.arcSpanDeg ?? 140)
                              : 140,
                          x: 0,
                          y: 0,
                        } as Partial<TextLayer>)
                      }
                      className={`px-1.5 py-1 rounded text-[10px] font-semibold transition-colors ${
                        selected.curveRadius < 0
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Bottom Arc
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selected.id, {
                          curveRadius: 0,
                        } as Partial<TextLayer>)
                      }
                      className={`px-1.5 py-1 rounded text-[10px] font-semibold transition-colors ${
                        selected.curveRadius === 0
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Straight
                    </button>
                  </div>
                </div>

                {selected.curveRadius !== 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-700/50">
                    <SliderField
                      label="Offset from Border"
                      value={selected.borderOffset ?? 3.5}
                      min={0}
                      max={maxBorderOffset}
                      step={0.5}
                      inputStep={0.1}
                      onChange={(borderOffset) =>
                        onUpdateLayer(selected.id, { borderOffset } as Partial<TextLayer>)
                      }
                    />

                    <ToggleRow
                      label="Auto-Size to Fit Ring"
                      description="Always fits within a single 360° turn"
                      checked={Boolean(selected.autoFitArc)}
                      onChange={(enabled) => {
                        if (!enabled && selected.autoFitArc) {
                          onUpdateLayer(selected.id, {
                            autoFitArc: false,
                            fontSize: Number(selectedRingLayout.fontSize.toFixed(1)),
                          } as Partial<TextLayer>);
                        } else {
                          onUpdateLayer(selected.id, {
                            autoFitArc: true,
                            arcSpanDeg: selected.arcSpanDeg ?? MAX_SINGLE_TURN_DEG,
                          } as Partial<TextLayer>);
                        }
                      }}
                    />

                    {selected.autoFitArc && (
                      <SliderField
                        label="Target Arc Span"
                        value={Math.min(MAX_SINGLE_TURN_DEG, selected.arcSpanDeg ?? 180)}
                        min={45}
                        max={MAX_SINGLE_TURN_DEG}
                        step={5}
                        unit="°"
                        onChange={(arcSpanDeg) =>
                          onUpdateLayer(selected.id, { arcSpanDeg } as Partial<TextLayer>)
                        }
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SVG SPECIFIC CONTROLS (MM-ACCURATE RESIZING) */}
          {selected.type === 'svg' && selectedSvgDims && (
            <div className="space-y-3.5 pt-2 border-t border-slate-700/60">
              <div className="flex items-center gap-3 rounded-lg bg-slate-900/70 border border-slate-700/60 p-2.5">
                <div className="h-11 w-11 shrink-0 rounded-lg bg-slate-800 p-1.5 flex items-center justify-center">
                  <img
                    src={svgToPreviewDataUrl(selected.svgContent, '#fcd34d')}
                    alt={selected.sourceName}
                    className="h-full w-full object-contain pointer-events-none"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-200">
                    {selected.sourceName}
                  </div>
                  <div className="font-mono text-[10px] text-amber-300/90">
                    {selectedSvgDims.widthMm.toFixed(1)} × {selectedSvgDims.heightMm.toFixed(1)} mm
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenSvgPicker('replace')}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1.5 text-[11px] font-medium text-slate-200"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Change</span>
                </button>
              </div>

              {/* Exact mm Width / Height Controls with Aspect Ratio Lock */}
              <div className="space-y-2.5 rounded-lg bg-slate-900/50 border border-slate-700/50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Exact SVG Size (mm)
                  </span>
                  <button
                    type="button"
                    onClick={() => fitSvgInsideCoaster(selected)}
                    className="flex items-center gap-1 text-[11px] font-medium text-amber-400 hover:text-amber-300"
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span>Fit Center</span>
                  </button>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-400">Width (mm)</label>
                    <input
                      type="number"
                      min={2}
                      max={Math.round(coasterDiameter * 0.98)}
                      step={0.1}
                      value={selectedSvgDims.widthMm}
                      onChange={(e) => {
                        const w = parseFloat(e.target.value);
                        if (Number.isNaN(w) || w <= 0) return;
                        const clampedW = Number(
                          Math.max(2, Math.min(coasterDiameter * 0.98, w)).toFixed(1)
                        );
                        const locked = selected.lockAspect ?? true;
                        const nextH = locked
                          ? Number((clampedW / selectedSvgDims.aspect).toFixed(1))
                          : selectedSvgDims.heightMm;
                        onUpdateLayer(selected.id, {
                          widthMm: clampedW,
                          heightMm: nextH,
                          size: Math.max(clampedW, nextH),
                        } as Partial<SvgLayer>);
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 font-mono text-xs text-amber-300 focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    title={
                      (selected.lockAspect ?? true)
                        ? 'Aspect ratio locked (click to unlock)'
                        : 'Aspect ratio unlocked (click to lock)'
                    }
                    onClick={() => {
                      const nextLocked = !(selected.lockAspect ?? true);
                      onUpdateLayer(selected.id, {
                        lockAspect: nextLocked,
                        widthMm: selectedSvgDims.widthMm,
                        heightMm: nextLocked
                          ? Number((selectedSvgDims.widthMm / selectedSvgDims.aspect).toFixed(1))
                          : selectedSvgDims.heightMm,
                      } as Partial<SvgLayer>);
                    }}
                    className={`mb-0.5 p-2 rounded-lg border transition-colors ${
                      (selected.lockAspect ?? true)
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {(selected.lockAspect ?? true) ? (
                      <Link2 className="h-3.5 w-3.5" />
                    ) : (
                      <Link2Off className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-400">Height (mm)</label>
                    <input
                      type="number"
                      min={2}
                      max={Math.round(coasterDiameter * 0.98)}
                      step={0.1}
                      value={selectedSvgDims.heightMm}
                      onChange={(e) => {
                        const h = parseFloat(e.target.value);
                        if (Number.isNaN(h) || h <= 0) return;
                        const clampedH = Number(
                          Math.max(2, Math.min(coasterDiameter * 0.98, h)).toFixed(1)
                        );
                        const locked = selected.lockAspect ?? true;
                        const nextW = locked
                          ? Number((clampedH * selectedSvgDims.aspect).toFixed(1))
                          : selectedSvgDims.widthMm;
                        onUpdateLayer(selected.id, {
                          widthMm: nextW,
                          heightMm: clampedH,
                          size: Math.max(nextW, clampedH),
                        } as Partial<SvgLayer>);
                      }}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 font-mono text-xs text-amber-300 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <SliderField
                  label="Uniform Scale"
                  value={Math.max(selectedSvgDims.widthMm, selectedSvgDims.heightMm)}
                  min={4}
                  max={Math.round(coasterDiameter * 0.95)}
                  step={0.5}
                  inputStep={0.1}
                  onChange={(nextSize) => {
                    const aspect = selectedSvgDims.aspect;
                    const w = aspect >= 1 ? nextSize : Number((nextSize * aspect).toFixed(1));
                    const h = aspect >= 1 ? Number((nextSize / aspect).toFixed(1)) : nextSize;
                    onUpdateLayer(selected.id, {
                      size: Number(nextSize.toFixed(1)),
                      widthMm: w,
                      heightMm: h,
                    } as Partial<SvgLayer>);
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selected.id, {
                      flipX: !selected.flipX,
                    } as Partial<SvgLayer>)
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                    selected.flipX
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                      : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>Flip Horizontal</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selected.id, {
                      flipY: !selected.flipY,
                    } as Partial<SvgLayer>)
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                    selected.flipY
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                      : 'bg-slate-900/60 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <FlipVertical2 className="h-3.5 w-3.5" />
                  <span>Flip Vertical</span>
                </button>
              </div>
            </div>
          )}

          {/* PRECISION MM POSITION & ROTATION */}
          <div className="space-y-3 pt-2 border-t border-slate-700/60">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Position (mm) & Rotation
              </span>
              <button
                type="button"
                onClick={() => onUpdateLayer(selected.id, { x: 0, y: 0, rotation: 0 })}
                className="flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 font-medium"
              >
                <Crosshair className="h-3 w-3" />
                <span>Center (0, 0)</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              {/* Interactive 2D Coaster Positioning Pad */}
              <div
                ref={padRef}
                onPointerDown={(e) => {
                  isDraggingPadRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updatePadPosition(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (isDraggingPadRef.current || e.buttons === 1) {
                    updatePadPosition(e.clientX, e.clientY);
                  }
                }}
                onPointerUp={() => {
                  isDraggingPadRef.current = false;
                }}
                onPointerCancel={() => {
                  isDraggingPadRef.current = false;
                }}
                title="Drag to position layer on coaster"
                className="relative h-24 w-24 shrink-0 rounded-full bg-slate-900 border border-slate-600/80 touch-none select-none cursor-crosshair shadow-inner overflow-hidden"
              >
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-700/70" />
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-700/70" />
                <div
                  className="pointer-events-none absolute h-3.5 w-3.5 -ml-[7px] -mt-[7px] rounded-full bg-amber-400 border-2 border-slate-950 shadow-md"
                  style={{
                    left: `${50 + (selected.x / maxOffset) * 44}%`,
                    top: `${50 - (selected.y / maxOffset) * 44}%`,
                  }}
                />
              </div>

              <div className="flex-1 space-y-2.5">
                <SliderField
                  label="Position X"
                  value={selected.x}
                  min={-maxOffset}
                  max={maxOffset}
                  step={0.5}
                  inputStep={0.1}
                  onChange={(x) => onUpdateLayer(selected.id, { x: Number(x.toFixed(1)) })}
                />
                <SliderField
                  label="Position Y"
                  value={selected.y}
                  min={-maxOffset}
                  max={maxOffset}
                  step={0.5}
                  inputStep={0.1}
                  onChange={(y) => onUpdateLayer(selected.id, { y: Number(y.toFixed(1)) })}
                />
              </div>
            </div>

            {/* Precision Nudge Controls (0.1 mm / 0.5 mm / 1.0 mm) */}
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/60 border border-slate-700/60 px-2.5 py-2">
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-medium text-slate-400 mr-1">Nudge:</span>
                {[0.1, 0.5, 1.0].map((stepOpt) => (
                  <button
                    key={stepOpt}
                    type="button"
                    onClick={() => setNudgeStepMm(stepOpt)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] transition-colors ${
                      nudgeStepMm === stepOpt
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {stepOpt}mm
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title={`Move Left (-${nudgeStepMm} mm)`}
                  onClick={() => nudgePosition(-nudgeStepMm, 0)}
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title={`Move Up (+${nudgeStepMm} mm)`}
                  onClick={() => nudgePosition(0, nudgeStepMm)}
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title={`Move Down (-${nudgeStepMm} mm)`}
                  onClick={() => nudgePosition(0, -nudgeStepMm)}
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title={`Move Right (+${nudgeStepMm} mm)`}
                  onClick={() => nudgePosition(nudgeStepMm, 0)}
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>

            <SliderField
              label="Rotation"
              value={selected.rotation}
              min={-180}
              max={180}
              step={1}
              inputStep={0.5}
              unit="°"
              onChange={(rotation) => onUpdateLayer(selected.id, { rotation })}
            />
          </div>
        </div>
      )}
    </div>
  );
};
