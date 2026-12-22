"use client";

import React from "react";
import { WING_CARE_SETTINGS } from "@repo/rota-engine";
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/ui";

interface WingSettingGeofenceFieldsProps {
  careSettingOverride: string;
  onCareSettingOverrideChange: (val: string) => void;
  latitude: string;
  onLatitudeChange: (val: string) => void;
  longitude: string;
  onLongitudeChange: (val: string) => void;
  geofenceRadiusMeters: string;
  onGeofenceRadiusMetersChange: (val: string) => void;
}

export function WingSettingGeofenceFields({
  careSettingOverride,
  onCareSettingOverrideChange,
  latitude,
  onLatitudeChange,
  longitude,
  onLongitudeChange,
  geofenceRadiusMeters,
  onGeofenceRadiusMetersChange,
}: WingSettingGeofenceFieldsProps): React.JSX.Element {
  return (
    <div className="space-y-2 pt-2 border-t border-slate-100">
      <div className="text-xs font-bold text-slate-700">
        Rota Care Setting Override &amp; Geofence (Optional)
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1">
        <div className="space-y-1">
          <Label className="text-md font-medium text-slate-700">
            Care Setting Override
          </Label>
          <Select
            value={careSettingOverride || "inherit"}
            onValueChange={(v) =>
              onCareSettingOverrideChange(v === "inherit" ? "" : v)
            }
          >
            <SelectTrigger className="w-full bg-white">
              <SelectValue placeholder="Inherit Branch" />
            </SelectTrigger>
            <SelectContent className="bg-white border-slate-200">
              <SelectItem value="inherit">Inherit Branch</SelectItem>
              {WING_CARE_SETTINGS.map((ws) => (
                <SelectItem key={ws} value={ws}>
                  {ws}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-md font-medium text-slate-700">Latitude</Label>
          <Input
            type="number"
            step="0.000001"
            value={latitude}
            onChange={(e) => onLatitudeChange(e.target.value)}
            placeholder="53.9599"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-medium text-slate-700">
            Longitude
          </Label>
          <Input
            type="number"
            step="0.000001"
            value={longitude}
            onChange={(e) => onLongitudeChange(e.target.value)}
            placeholder="-1.0872"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-medium text-slate-700">
            Geofence Radius (m)
          </Label>
          <Input
            type="number"
            min={10}
            max={10000}
            value={geofenceRadiusMeters}
            onChange={(e) => onGeofenceRadiusMetersChange(e.target.value)}
            placeholder="150"
          />
        </div>
      </div>
    </div>
  );
}
