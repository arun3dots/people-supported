"use client";

import React from "react";
import { Info } from "lucide-react";
import { useGetRolesListQuery } from "../../../../../../lib/queries/role/useGetRolesListQuery";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Badge,
  Card,
  Skeleton,
  Text,
} from "@repo/ui/components/ui";

const MODULE_LIST = [
  { id: "dashboard", label: "Dashboard", desc: "Main metrics & summary widgets", expectedScopes: 3 },
  { id: "residents", label: "Residents Directory", desc: "Resident care records, profiles & care plans", expectedScopes: 3 },
  { id: "staff", label: "Staff Management", desc: "Staff directory, compliance profiles & assignments", expectedScopes: 3 },
  { id: "rota", label: "Rota & Staffing", desc: "Multi-setting rotas, safe staffing, open shifts, agency, leave & swaps", expectedScopes: 8 },
  { id: "facilities", label: "Facility Setup", desc: "Unit, wing, room & bed configurations", expectedScopes: 3 },
  { id: "payments", label: "Payments & Billing", desc: "Invoices, funding details & expense claims", expectedScopes: 3 },
  { id: "settings", label: "System Settings", desc: "Organisation settings, security & user access", expectedScopes: 3 },
  { id: "riskAssessments", label: "Risk Assessments", desc: "Resident risk evaluations, approvals & templates", expectedScopes: 5 },
];

export function PermissionsTab() {
  const { data: roles, isLoading, isError } = useGetRolesListQuery();

  if (isLoading) {
    return (
      <div className="space-y-4 font-sans">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-8 text-center text-red-500 font-medium font-sans">
        Error loading permissions matrix. Please try again.
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Intro Header Card */}
      <Card
        variant="surface"
        className="p-5 flex items-start gap-4 shadow-none bg-surface-card-grey border-none rounded-2xl"
      >
        <div className="size-10 rounded-full bg-surface-primary-light text-icon-primary flex items-center justify-center shrink-0">
          <Info className="size-5 text-icon-primary" />
        </div>
        <div>
          <Text as="h4" size="md" weight="semibold" className="text-slate-900">
            Permissions Audit Matrix
          </Text>
          <Text size="md" weight="regular" className="text-slate-500 mt-0.5 leading-relaxed">
            This matrix summarises active read (R), write (W), and delete (D) access rights granted to each role across system modules. Click on any role in the Roles tab to modify permissions.
          </Text>
        </div>
      </Card>

      {/* Permission Matrix Table */}
      <div className="bg-surface-card-grey rounded-2xl p-5 lg:p-6 flex flex-col justify-between overflow-x-auto shadow-none border-none">
        <Table className="w-full border-collapse">
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap min-w-52">Module Name</TableHead>
              {roles?.map((r) => (
                <TableHead key={r.id} className="whitespace-nowrap text-center">
                  <Text size="md" weight="medium" className="text-slate-900">
                    {r.name}
                  </Text>
                  <Text size="md" weight="regular" className="text-slate-400 mt-0.5">
                    {r.isSystem ? "System Role" : "Custom Role"}
                  </Text>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>

          <TableBody>
            {MODULE_LIST.map((mod) => (
              <TableRow key={mod.id} className="hover:bg-slate-50/70 transition-colors">
                <TableCell className="py-4">
                  <Text size="md" weight="medium" className="text-slate-900">
                    {mod.label}
                  </Text>
                  <Text size="md" weight="regular" className="text-slate-500">
                    {mod.desc}
                  </Text>
                </TableCell>

                {roles?.map((role) => {
                  const rolePerms = role.permissions as Record<string, Record<string, boolean>> | undefined;
                  const p = rolePerms?.[mod.id] || {
                    read: false,
                    write: false,
                    delete: false,
                  };
                  const flags = Object.values(p).filter((v): v is boolean => typeof v === "boolean");
                  const totalScopes = Math.max(flags.length, mod.expectedScopes);
                  const grantedCount = flags.filter(Boolean).length;
                  const hasFullAccess = grantedCount >= totalScopes && totalScopes > 0;
                  const hasAny = grantedCount > 0;

                  return (
                    <TableCell key={role.id} className="text-center">
                      {hasFullAccess ? (
                        <Badge variant="secondary" state="success" className="px-2 py-0.5 shadow-none">
                          Full Access
                        </Badge>
                      ) : hasAny && totalScopes > 3 ? (
                        <Badge variant="secondary" state="info" className="px-2 py-0.5 shadow-none">
                          {grantedCount}/{totalScopes} Scopes
                        </Badge>
                      ) : hasAny ? (
                        <div className="inline-flex items-center gap-1 font-mono text-md font-bold bg-white border border-slate-200/80 px-2 py-0.5 rounded text-slate-700">
                          <span className={p.read ? "text-emerald-700" : "text-slate-300"}>R</span>
                          <span className="text-slate-300">|</span>
                          <span className={p.write ? "text-blue-700" : "text-slate-300"}>W</span>
                          <span className="text-slate-300">|</span>
                          <span className={p.delete ? "text-red-600" : "text-slate-300"}>D</span>
                        </div>
                      ) : (
                        <span className="text-slate-300 text-md font-semibold">— No Access —</span>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
