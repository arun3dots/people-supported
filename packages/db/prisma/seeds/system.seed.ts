import { PrismaClient } from "../../src/generated/client";
import * as bcrypt from "bcrypt";
import { SYSTEM_RISK_TEMPLATES } from "./risk-templates.data";

// Canonical permission object — matches @repo/schema rolePermissionsSchema.
function perms(opts: {
  dashboard?: Partial<{ read: boolean; write: boolean; delete: boolean }>;
  residents?: Partial<{ read: boolean; write: boolean; delete: boolean }>;
  staff?: Partial<{ read: boolean; write: boolean; delete: boolean }>;
  facilities?: Partial<{ read: boolean; write: boolean; delete: boolean }>;
  payments?: Partial<{ read: boolean; write: boolean; delete: boolean }>;
  settings?: Partial<{ read: boolean; write: boolean; delete: boolean }>;
  riskAssessments?: Partial<{
    read: boolean;
    write: boolean;
    delete: boolean;
    approve: boolean;
    manageTemplates: boolean;
  }>;
  rota?: Partial<{
    read: boolean;
    write: boolean;
    publish: boolean;
    delete: boolean;
    overrideCompliance: boolean;
    manageRequests: boolean;
    manageAgency: boolean;
    managePolicy: boolean;
  }>;
}) {
  const m = (p?: { read?: boolean; write?: boolean; delete?: boolean }) => ({
    read: !!p?.read,
    write: !!p?.write,
    delete: !!p?.delete,
  });
  return {
    dashboard: m(opts.dashboard),
    residents: m(opts.residents),
    staff: m(opts.staff),
    facilities: m(opts.facilities),
    payments: m(opts.payments),
    settings: m(opts.settings),
    riskAssessments: {
      read: !!opts.riskAssessments?.read,
      write: !!opts.riskAssessments?.write,
      delete: !!opts.riskAssessments?.delete,
      approve: !!opts.riskAssessments?.approve,
      manageTemplates: !!opts.riskAssessments?.manageTemplates,
    },
    rota: {
      read: !!opts.rota?.read,
      write: !!opts.rota?.write,
      publish: !!opts.rota?.publish,
      delete: !!opts.rota?.delete,
      overrideCompliance: !!opts.rota?.overrideCompliance,
      manageRequests: !!opts.rota?.manageRequests,
      manageAgency: !!opts.rota?.manageAgency,
      managePolicy: !!opts.rota?.managePolicy,
    },
  };
}

const ALL = { read: true, write: true, delete: true };
const READ = { read: true, write: false, delete: false };
const READ_WRITE = { read: true, write: true, delete: false };
const ROTA_ALL = {
  read: true,
  write: true,
  publish: true,
  delete: true,
  overrideCompliance: true,
  manageRequests: true,
  manageAgency: true,
  managePolicy: true,
};
const ROTA_MANAGER = {
  read: true,
  write: true,
  publish: true,
  delete: true,
  overrideCompliance: true,
  manageRequests: true,
  manageAgency: true,
  managePolicy: false,
};
const ROTA_READ = { read: true };

export interface SeedSystemOptions {
  /**
   * Create the platform super admin accounts. Off by default so a production
   * database is never given a shared, known password. Enable it deliberately
   * with explicit credentials from the environment.
   */
  createPlatformAdmins?: boolean;
}

