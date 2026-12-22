"use client";

import React from "react";
import {
  SHIFT_BANDS,
  SHIFT_CATEGORIES,
  type ShiftBand,
  type ShiftCategory,
} from "@repo/rota-engine";
import {
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/ui";
import type { SchemeItem } from "../../../../../../lib/types/facility";
import type { Resident } from "../../../../../../lib/types/resident";
import { SHIFT_CATEGORY_LABELS } from "./rotaWorkspaceUtils";

interface UnifiedShiftFormFieldsProps {
  ukDateKey: string;
  onUkDateKeyChange: (v: string) => void;
  startHHMM: string;
  onStartHHMMChange: (v: string) => void;
  endHHMM: string;
  onEndHHMMChange: (v: string) => void;
  shiftCategory: ShiftCategory;
  onShiftCategoryChange: (v: ShiftCategory) => void;
  shiftBand: ShiftBand;
  onShiftBandChange: (v: ShiftBand) => void;
  status: "Draft" | "Published";
  onStatusChange: (v: "Draft" | "Published") => void;
  wingId: string;
  onWingIdChange: (v: string) => void;
  wings: Array<{ id: string; name: string }>;
  schemeId: string;
  onSchemeIdChange: (v: string) => void;
  schemes: SchemeItem[];
  breakMins: string;
  onBreakMinsChange: (v: string) => void;
  isBreakPaid: boolean;
  onIsBreakPaidChange: (v: boolean) => void;
  residents: Resident[];
  selectedResidentIds: string[];
  onToggleResident: (id: string) => void;
}

export function UnifiedShiftFormFields({
  ukDateKey,
  onUkDateKeyChange,
  startHHMM,
  onStartHHMMChange,
  endHHMM,
  onEndHHMMChange,
  shiftCategory,
  onShiftCategoryChange,
  shiftBand,
  onShiftBandChange,
  status,
  onStatusChange,
  wingId,
  onWingIdChange,
  wings,
  schemeId,
  onSchemeIdChange,
  schemes,
  breakMins,
  onBreakMinsChange,
  isBreakPaid,
  onIsBreakPaidChange,
  residents,
  selectedResidentIds,
  onToggleResident,
}: UnifiedShiftFormFieldsProps): React.JSX.Element {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1">
        <div className="space-y-1">
          <Label required className="text-md font-bold text-slate-800">
            Date (UK)
          </Label>
          <Input
            type="date"
            value={ukDateKey}
            onChange={(e) => onUkDateKeyChange(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label required className="text-md font-bold text-slate-800">
            Start Time (UK)
          </Label>
          <Input
            type="time"
            value={startHHMM}
            onChange={(e) => onStartHHMMChange(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label required className="text-md font-bold text-slate-800">
            End Time (UK)
          </Label>
          <Input
            type="time"
            value={endHHMM}
            onChange={(e) => onEndHHMMChange(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Shift Category
          </Label>
          <Select
            value={shiftCategory}
            onValueChange={(v) => onShiftCategoryChange(v as ShiftCategory)}
          >
            <SelectTrigger className="rounded-xl bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white">
              {SHIFT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {SHIFT_CATEGORY_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">Shift Band</Label>
          <Select
            value={shiftBand}
            onValueChange={(v) => onShiftBandChange(v as ShiftBand)}
          >
            <SelectTrigger className="rounded-xl bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white">
              {SHIFT_BANDS.map((b) => (
                <SelectItem key={b} value={b}>
                  {b}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">Status</Label>
          <Select
            value={status}
            onValueChange={(v) => onStatusChange(v as "Draft" | "Published")}
          >
            <SelectTrigger className="rounded-xl bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="Draft">Draft</SelectItem>
              <SelectItem value="Published">Published</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Wing / Property
          </Label>
          <Select value={wingId} onValueChange={onWingIdChange}>
            <SelectTrigger className="rounded-xl bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="none">Unassigned / Branch-Wide</SelectItem>
              {wings.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {schemes.length > 0 && (
          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">Scheme</Label>
            <Select value={schemeId} onValueChange={onSchemeIdChange}>
              <SelectTrigger className="rounded-xl bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-white">
                <SelectItem value="none">None</SelectItem>
                {schemes.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Break (minutes)
          </Label>
          <Input
            type="number"
            min={0}
            max={240}
            value={breakMins}
            onChange={(e) => onBreakMinsChange(e.target.value)}
          />
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
        <Checkbox
          checked={isBreakPaid}
          onCheckedChange={(v) => onIsBreakPaidChange(Boolean(v))}
        />
        Break is Paid
      </label>

      {residents.length > 0 && (
        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Target Residents / People Supported (Optional)
          </Label>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto rounded-xl border border-slate-200 p-2 bg-slate-50/50">
            {residents.map((r) => {
              const active = selectedResidentIds.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onToggleResident(r.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                    active
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-white text-slate-700 border-slate-200"
                  }`}
                >
                  {r.fullName}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
