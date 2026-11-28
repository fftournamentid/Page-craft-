import React, { useEffect, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import {
  DimensionUnit,
  dimensionToInches,
  inchesToDimension,
} from '../types/studio';

interface CustomSizeControlsProps {
  width: number;
  height: number;
  unit: DimensionUnit;
  /** DPI used when converting between px and physical units (300/150 for resizer, 96 for PDF) */
  referenceDpi: number;
  summaryText: string;
  onChange: (next: {
    customWidth: number;
    customHeight: number;
    customUnit: DimensionUnit;
  }) => void;
}

const UNIT_OPTIONS: Array<{ value: DimensionUnit; label: string }> = [
  { value: 'in', label: 'in' },
  { value: 'px', label: 'px' },
  { value: 'mm', label: 'mm' },
  { value: 'cm', label: 'cm' },
];

export const CustomSizeControls: React.FC<CustomSizeControlsProps> = ({
  width,
  height,
  unit,
  referenceDpi,
  summaryText,
  onChange,
}) => {
  const [widthDraft, setWidthDraft] = useState(String(width));
  const [heightDraft, setHeightDraft] = useState(String(height));

  // Keep draft inputs in sync when parent changes values (e.g. swap or unit conversion)
  useEffect(() => {
    setWidthDraft((prev) => (parseFloat(prev) === width ? prev : String(width)));
  }, [width]);

  useEffect(() => {
    setHeightDraft((prev) => (parseFloat(prev) === height ? prev : String(height)));
  }, [height]);

  const handleWidthChange = (raw: string) => {
    setWidthDraft(raw);
    const parsed = parseFloat(raw);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onChange({ customWidth: parsed, customHeight: height, customUnit: unit });
    }
  };

  const handleHeightChange = (raw: string) => {
    setHeightDraft(raw);
    const parsed = parseFloat(raw);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onChange({ customWidth: width, customHeight: parsed, customUnit: unit });
    }
  };

  const handleWidthBlur = () => {
    const parsed = parseFloat(widthDraft);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setWidthDraft(String(width));
    }
  };

  const handleHeightBlur = () => {
    const parsed = parseFloat(heightDraft);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setHeightDraft(String(height));
    }
  };

  const handleSwap = () => {
    setWidthDraft(String(height));
    setHeightDraft(String(width));
    onChange({
      customWidth: height,
      customHeight: width,
      customUnit: unit,
    });
  };

  const handleUnitChange = (nextUnit: DimensionUnit) => {
    if (nextUnit === unit) return;
    const widthIn = dimensionToInches(width, unit, referenceDpi);
    const heightIn = dimensionToInches(height, unit, referenceDpi);
    const nextW = inchesToDimension(widthIn, nextUnit, referenceDpi);
    const nextH = inchesToDimension(heightIn, nextUnit, referenceDpi);
    setWidthDraft(String(nextW));
    setHeightDraft(String(nextH));
    onChange({
      customWidth: nextW,
      customHeight: nextH,
      customUnit: nextUnit,
    });
  };

  return (
    <div className="mt-2.5 p-3 rounded-xl bg-[#F5F5FA] border border-[#E4E5EF] space-y-2.5">
      <div className="flex items-end gap-1.5">
        {/* Width */}
        <div className="flex-1 min-w-0">
          <label className="block text-[11px] font-semibold text-[#5A6072] mb-1">
            Width
          </label>
          <input
            type="number"
            inputMode="decimal"
            min={unit === 'px' ? 10 : 0.1}
            step="any"
            value={widthDraft}
            onChange={(e) => handleWidthChange(e.target.value)}
            onBlur={handleWidthBlur}
            aria-label="Custom width"
            className="w-full h-9 px-2.5 rounded-lg border border-[#DCE0EC] bg-white font-mono text-xs tabular-nums text-[#1A1D26] focus:border-[#E5322D]"
          />
        </div>

        {/* Swap Button (⇄) */}
        <button
          type="button"
          onClick={handleSwap}
          className="h-9 w-8 rounded-lg border border-[#DCE0EC] bg-white hover:bg-[#FEF4F4] hover:border-[#E5322D] hover:text-[#E5322D] active:scale-95 text-[#5A6072] flex items-center justify-center shrink-0 transition-all"
          title="Swap Width and Height"
          aria-label="Swap Width and Height"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {/* Height */}
        <div className="flex-1 min-w-0">
          <label className="block text-[11px] font-semibold text-[#5A6072] mb-1">
            Height
          </label>
          <input
            type="number"
            inputMode="decimal"
            min={unit === 'px' ? 10 : 0.1}
            step="any"
            value={heightDraft}
            onChange={(e) => handleHeightChange(e.target.value)}
            onBlur={handleHeightBlur}
            aria-label="Custom height"
            className="w-full h-9 px-2.5 rounded-lg border border-[#DCE0EC] bg-white font-mono text-xs tabular-nums text-[#1A1D26] focus:border-[#E5322D]"
          />
        </div>

        {/* Unit Selector Dropdown */}
        <div className="w-[68px] shrink-0">
          <label className="block text-[11px] font-semibold text-[#5A6072] mb-1">
            Unit
          </label>
          <select
            value={unit}
            onChange={(e) => handleUnitChange(e.target.value as DimensionUnit)}
            aria-label="Dimension unit"
            className="w-full h-9 px-2 rounded-lg border border-[#DCE0EC] bg-white font-mono text-xs font-semibold text-[#1A1D26] focus:border-[#E5322D] cursor-pointer"
          >
            {UNIT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#5A6072] font-mono tabular-nums pt-0.5">
        <span>Output</span>
        <span className="font-semibold text-[#1A1D26]">{summaryText}</span>
      </div>
    </div>
  );
};
