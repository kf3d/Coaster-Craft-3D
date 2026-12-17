import React from 'react';
import type { BaseConfig, CoasterShape } from '../types/coaster';
import { ColorPickerField, SliderField, ToggleRow } from './ControlPrimitives';

interface BasePanelProps {
  base: BaseConfig;
  onChange: (next: BaseConfig) => void;
}

const SHAPE_OPTIONS: { id: CoasterShape; label: string; icon: React.ReactNode }[] = [
  {
    id: 'circle',
    label: 'Circle',
    icon: <circle cx="16" cy="16" r="12" fill="currentColor" />,
  },
  {
    id: 'rounded-square',
    label: 'Square',
    icon: <rect x="4" y="4" width="24" height="24" rx="5" fill="currentColor" />,
  },
  {
    id: 'hexagon',
    label: 'Hexagon',
    icon: <polygon points="16,3 27.5,9.5 27.5,22.5 16,29 4.5,22.5 4.5,9.5" fill="currentColor" />,
  },
  {
    id: 'octagon',
    label: 'Octagon',
    icon: (
      <polygon
        points="11,4 21,4 28,11 28,21 21,28 11,28 4,21 4,11"
        fill="currentColor"
      />
    ),
  },
  {
    id: 'squircle',
    label: 'Squircle',
    icon: (
      <path
        d="M16 3.5 C24.5 3.5 28.5 7.5 28.5 16 C28.5 24.5 24.5 28.5 16 28.5 C7.5 28.5 3.5 24.5 3.5 16 C3.5 7.5 7.5 3.5 16 3.5 Z"
        fill="currentColor"
      />
    ),
  },
  {
    id: 'scalloped',
    label: 'Scalloped',
    icon: (
      <path
        d="M16 3 C18 3 19.5 4.5 21 4.8 C22.8 5.2 24.8 4.8 26 6.2 C27.2 7.5 26.8 9.4 27.2 11 C27.6 12.6 29 14 29 16 C29 18 27.6 19.4 27.2 21 C26.8 22.6 27.2 24.5 26 25.8 C24.8 27.2 22.8 26.8 21 27.2 C19.5 27.5 18 29 16 29 C14 29 12.5 27.5 11 27.2 C9.2 26.8 7.2 27.2 6 25.8 C4.8 24.5 5.2 22.6 4.8 21 C4.4 19.4 3 18 3 16 C3 14 4.4 12.6 4.8 11 C5.2 9.4 4.8 7.5 6 6.2 C7.2 4.8 9.2 5.2 11 4.8 C12.5 4.5 14 3 16 3 Z"
        fill="currentColor"
      />
    ),
  },
];

export const BasePanel: React.FC<BasePanelProps> = ({ base, onChange }) => {
  const update = (patch: Partial<BaseConfig>) => onChange({ ...base, ...patch });

  return (
    <div className="space-y-5 pb-6">
      {/* Coaster Shape Selector */}
      <section className="space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Coaster Shape
        </div>
        <div className="grid grid-cols-3 gap-2">
          {SHAPE_OPTIONS.map((opt) => {
            const active = base.shape === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ shape: opt.id })}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 transition-all ${
                  active
                    ? 'bg-amber-500/15 border-amber-400 text-amber-300 shadow-sm'
                    : 'bg-slate-800/50 border-slate-700/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                <svg viewBox="0 0 32 32" className="h-7 w-7">
                  {opt.icon}
                </svg>
                <span className="text-[11px] font-medium">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Core Dimensions */}
      <section className="space-y-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60 p-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Dimensions
        </div>

        <SliderField
          label="Diameter / Width"
          value={base.diameter}
          min={65}
          max={140}
          step={1}
          onChange={(diameter) => update({ diameter })}
        />

        <SliderField
          label="Base Thickness"
          value={base.thickness}
          min={2.5}
          max={10}
          step={0.2}
          onChange={(thickness) => update({ thickness })}
        />

        <SliderField
          label="Edge Chamfer (Bevel)"
          value={base.bevelSize}
          min={0}
          max={1.5}
          step={0.1}
          onChange={(bevelSize) => update({ bevelSize })}
        />

        {base.shape === 'rounded-square' && (
          <SliderField
            label="Corner Radius"
            value={base.cornerRadius}
            min={2}
            max={Math.floor(base.diameter * 0.42)}
            step={1}
            onChange={(cornerRadius) => update({ cornerRadius })}
          />
        )}

        <div className="pt-1 border-t border-slate-700/60">
          <ColorPickerField
            label="Base Filament Color"
            value={base.color}
            onChange={(color) => update({ color })}
          />
        </div>
      </section>

      {/* Outer Lip / Rim */}
      <section className="space-y-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60 p-3.5">
        <ToggleRow
          label="Raised Outer Rim"
          description="Catches condensation & frames artwork"
          checked={base.rim.enabled}
          onChange={(enabled) => update({ rim: { ...base.rim, enabled } })}
        />

        {base.rim.enabled && (
          <div className="space-y-3 pt-2 border-t border-slate-700/60">
            <SliderField
              label="Rim Width"
              value={base.rim.width}
              min={1.6}
              max={10}
              step={0.2}
              onChange={(width) => update({ rim: { ...base.rim, width } })}
            />
            <SliderField
              label="Rim Height"
              value={base.rim.height}
              min={0.4}
              max={4.0}
              step={0.1}
              onChange={(height) => update({ rim: { ...base.rim, height } })}
            />
            <ToggleRow
              label="Match Base Color"
              description="Merge rim seamlessly into base mesh"
              checked={base.rim.useBaseColor}
              onChange={(useBaseColor) =>
                update({ rim: { ...base.rim, useBaseColor } })
              }
            />
            {!base.rim.useBaseColor && (
              <ColorPickerField
                label="Rim Accent Color"
                value={base.rim.color}
                onChange={(color) => update({ rim: { ...base.rim, color } })}
              />
            )}
          </div>
        )}
      </section>

      {/* Bottom Cork Pad Recess */}
      <section className="space-y-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60 p-3.5">
        <ToggleRow
          label="Bottom Cork Pad Recess"
          description="Underside pocket for adhesive cork or felt"
          checked={base.corkRecess.enabled}
          onChange={(enabled) =>
            update({ corkRecess: { ...base.corkRecess, enabled } })
          }
        />

        {base.corkRecess.enabled && (
          <div className="space-y-3 pt-2 border-t border-slate-700/60">
            <SliderField
              label="Pocket Depth"
              value={base.corkRecess.depth}
              min={0.4}
              max={Math.max(0.6, Number((base.thickness - 1.5).toFixed(1)))}
              step={0.1}
              onChange={(depth) =>
                update({ corkRecess: { ...base.corkRecess, depth } })
              }
            />
            <SliderField
              label="Outer Wall Margin"
              value={base.corkRecess.margin}
              min={3}
              max={15}
              step={0.5}
              onChange={(margin) =>
                update({ corkRecess: { ...base.corkRecess, margin } })
              }
            />
            <p className="text-[11px] text-slate-400">
              Tip: Click <span className="text-amber-300 font-medium">Bottom</span> in
              the viewport bar to inspect the cork recess.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
