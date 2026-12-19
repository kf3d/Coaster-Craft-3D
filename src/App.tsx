import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  FileArchive,
  FolderOpen,
  Info,
  Layers,
  Redo2,
  Save,
  Shapes,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type {
  CoasterBuildResult,
  CoasterConfig,
  CustomFontEntry,
  DesignLayer,
  SvgLayer,
  TextLayer,
} from './types/coaster';
import { COASTER_PRESETS } from './data/presets';
import { buildCoaster } from './engine/coasterBuilder';
import {
  exportMultiColor3mf,
  exportProjectJson,
  exportSeparateStlsZip,
  exportUnifiedStl,
  sanitizeFilename,
} from './engine/exporters';
import { registerCustomFont } from './engine/fonts';
import { computeSvgDimensionsMm } from './engine/svgParser';
import {
  MAX_FONT_BYTES,
  MAX_JSON_BYTES,
  MAX_SVG_BYTES,
  sanitizeSvgMarkup,
  validateAndNormalizeCoasterConfig,
} from './engine/validation';
import { CoasterViewport } from './components/CoasterViewport';
import { BasePanel } from './components/BasePanel';
import { LayersPanel } from './components/LayersPanel';
import { SvgPickerModal } from './components/SvgPickerModal';
import { BuyMeCoffeeButton } from './components/BuyMeCoffeeButton';
import { SplashScreen } from './components/SplashScreen';

const SPLASH_HIDE_KEY = 'coastercraft_hide_splash';

type SidebarTab = 'design' | 'base' | 'templates';

const MAX_HISTORY = 40;

interface HistoryState {
  past: CoasterConfig[];
  present: CoasterConfig;
  future: CoasterConfig[];
}

type HistoryAction =
  | { type: 'COMMIT'; updater: (prev: CoasterConfig) => CoasterConfig }
  | { type: 'SET_SILENT'; updater: (prev: CoasterConfig) => CoasterConfig }
  | { type: 'UNDO' }
  | { type: 'REDO' };

