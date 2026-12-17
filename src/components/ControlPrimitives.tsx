import React from 'react';
import { FILAMENT_SWATCHES } from '../data/presets';

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  inputStep?: number;
  unit?: string;
  onChange: (value: number) => void;
}

export const SliderField: React.FC<SliderFieldProps> = ({
  label,
  value,
  min,
  max,
  step = 0.5,
  inputStep,
  unit = 'mm',
  onChange,
}) => {
  const effectiveInputStep = inputStep ?? step;
  const decimals = effectiveInputStep < 0.1 ? 2 : effectiveInputStep < 1 ? 1 : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-300">{label}</span>
        <div className="flex items-center gap-1 rounded-md bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] text-amber-300 border border-slate-700/70">
          <input
            type="number"
            value={Number(value.toFixed(decimals))}
            min={min}
            max={max}
            step={effectiveInputStep}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (!Number.isNaN(parsed)) {
                onChange(Math.min(max, Math.max(min, parsed)));
              }
            }}
            className="w-14 bg-transparent text-right focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          {unit && <span className="text-slate-400">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full"
      />
    </div>
  );
};

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  description,
  checked,
  onChange,
}) => (
  <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
    <div>
      <div className="text-xs font-semibold text-slate-200">{label}</div>
      {description && <div className="text-[11px] text-slate-400">{description}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-amber-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  </label>
);

interface ColorPickerFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

export const ColorPickerField: React.FC<ColorPickerFieldProps> = ({
  label,
  value,
  onChange,
}) => (
  <div className="space-y-2">
    <div className="flex items-center justify-between">
      <span className="text-xs font-medium text-slate-300">{label}</span>
      <label className="flex items-center gap-1.5 cursor-pointer rounded-md bg-slate-800/80 px-2 py-0.5 border border-slate-700/70 hover:border-slate-500">
        <span
          className="h-3.5 w-3.5 rounded-sm border border-white/20"
          style={{ backgroundColor: value }}
        />
        <span className="font-mono text-[11px] uppercase text-slate-300">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="sr-only"
        />
      </label>
    </div>
    <div className="grid grid-cols-12 gap-1.5">
      {FILAMENT_SWATCHES.map((swatch) => {
        const active = swatch.hex.toLowerCase() === value.toLowerCase();
        return (
          <button
            key={swatch.hex}
            type="button"
            title={swatch.name}
            onClick={() => onChange(swatch.hex)}
            className={`h-5 w-full rounded-md border transition-transform hover:scale-110 ${
              active
                ? 'border-amber-400 ring-2 ring-amber-400/50 scale-105'
                : 'border-white/15'
            }`}
            style={{ backgroundColor: swatch.hex }}
          />
        );
      })}
    </div>
  </div>
);