export async function seedSystem(
  prisma: PrismaClient,
  options: SeedSystemOptions = {},
): Promise<void> {
  console.log("Seeding system roles, super admins, packages, and risk templates...");

  // 1. System Roles
  const systemRoles = [
    {
      id: "sys-role-superadmin",
      name: "SuperAdmin",
      isSystem: true,
      permissions: perms({
        dashboard: ALL,
        residents: ALL,
        staff: ALL,
        facilities: ALL,
        payments: ALL,
        settings: ALL,
        riskAssessments: { read: true, write: true, delete: true, approve: true, manageTemplates: true },
        rota: ROTA_ALL,
      }),
      tenantId: null,
    },
    {
      id: "sys-role-admin",
      name: "Admin",
      isSystem: true,
      permissions: perms({
        dashboard: ALL,
        residents: ALL,
        staff: ALL,
        facilities: ALL,
        payments: ALL,
        settings: ALL,
        riskAssessments: { read: true, write: true, delete: true, approve: true, manageTemplates: true },
        rota: ROTA_ALL,
      }),
      tenantId: null,
    },
    {
      id: "sys-role-manager",
      name: "Manager",
      isSystem: true,
      permissions: perms({
        dashboard: READ,
        residents: READ_WRITE,
        staff: READ,
        facilities: READ,
        payments: READ,
        settings: READ,
        riskAssessments: { read: true, write: true, delete: false, approve: true, manageTemplates: false },
        rota: ROTA_MANAGER,
      }),
      tenantId: null,
    },
    {
      id: "sys-role-nurse",
      name: "Nurse",
      isSystem: true,
      permissions: perms({
        dashboard: READ,
        residents: READ_WRITE,
        staff: {},
        facilities: READ,
        payments: {},
        settings: {},
        riskAssessments: { read: true, write: true, delete: false, approve: false, manageTemplates: false },
        rota: ROTA_READ,
      }),
      tenantId: null,
    },
    {
      id: "sys-role-carer",
      name: "Carer",
      isSystem: true,
      permissions: perms({
        dashboard: READ,
        residents: READ,
        staff: {},
        facilities: READ,
        payments: {},
        settings: {},
        riskAssessments: { read: true, write: true, delete: true, approve: false, manageTemplates: false },
        rota: ROTA_READ,
      }),
      tenantId: null,
    },
    {
      id: "sys-role-resident",
      name: "Resident",
      isSystem: true,
      permissions: perms({
        dashboard: READ,
        residents: READ,
        staff: {},
        facilities: {},
        payments: {},
        settings: {},
        riskAssessments: { read: true, write: true, delete: true, approve: false, manageTemplates: false },
        rota: {},
      }),
      tenantId: null,
    },
  ];

  for (const roleData of systemRoles) {
    await prisma.role.upsert({
      where: { id: roleData.id },
      update: {
        name: roleData.name,
        permissions: roleData.permissions,
      },
      create: roleData,
    });
  }
  console.log(`- Seeded ${systemRoles.length} system roles`);

  // 2. Super Admin Users (opt-in only)
  if (options.createPlatformAdmins) {
    const adminEmails = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
    const plainPassword = process.env.PLATFORM_ADMIN_PASSWORD ?? "";

    if (adminEmails.length === 0 || plainPassword.length < 12) {
      throw new Error(
        "seedSystem({ createPlatformAdmins: true }) requires PLATFORM_ADMIN_EMAILS " +
          "(comma separated) and PLATFORM_ADMIN_PASSWORD (at least 12 characters). " +
          "The seed will not invent credentials for a real database.",
      );
    }

    const passwordHash = await bcrypt.hash(plainPassword, 10);

    for (const email of adminEmails) {
      const existing = await prisma.user.findFirst({
        where: { email, tenantId: null },
        select: { id: true },
      });
      if (existing) {
        await prisma.user.update({
          where: { id: existing.id },
          data: {
            passwordHash,
            roleId: "sys-role-superadmin",
            tenantId: null,
          },
        });
      } else {
        await prisma.user.create({
          data: {
            email,
            passwordHash,
            fullName: "System Administrator",
            roleId: "sys-role-superadmin",
            tenantId: null,
            isActive: true,
            emailVerified: true,
          },
        });
      }
    }
    console.log(`- Seeded platform super admins: ${adminEmails.join(", ")}`);
  } else {
    console.log("- Skipped platform super admins (opt-in; no shared password)");
  }

  // 3. Subscription Packages
  const packages = [
    {
      id: "starter",
      name: "Starter",
      priceMonthly: 99.0,
      residentLimit: 20,
      staffLimit: 10,
      featureFlags: {
        mfa_required: false,
        advanced_reporting: false,
        audit_logs: true,
      },
    },
    {
      id: "premium",
      name: "Premium",
      priceMonthly: 249.0,
      residentLimit: 9999,
      staffLimit: 9999,
      featureFlags: {
        all: true,
        mfa_required: true,
        advanced_reporting: true,
        audit_logs: true,
      },
    },
  ];

  for (const pkg of packages) {
    await prisma.subscriptionPackage.upsert({
      where: { id: pkg.id },
      update: pkg,
      create: pkg,
    });
  }
  console.log(`- Seeded subscription packages`);

  // 4. System Risk Assessment Templates
  for (const t of SYSTEM_RISK_TEMPLATES) {
    await prisma.riskTemplate.upsert({
      where: { id: t.id },
      update: t,
      create: t,
    });
  }
  console.log(`- Seeded ${SYSTEM_RISK_TEMPLATES.length} system risk templates`);
}
