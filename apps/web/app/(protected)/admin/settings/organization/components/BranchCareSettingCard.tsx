"use client";

import React, { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { CARE_SETTINGS, type CareSetting } from "@repo/rota-engine";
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
  useBranchesQuery,
  useUpdateBranchMutation,
} from "../../../../../../lib/queries/branches";
import { useAuth } from "../../../../../../lib/context/AuthContext";

export function BranchCareSettingCard(): React.JSX.Element | null {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data: branches = [] } = useBranchesQuery({
    enabled: Boolean(user?.tenantId),
  });
  const updateBranch = useUpdateBranchMutation();

  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [careSetting, setCareSetting] = useState<CareSetting>("SupportedLiving");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [geofenceRadius, setGeofenceRadius] = useState("");

  useEffect(() => {
    if (branches.length === 0) return;
    const target =
      branches.find((b) => b.id === (selectedBranchId || user?.activeBranchId)) ??
      branches[0];
    if (!target) return;
    setSelectedBranchId(target.id);
    setCareSetting(target.careSetting ?? "SupportedLiving");
    setLatitude(target.latitude != null ? String(target.latitude) : "");
    setLongitude(target.longitude != null ? String(target.longitude) : "");
    setGeofenceRadius(
      target.geofenceRadiusMeters != null
        ? String(target.geofenceRadiusMeters)
        : "",
    );
  }, [branches, selectedBranchId, user?.activeBranchId]);

  if (branches.length === 0) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId) return;
    try {
      await updateBranch.mutateAsync({
        id: selectedBranchId,
        data: {
          careSetting,
          latitude: latitude.trim() ? Number(latitude) : null,
          longitude: longitude.trim() ? Number(longitude) : null,
          geofenceRadiusMeters: geofenceRadius.trim()
            ? Number(geofenceRadius)
            : null,
        },
      });
      toast({
        title: "Branch Care Setting Saved",
        description: `Updated care setting and clock-in geofence.`,
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Save Failed",
        description:
          err instanceof Error ? err.message : "Could not update branch",
      });
    }
  };

  return (
    <Card
      variant="white"
      className="rounded-2xl border-slate-200/80 p-5 shadow-xs gap-0"
    >
      <form onSubmit={handleSave} className="space-y-3">
        <div className="flex items-center gap-2">
          <Building2 className="size-4 text-emerald-700" />
          <Text size="base" weight="bold" className="text-slate-900">
            Branch Care Setting &amp; Clock-In Geofence
          </Text>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">Branch</Label>
            <Select
              value={selectedBranchId}
              onValueChange={setSelectedBranchId}
            >
              <SelectTrigger className="rounded-xl bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-white">
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">
              Care Setting
            </Label>
            <Select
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
            <Label className="text-md font-bold text-slate-800">Latitude</Label>
            <Input
              type="number"
              step="0.000001"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="53.959965"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-md font-bold text-slate-800">Longitude</Label>
            <Input
              type="number"
              step="0.000001"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="-1.087298"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <Label className="text-md font-bold text-slate-800">
              Geofence Radius (meters)
            </Label>
            <Input
              type="number"
              min={10}
              max={10000}
              value={geofenceRadius}
              onChange={(e) => setGeofenceRadius(e.target.value)}
              placeholder="150"
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <Button
            type="submit"
            size="lg"
            variant="primary"
            disabled={updateBranch.isPending}
          >
            {updateBranch.isPending ? "Saving..." : "Save Branch Setting"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
