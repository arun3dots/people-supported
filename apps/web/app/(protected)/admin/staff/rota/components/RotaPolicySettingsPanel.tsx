"use client";

import React, { useEffect, useState } from "react";
import { Building2, MapPin } from "lucide-react";
import {
  CARE_SETTINGS,
  WING_CARE_SETTINGS,
  type CareSetting,
  type WingCareSetting,
} from "@repo/rota-engine";
import {
  Button,
  Card,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useUpdateBranchCareSettingMutation,
  useUpdateWingCareSettingMutation,
} from "../../../../../../lib/queries/shifts";
import type { BranchRotaPolicyResponse } from "../../../../../../lib/types/rota";
import { RotaComplianceRulesPanel } from "./RotaComplianceRulesPanel";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface RotaPolicySettingsPanelProps {
  policyData: BranchRotaPolicyResponse;
  canManagePolicy: boolean;
}

export function RotaPolicySettingsPanel({
  policyData,
  canManagePolicy,
}: RotaPolicySettingsPanelProps): React.JSX.Element {
  const { toast } = useToast();
  const updateBranchSetting = useUpdateBranchCareSettingMutation();
  const updateWingSetting = useUpdateWingCareSettingMutation();

  const [careSetting, setCareSetting] = useState<CareSetting>(
    policyData.careSetting,
  );
  const [lat, setLat] = useState(
    policyData.geofence.latitude != null
      ? String(policyData.geofence.latitude)
      : "",
  );
  const [lng, setLng] = useState(
    policyData.geofence.longitude != null
      ? String(policyData.geofence.longitude)
      : "",
  );
  const [radius, setRadius] = useState(
    policyData.geofence.geofenceRadiusMeters != null
      ? String(policyData.geofence.geofenceRadiusMeters)
      : "150",
  );

  useEffect(() => {
    setCareSetting(policyData.careSetting);
    setLat(
      policyData.geofence.latitude != null
        ? String(policyData.geofence.latitude)
        : "",
    );
    setLng(
      policyData.geofence.longitude != null
        ? String(policyData.geofence.longitude)
        : "",
    );
    setRadius(
      policyData.geofence.geofenceRadiusMeters != null
        ? String(policyData.geofence.geofenceRadiusMeters)
        : "150",
    );
  }, [policyData]);

  const handleSaveBranchSetting = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateBranchSetting.mutateAsync({
        branchId: policyData.branchId,
        careSetting,
        latitude: lat.trim() ? Number(lat) : null,
        longitude: lng.trim() ? Number(lng) : null,
        geofenceRadiusMeters: radius.trim() ? Number(radius) : null,
      });
      toast({
        title: "Branch Setting Updated",
        description: `Care setting saved as ${careSetting}.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Update Failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  const handleWingOverrideChange = async (wingId: string, override: string) => {
    try {
      await updateWingSetting.mutateAsync({
        wingId,
        data: {
          careSettingOverride:
            override === "inherit" ? null : (override as WingCareSetting),
        },
      });
      toast({ title: "Wing setting override saved" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Wing update failed",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <div className="space-y-5 font-sans">
      <Card
        variant="white"
        className="p-5 rounded-2xl border-slate-200/80 shadow-xs gap-0"
      >
        <form onSubmit={handleSaveBranchSetting} className="space-y-4">
          <div className="flex items-center gap-2">
            <Building2 className="size-4 text-emerald-700" />
            <Text size="base" weight="bold" className="text-slate-900">
              Branch Care Setting &amp; Geofence ({policyData.branchName})
            </Text>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1">
            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Care Setting
              </Label>
              <Select
                disabled={!canManagePolicy}
                value={careSetting}
                onValueChange={(v) => setCareSetting(v as CareSetting)}
              >
                <SelectTrigger className="rounded-xl bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  {CARE_SETTINGS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Latitude
              </Label>
              <Input
                type="number"
                step="0.000001"
                disabled={!canManagePolicy}
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="53.959965"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Longitude
              </Label>
              <Input
                type="number"
                step="0.000001"
                disabled={!canManagePolicy}
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="-1.087298"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">
                Geofence Radius (m)
              </Label>
              <Input
                type="number"
                min={10}
                max={10000}
                disabled={!canManagePolicy}
                value={radius}
                onChange={(e) => setRadius(e.target.value)}
                placeholder="150"
              />
            </div>
          </div>

          {canManagePolicy && (
            <div className="flex justify-end">
              <Button
                type="submit"
                size="lg"
                variant="primary"
                disabled={updateBranchSetting.isPending}
              >
                {updateBranchSetting.isPending
                  ? "Saving..."
                  : "Save Branch Setting"}
              </Button>
            </div>
          )}
        </form>
      </Card>

      {policyData.wings.length > 0 && (
        <Card
          variant="white"
          className="p-5 rounded-2xl border-slate-200/80 shadow-xs space-y-3 gap-0"
        >
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-sky-700" />
            <Text size="base" weight="bold" className="text-slate-900">
              {policyData.terminology.locationSingular} Setting Overrides
            </Text>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {policyData.wings.map((wing) => (
              <div
                key={wing.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
              >
                <div className="min-w-0">
                  <Text
                    size="sm"
                    weight="semibold"
                    className="text-slate-900 truncate"
                  >
                    {wing.name}
                  </Text>
                  <Text size="xs" variant="muted">
                    Effective: {wing.effectiveCareSetting}
                  </Text>
                </div>
                <div className="w-44 shrink-0">
                  <Select
                    disabled={!canManagePolicy || updateWingSetting.isPending}
                    value={wing.careSettingOverride ?? "inherit"}
                    onValueChange={(v) => handleWingOverrideChange(wing.id, v)}
                  >
                    <SelectTrigger className="rounded-xl bg-white h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                      <SelectItem value="inherit">Inherit Branch</SelectItem>
                      {WING_CARE_SETTINGS.map((ws) => (
                        <SelectItem key={ws} value={ws}>
                          {ws}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <RotaComplianceRulesPanel
        policyData={policyData}
        canManagePolicy={canManagePolicy}
      />
    </div>
  );
}
