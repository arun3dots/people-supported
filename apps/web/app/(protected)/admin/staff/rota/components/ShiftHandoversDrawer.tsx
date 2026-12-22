"use client";

import React, { useState } from "react";
import { FileText, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  Textarea,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import {
  useCreateShiftHandoverMutation,
  useGetShiftHandoversQuery,
} from "../../../../../../lib/queries/shifts";
import { extractRotaApiError } from "./rotaWorkspaceUtils";

interface ShiftHandoversDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shiftId?: string;
  shiftLabel: string;
  staffShiftLogId?: string | null;
  wingId?: string | null;
}

export function ShiftHandoversDrawer({
  open,
  onOpenChange,
  shiftId,
  shiftLabel,
  staffShiftLogId,
  wingId,
}: ShiftHandoversDrawerProps): React.JSX.Element {
  const { toast } = useToast();
  const { data: handovers = [], isLoading } = useGetShiftHandoversQuery(
    shiftId,
    { enabled: open && Boolean(shiftId) },
  );
  const createMutation = useCreateShiftHandoverMutation();

  const [handoverType, setHandoverType] = useState<
    "General" | "ClinicalRN" | "ShiftLeader" | "Property"
  >("General");
  const [comment, setComment] = useState("");
  const [missedTasks, setMissedTasks] = useState("0");
  const [incidentCount, setIncidentCount] = useState("0");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftId || !comment.trim()) return;
    try {
      await createMutation.mutateAsync({
        shiftId,
        data: {
          staffShiftLogId: staffShiftLogId ?? null,
          wingId: wingId ?? null,
          handoverType,
          comment: comment.trim(),
          missedTasks: Number(missedTasks) || 0,
          incidentCount: Number(incidentCount) || 0,
        },
      });
      setComment("");
      setMissedTasks("0");
      setIncidentCount("0");
      toast({
        title: "Handover Recorded",
        description: "Multi-record shift handover added without overwriting prior entries.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Failed to save handover",
        description: extractRotaApiError(err).message,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" className="font-sans max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <FileText className="size-5 text-emerald-700" />
            Shift Handovers — {shiftLabel}
          </DialogTitle>
          <DialogDescription>
            Each staff member and clinical lead entry is stored separately for
            CQC continuity of care.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {isLoading ? (
            <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
          ) : handovers.length === 0 ? (
            <EmptyState
              title="No handovers recorded yet"
              description="Add a clinical, shift-leader, or property handover below."
            />
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {handovers.map((h) => (
                <div
                  key={h.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Text size="sm" weight="bold" className="text-slate-900">
                        {h.authorName || "Staff"}
                      </Text>
                      <Badge variant="outline" className="text-xs shadow-none bg-white">
                        {h.handoverType}
                      </Badge>
                    </div>
                    <Text size="xs" variant="muted">
                      {new Date(h.createdAt).toLocaleString("en-GB", {
                        timeZone: "Europe/London",
                      })}
                    </Text>
                  </div>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap">
                    {h.comment}
                  </p>
                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <span>Missed tasks: {h.missedTasks}</span>
                    <span>Incidents: {h.incidentCount}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleAdd}
            className="space-y-3 border-t border-slate-200 pt-4"
          >
            <Text size="sm" weight="bold" className="text-slate-900">
              Add New Handover Entry
            </Text>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1">
              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">Type</Label>
                <Select
                  value={handoverType}
                  onValueChange={(v) =>
                    setHandoverType(
                      v as "General" | "ClinicalRN" | "ShiftLeader" | "Property",
                    )
                  }
                >
                  <SelectTrigger className="rounded-xl bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="General">General</SelectItem>
                    <SelectItem value="ClinicalRN">Clinical RN</SelectItem>
                    <SelectItem value="ShiftLeader">Shift Leader</SelectItem>
                    <SelectItem value="Property">Property</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Missed Tasks
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={missedTasks}
                  onChange={(e) => setMissedTasks(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">
                  Incidents
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={incidentCount}
                  onChange={(e) => setIncidentCount(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label required className="text-md font-bold text-slate-800">
                Handover Notes
              </Label>
              <Textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Clinical observations, medication updates, resident mood, follow-ups..."
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="lg"
                variant="primary"
                disabled={!comment.trim() || createMutation.isPending}
                className="gap-1.5"
              >
                <Plus className="size-4" />
                {createMutation.isPending ? "Saving..." : "Record Handover"}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