function cloneConfig(cfg: CoasterConfig): CoasterConfig {
  return JSON.parse(JSON.stringify(cfg));
}

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'COMMIT': {
      const next = action.updater(state.present);
      if (next === state.present) return state;
      return {
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present],
        present: next,
        future: [],
      };
    }
    case 'SET_SILENT': {
      return {
        ...state,
        present: action.updater(state.present),
      };
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future.slice(0, MAX_HISTORY - 1)],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present],
        present: next,
        future: state.future.slice(1),
      };
    }
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function App() {
  const [historyState, dispatchHistory] = useReducer(historyReducer, undefined, () => ({
    past: [],
    present: cloneConfig(COASTER_PRESETS[0].config),
    future: [],
  }));
  const config = historyState.present;
  const canUndo = historyState.past.length > 0;
  const canRedo = historyState.future.length > 0;

  const [activeTab, setActiveTab] = useState<SidebarTab>('design');
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    COASTER_PRESETS[0].config.layers[0]?.id ?? null
  );
  const [customFonts, setCustomFonts] = useState<CustomFontEntry[]>([]);

  const [svgModal, setSvgModal] = useState<{ open: boolean; mode: 'add' | 'replace' }>({
    open: false,
    mode: 'add',
  });
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [mobileViewportExpanded, setMobileViewportExpanded] = useState(false);
  const [hideSplashOnStartup, setHideSplashOnStartup] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SPLASH_HIDE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [splashOpen, setSplashOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SPLASH_HIDE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const handleToggleHideSplash = (hide: boolean) => {
    setHideSplashOnStartup(hide);
    try {
      if (hide) window.localStorage.setItem(SPLASH_HIDE_KEY, '1');
      else window.localStorage.removeItem(SPLASH_HIDE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const [buildResult, setBuildResult] = useState<CoasterBuildResult | null>(null);
  const [isBuilding, setIsBuilding] = useState(true);
  const [isExporting, setIsExporting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const buildCounterRef = useRef(0);
  const loadJsonInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Pure, atomic state transitions (React 19 StrictMode safe)
  const commitConfig = useCallback((updater: (prev: CoasterConfig) => CoasterConfig) => {
    dispatchHistory({ type: 'COMMIT', updater });
  }, []);

  const handleUndo = useCallback(() => {
    dispatchHistory({ type: 'UNDO' });
  }, []);

  const handleRedo = useCallback(() => {
    dispatchHistory({ type: 'REDO' });
  }, []);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Listen for .coaster.json files opened via OS file association in Electron desktop app
  useEffect(() => {
    const desktop = window.coasterDesktop;
    if (!desktop) return;

    const applyProjectPayload = (payload: { filename: string; content: string } | null) => {
      if (!payload) return;
      if (payload.content.length > MAX_JSON_BYTES) {
        showToast(`Project file is too large: ${payload.filename}`);
        return;
      }
      try {
        const raw = JSON.parse(payload.content) as unknown;
        const validated = validateAndNormalizeCoasterConfig(raw);
        if (!validated) {
          showToast(`Invalid coaster project file: ${payload.filename}`);
          return;
        }
        commitConfig(() => validated);
        setSelectedLayerId(validated.layers[0]?.id ?? null);
        showToast(`Opened "${validated.projectName || payload.filename}"`);
      } catch {
        showToast(`Could not open ${payload.filename}`);
      }
    };

    desktop.getPendingProjectFile().then(applyProjectPayload).catch(() => {});
    return desktop.onOpenProjectFile(applyProjectPayload);
  }, [commitConfig, showToast]);

  // Debounced live 3D Manifold build (slightly longer debounce on phones for smooth slider drags)
  useEffect(() => {
    const reqId = ++buildCounterRef.current;
    setIsBuilding(true);
    const debounceMs =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches)
        ? 120
        : 65;

    const timer = window.setTimeout(async () => {
      try {
        const result = await buildCoaster(config);
        if (buildCounterRef.current === reqId) {
          setBuildResult(result);
          setIsBuilding(false);
        }
      } catch (err) {
        console.error('Coaster build failed:', err);
        if (buildCounterRef.current === reqId) {
          setIsBuilding(false);
          showToast('Could not build geometry for the current SVG/settings.');
        }
      }
    }, debounceMs);

    return () => window.clearTimeout(timer);
  }, [config, showToast]);

  // Layer actions
  const handleAddText = () => {
    const newLayer: TextLayer = {
      id: makeId('text'),
      name: 'Custom Text',
      type: 'text',
      visible: true,
      mode: 'raised',
      depth: 0.9,
      x: 0,
      y: 0,
      rotation: 0,
      color: '#f5f0e6',
      text: 'CHEERS',
      fontId: 'helvetiker-bold',
      fontSize: 10,
      letterSpacing: 0.8,
      lineHeight: 1.2,
      curveRadius: 0,
      borderOffset: 3.5,
      autoFitArc: true,
      arcSpanDeg: 360,
    };
    commitConfig((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
    setSelectedLayerId(newLayer.id);
    setActiveTab('design');
  };

  const handleSelectSvg = (rawSvgContent: string, sourceName: string) => {
    const svgContent = sanitizeSvgMarkup(rawSvgContent);
    if (!svgContent.toLowerCase().includes('<svg')) {
      showToast('Invalid SVG markup.');
      return;
    }
    if (svgModal.mode === 'replace' && selectedLayerId) {
      commitConfig((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== selectedLayerId || l.type !== 'svg') return l;
          const dims = computeSvgDimensionsMm({
            ...l,
            svgContent,
            widthMm: undefined,
            heightMm: undefined,
            lockAspect: true,
          });
          return {
            ...l,
            svgContent,
            sourceName,
            name: sourceName,
            widthMm: dims.widthMm,
            heightMm: dims.heightMm,
            lockAspect: true,
          };
        }),
      }));
      showToast(`Updated SVG to "${sourceName}"`);
      return;
    }

    const initialSize = Number((config.base.diameter * 0.42).toFixed(1));
    const draftLayer: SvgLayer = {
      id: makeId('svg'),
      name: sourceName,
      type: 'svg',
      visible: true,
      mode: 'raised',
      depth: 0.9,
      x: 0,
      y: 0,
      rotation: 0,
      color: '#f0b35c',
      svgContent,
      sourceName,
      size: initialSize,
      lockAspect: true,
      flipX: false,
      flipY: false,
    };
    const dims = computeSvgDimensionsMm(draftLayer);
    const newLayer: SvgLayer = {
      ...draftLayer,
      widthMm: dims.widthMm,
      heightMm: dims.heightMm,
    };
    commitConfig((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
    setSelectedLayerId(newLayer.id);
    setActiveTab('design');
    showToast(`Added "${sourceName}" SVG layer`);
  };

  const handleDropSvgFile = async (file: File) => {
    if (file.size > MAX_SVG_BYTES) {
      showToast('SVG file is too large (maximum 5 MB).');
      return;
    }
    try {
      const raw = await file.text();
      if (!raw.toLowerCase().includes('<svg')) {
        showToast('Please drop a valid .svg file.');
        return;
      }
      const text = sanitizeSvgMarkup(raw);
      const cleanName = file.name.replace(/\.svg$/i, '') || 'Uploaded SVG';
      const initialSize = Number((config.base.diameter * 0.45).toFixed(1));
      const draftLayer: SvgLayer = {
        id: makeId('svg'),
        name: cleanName,
        type: 'svg',
        visible: true,
        mode: 'raised',
        depth: 0.9,
        x: 0,
        y: 0,
        rotation: 0,
        color: '#f0b35c',
        svgContent: text,
        sourceName: cleanName,
        size: initialSize,
        lockAspect: true,
        flipX: false,
        flipY: false,
      };
      const dims = computeSvgDimensionsMm(draftLayer);
      const newLayer: SvgLayer = {
        ...draftLayer,
        widthMm: dims.widthMm,
        heightMm: dims.heightMm,
      };
      commitConfig((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
      setSelectedLayerId(newLayer.id);
      setActiveTab('design');
      showToast(`Imported "${cleanName}.svg" onto coaster`);
    } catch {
      showToast('Failed to read dropped SVG file.');
    }
  };

  const handleUpdateLayer = (id: string, patch: Partial<DesignLayer>) => {
    const enablingRing =
      'curveRadius' in patch &&
      typeof patch.curveRadius === 'number' &&
      patch.curveRadius !== 0;

    commitConfig((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => {
        if (l.id === id) {
          return { ...l, ...patch } as DesignLayer;
        }
        // Strictly enforce only one ring of curved text across the coaster
        if (enablingRing && l.type === 'text' && l.curveRadius !== 0) {
          return { ...l, curveRadius: 0 };
        }
        return l;
      }),
    }));
  };

  const handleDeleteLayer = (id: string) => {
    commitConfig((prev) => {
      const remaining = prev.layers.filter((l) => l.id !== id);
      if (selectedLayerId === id) {
        setSelectedLayerId(remaining[0]?.id ?? null);
      }
      return { ...prev, layers: remaining };
    });
  };

  const handleDuplicateLayer = (id: string) => {
    const source = config.layers.find((l) => l.id === id);
    if (!source) return;
    const copy: DesignLayer = {
      ...JSON.parse(JSON.stringify(source)),
      id: makeId(source.type),
      name: `${source.name} Copy`,
      y: Math.max(-35, source.y - 8),
    };
    // Keep strictly one ring of text when duplicating a curved text layer
    if (copy.type === 'text' && copy.curveRadius !== 0) {
      copy.curveRadius = 0;
    }
    commitConfig((prev) => ({ ...prev, layers: [...prev.layers, copy] }));
    setSelectedLayerId(copy.id);
  };

  const handleUploadFont = async (file: File) => {
    if (file.size > MAX_FONT_BYTES) {
      showToast('Font file is too large (maximum 15 MB).');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const id = makeId('font');
      const name = file.name.replace(/\.(ttf|otf|woff)$/i, '');
      registerCustomFont(id, buffer);
      setCustomFonts((prev) => [...prev, { id, name }]);

      if (selectedLayerId) {
        handleUpdateLayer(selectedLayerId, { fontId: id } as Partial<TextLayer>);
      }
      showToast(`Loaded custom font "${name}"`);
    } catch {
      showToast('Could not parse font file. Please use a valid .TTF or .OTF font.');
    }
  };

  const handleLoadPreset = (presetIdx: number) => {
    const preset = COASTER_PRESETS[presetIdx];
    const cloned = cloneConfig(preset.config);
    commitConfig(() => cloned);
    setSelectedLayerId(cloned.layers[0]?.id ?? null);
    showToast(`Loaded "${preset.name}" template`);
  };

  // Export Handlers
  const handleExport3mf = async () => {
    if (!buildResult || buildResult.parts.length === 0) return;
    setIsExporting('3mf');
    try {
      const outcome = await exportMultiColor3mf(buildResult.parts, config.projectName);
      if (outcome !== 'cancelled') {
        const verb = outcome === 'shared' ? 'Shared' : 'Exported';
        showToast(
          `${verb} ${sanitizeFilename(config.projectName)}.3mf (${buildResult.parts.length} ${
            buildResult.parts.length === 1 ? 'part' : 'multi-color parts'
          })`
        );
      }
    } finally {
      setIsExporting(null);
      setExportMenuOpen(false);
    }
  };

  const handleExportStl = async () => {
    setIsExporting('stl');
    try {
      const outcome = await exportUnifiedStl(config);
      if (outcome !== 'cancelled') {
        const verb = outcome === 'shared' ? 'Shared' : 'Exported';
        showToast(`${verb} watertight ${sanitizeFilename(config.projectName)}.stl`);
      }
    } catch (err) {
      console.error(err);
      showToast('STL export failed. Please try again.');
    } finally {
      setIsExporting(null);
      setExportMenuOpen(false);
    }
  };

  const handleExportPartsZip = async () => {
    if (!buildResult || buildResult.parts.length === 0) return;
    setIsExporting('zip');
    try {
      const outcome = await exportSeparateStlsZip(buildResult.parts, config.projectName);
      if (outcome !== 'cancelled') {
        const verb = outcome === 'shared' ? 'Shared' : 'Exported';
        showToast(`${verb} ${buildResult.parts.length} separate STL files (.zip)`);
      }
    } finally {
      setIsExporting(null);
      setExportMenuOpen(false);
    }
  };

  const handleSaveProjectJson = async () => {
    const outcome = await exportProjectJson(config);
    setExportMenuOpen(false);
    if (outcome !== 'cancelled') {
      const verb = outcome === 'shared' ? 'Shared' : 'Saved';
      showToast(`${verb} coaster project file (.json)`);
    }
  };

  const handleLoadProjectJson = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_JSON_BYTES) {
      showToast('Project file is too large (maximum 5 MB).');
      return;
    }
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      const validated = validateAndNormalizeCoasterConfig(raw);
      if (!validated) {
        showToast('Invalid coaster project file.');
        return;
      }
      commitConfig(() => validated);
      setSelectedLayerId(validated.layers[0]?.id ?? null);
      showToast(`Loaded "${validated.projectName || 'Coaster Project'}"`);
    } catch {
      showToast('Could not read project JSON file.');
    }
  };

  return (
    <div className="flex flex-col h-[100dvh] w-screen bg-slate-950 text-slate-100 overflow-hidden">
      {/* TOP HEADER BAR */}
      <header className="safe-top shrink-0 bg-slate-900/95 border-b border-slate-800 z-20">
        <div className="h-13 sm:h-14 flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-4">
          {/* Brand + Project Name + Undo/Redo */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <div className="flex items-center gap-2 shrink-0">
              <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
                <Shapes className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-slate-950 stroke-[2.4]" />
              </div>
              <div className="leading-tight hidden lg:block">
                <div className="text-sm font-bold tracking-tight text-white">
                  CoasterCraft <span className="text-amber-400">3D</span>
                </div>
                <div className="text-[10px] text-slate-400">STL & Multi-Color 3MF Studio</div>
              </div>
            </div>

            <div className="h-5 w-px bg-slate-800 hidden lg:block" />

            <input
              type="text"
              value={config.projectName}
              onChange={(e) =>
                dispatchHistory({
                  type: 'SET_SILENT',
                  updater: (prev) => ({ ...prev, projectName: e.target.value }),
                })
              }
              aria-label="Project name"
              className="min-w-0 flex-1 max-w-[135px] sm:max-w-[224px] rounded-lg bg-slate-800/70 border border-slate-700/70 hover:border-slate-600 focus:border-amber-400 focus:outline-none px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-100 truncate"
            />

            {/* Undo / Redo (accessible on phones, tablets, and desktop) */}
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              <button
                type="button"
                disabled={!canUndo}
                onClick={handleUndo}
                title="Undo (Ctrl/Cmd+Z)"
                aria-label="Undo"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:pointer-events-none"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={handleRedo}
                title="Redo (Ctrl/Cmd+Shift+Z)"
                aria-label="Redo"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30 disabled:pointer-events-none"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Support & Export Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSplashOpen(true)}
              title="App Overview & Support"
              aria-label="App overview and support"
              className="p-1.5 sm:p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-slate-300 hover:text-amber-300 transition-colors"
            >
              <Info className="h-4 w-4" />
            </button>

            <div className="hidden lg:flex">
              <BuyMeCoffeeButton />
            </div>

            <button
              type="button"
              disabled={isBuilding || !!isExporting || !buildResult}
              onClick={handleExportStl}
              className="hidden sm:flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-300" />
              <span>{isExporting === 'stl' ? 'Exporting…' : 'Export STL'}</span>
            </button>

            <div className="relative flex items-center">
              <button
                type="button"
                disabled={isBuilding || !!isExporting || !buildResult}
                onClick={handleExport3mf}
                className="flex items-center gap-1 sm:gap-1.5 rounded-l-xl bg-amber-500 hover:bg-amber-400 px-2.5 sm:px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors shadow-md shadow-amber-500/20 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="sm:hidden">{isExporting === '3mf' ? '…' : '3MF'}</span>
                <span className="hidden sm:inline">
                  {isExporting === '3mf' ? 'Exporting…' : 'Export 3MF'}
                </span>
                <span className="hidden md:inline rounded bg-slate-950/15 px-1.5 py-0.5 text-[10px] font-bold">
                  Multi-Color
                </span>
              </button>
              <button
                type="button"
                aria-label="More export & project options"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="rounded-r-xl bg-amber-600 hover:bg-amber-500 border-l border-amber-700/40 px-2 py-2 text-slate-950 transition-colors"
              >
                <ChevronDown className="h-4 w-4" />
              </button>

              {exportMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setExportMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-11 z-40 w-60 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 space-y-0.5">
                    <button
                      type="button"
                      disabled={isBuilding || !!isExporting || !buildResult}
                      onClick={handleExportStl}
                      className="sm:hidden w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Download className="h-4 w-4 text-amber-400 shrink-0" />
                      <div>
                        <div className="font-medium">
                          {isExporting === 'stl' ? 'Exporting STL…' : 'Export Unified STL (.stl)'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Single watertight mesh
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={isBuilding || !!isExporting || !buildResult}
                      onClick={handleExportPartsZip}
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                      <FileArchive className="h-4 w-4 text-amber-400 shrink-0" />
                      <div>
                        <div className="font-medium">Separate STLs (.zip)</div>
                        <div className="text-[10px] text-slate-400">
                          One STL per color / part
                        </div>
                      </div>
                    </button>
                    <div className="my-1 border-t border-slate-800" />
                    <button
                      type="button"
                      onClick={handleSaveProjectJson}
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <Save className="h-4 w-4 text-slate-400 shrink-0" />
                      <span>Save Project (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        loadJsonInputRef.current?.click();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <FolderOpen className="h-4 w-4 text-slate-400 shrink-0" />
                      <span>Load Project (.json)</span>
                    </button>
                  </div>
                </>
              )}
              <input
                ref={loadJsonInputRef}
                type="file"
                accept=".json,.coaster,application/json,text/plain"
                className="hidden"
                onChange={(e) => {
                  handleLoadProjectJson(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* MAIN STUDIO WORKSPACE (Vertical split on phones, side-by-side on md+) */}
      <div className="flex-1 flex flex-col-reverse md:flex-row min-h-0 overflow-hidden">
        {/* INSPECTOR PANEL (Bottom drawer on mobile, left sidebar on md+) */}
        <aside
          className={`${
            mobileViewportExpanded ? 'hidden md:flex' : 'flex-1 md:flex-none flex'
          } w-full md:w-[355px] lg:w-[375px] shrink-0 flex-col bg-slate-900/90 border-t md:border-t-0 md:border-r border-slate-800 min-h-0 safe-bottom`}
        >
          {/* 3-Tab Switcher */}
          <div className="grid grid-cols-3 gap-1 p-2 sm:p-2.5 border-b border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('design')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                activeTab === 'design'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Text & SVG</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('base')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                activeTab === 'base'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Shapes className="h-3.5 w-3.5" />
              <span>Base & Rim</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                activeTab === 'templates'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Templates</span>
            </button>
          </div>

          {/* Scrollable Tab Body */}
          <div className="flex-1 overflow-y-auto px-3.5 pt-3.5">
            {activeTab === 'design' && (
              <LayersPanel
                base={config.base}
                layers={config.layers}
                selectedLayerId={selectedLayerId}
                customFonts={customFonts}
                onSelectLayer={setSelectedLayerId}
                onAddText={handleAddText}
                onOpenSvgPicker={(mode) => setSvgModal({ open: true, mode })}
                onUpdateLayer={handleUpdateLayer}
                onDeleteLayer={handleDeleteLayer}
                onDuplicateLayer={handleDuplicateLayer}
                onUploadFont={handleUploadFont}
              />
            )}

            {activeTab === 'base' && (
              <BasePanel
                base={config.base}
                onChange={(base) => commitConfig((prev) => ({ ...prev, base }))}
              />
            )}

            {activeTab === 'templates' && (
              <div className="space-y-2.5 pb-6">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Start From a Print-Ready Template
                </div>
                {COASTER_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadPreset(idx)}
                    className="w-full text-left rounded-xl bg-slate-800/50 hover:bg-slate-800 border border-slate-700/70 hover:border-amber-400/70 p-3.5 transition-all group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100 group-hover:text-amber-300 transition-colors">
                        {preset.name}
                      </span>
                      <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        {preset.badge}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">{preset.subtitle}</div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.config.base.color }}
                      />
                      {preset.config.base.rim.enabled && !preset.config.base.rim.useBaseColor && (
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.config.base.rim.color }}
                        />
                      )}
                      {preset.config.layers
                        .filter((l) => l.mode !== 'recessed')
                        .slice(0, 3)
                        .map((l) => (
                          <span
                            key={l.id}
                            className="h-3.5 w-3.5 rounded-full border border-white/20"
                            style={{ backgroundColor: l.color }}
                          />
                        ))}
                      <span className="ml-auto text-[10px] text-slate-500">
                        {preset.config.base.diameter} mm · {preset.config.layers.length} layers
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* INTERACTIVE 3D VIEWPORT (Top ~44% on phones, full right pane on md+) */}
        <div
          className={`${
            mobileViewportExpanded
              ? 'flex-1'
              : 'h-[44%] min-h-[210px] shrink-0 md:h-full md:flex-1'
          } flex min-w-0 min-h-0`}
        >
          <CoasterViewport
            parts={buildResult?.parts ?? []}
            stats={buildResult?.stats ?? null}
            isBuilding={isBuilding}
            onDropSvgFile={handleDropSvgFile}
            isMobileExpanded={mobileViewportExpanded}
            onToggleMobileExpand={() => setMobileViewportExpanded((v) => !v)}
          />
        </div>
      </div>

      {/* Welcome / Overview Splash Screen */}
      <SplashScreen
        isOpen={splashOpen}
        hideOnStartup={hideSplashOnStartup}
        onToggleHideOnStartup={handleToggleHideSplash}
        onClose={() => setSplashOpen(false)}
      />

      {/* SVG Picker / Upload Modal */}
      <SvgPickerModal
        isOpen={svgModal.open}
        mode={svgModal.mode}
        onClose={() => setSvgModal((s) => ({ ...s, open: false }))}
        onSelectSvg={handleSelectSvg}
      />

      {/* Floating Confirmation Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-slate-900 border border-emerald-500/50 px-4 py-2 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
