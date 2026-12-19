import React, { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { SVG_LIBRARY, type SvgLibraryItem } from '../data/svgLibrary';
import {
  MAX_SVG_BYTES,
  sanitizeSvgMarkup,
  svgToPreviewDataUrl,
} from '../engine/validation';

interface SvgPickerModalProps {
  isOpen: boolean;
  mode: 'add' | 'replace';
  onClose: () => void;
  onSelectSvg: (svgContent: string, name: string) => void;
}

const CATEGORIES: ('All' | SvgLibraryItem['category'])[] = [
  'All',
  'Drink',
  'Nature',
  'Science',
  'Geometric',
  'Symbols',
];

export const SvgPickerModal: React.FC<SvgPickerModalProps> = ({
  isOpen,
  mode,
  onClose,
  onSelectSvg,
}) => {
  const [category, setCategory] = useState<'All' | SvgLibraryItem['category']>('All');
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const filtered =
    category === 'All'
      ? SVG_LIBRARY
      : SVG_LIBRARY.filter((item) => item.category === category);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > MAX_SVG_BYTES) {
      setError('SVG file is too large (maximum 5 MB).');
      return;
    }
    try {
      const raw = await file.text();
      if (!raw.toLowerCase().includes('<svg')) {
        setError('That file does not appear to contain valid <svg> markup.');
        return;
      }
      const sanitized = sanitizeSvgMarkup(raw);
      const cleanName = file.name.replace(/\.svg$/i, '');
      onSelectSvg(sanitized, cleanName || 'Custom SVG');
      onClose();
    } catch {
      setError('Could not read the SVG file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-white">
              {mode === 'add' ? 'Add SVG Artwork' : 'Replace SVG Artwork'}
            </h2>
            <p className="text-xs text-slate-400">
              Upload your own vector SVG file or pick a print-ready icon below
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Upload Dropzone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFileChange(e.dataTransfer.files[0]);
            }}
            className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700 bg-slate-800/40 hover:border-amber-400/70 hover:bg-amber-500/5 px-4 py-6 cursor-pointer transition-colors"
          >
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <Upload className="h-5 w-5" />
            </div>
            <div className="text-sm font-medium text-slate-200">
              Click to upload an <span className="text-amber-300">.SVG</span> file or drag & drop
            </div>
            <div className="text-[11px] text-slate-400">
              Supports filled shapes, paths, polygons, and stroked line art
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".svg,image/svg+xml,text/xml"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0])}
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-950/70 border border-rose-500/40 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Built-in Vector Library */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Built-in Print-Ready Icons
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      category === cat
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSvg(item.svg, item.name);
                    onClose();
                  }}
                  className="group flex flex-col items-center gap-2 rounded-xl bg-slate-800/50 border border-slate-700/70 hover:border-amber-400 hover:bg-amber-500/10 p-3 transition-all"
                >
                  <img
                    src={svgToPreviewDataUrl(item.svg, '#e2e8f0')}
                    alt={item.name}
                    className="h-12 w-12 object-contain pointer-events-none"
                  />
                  <span className="text-[11px] font-medium text-slate-300 group-hover:text-white">
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
