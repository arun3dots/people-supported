import { initKmsKeyRing, rawPrisma as prisma } from "../src";
import { seedSystem } from "./seeds/system.seed";
import {
  seedTenant,
  seedTenantFinancials,
  DEMO_TENANT_ID,
  MAIN_BRANCH_ID,
} from "./seeds/tenant.seed";
import { seedAssessmentTemplates } from "./seeds/assessment-templates.seed";
import { seedUsers } from "./seeds/users.seed";
import { seedShifts } from "./seeds/shifts.seed";
import { seedResidents } from "./seeds/residents.seed";
import { seedClinical } from "./seeds/clinical.seed";

/**
 * The demo seed keeps the documented development credentials. The production
 * script (`db:seed:system`) does not call this, so no shared password ever
 * reaches a real database.
 */
const DEV_PLATFORM_ADMINS = ["admin@platform.com", "sobin@3dots.co"];
const DEV_PLATFORM_PASSWORD = "Password123!";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "FATAL [AUTH-01]: Demo seed script with default credentials cannot run when NODE_ENV=production. Use db:seed:system instead.",
    );
  }
  if (process.env.ALLOW_DEMO_SEED !== "true") {
    const realTenantCount = await prisma.tenant.count({
      where: {
        id: { not: DEMO_TENANT_ID },
        subdomain: { not: "demo" },
        deletedAt: null,
      },
    });
    if (realTenantCount > 0) {
      throw new Error(
        `FATAL [AUTH-01]: Refusing to run demo seed because ${realTenantCount} non-demo tenant(s) exist in this database. Set ALLOW_DEMO_SEED=true only on disposable dev databases.`,
      );
    }
  }
  await initKmsKeyRing(prisma, { bootstrapMissingKeys: false });
  // Only used by this demo seed; seedSystem refuses to invent credentials.
  process.env.PLATFORM_ADMIN_EMAILS ??= DEV_PLATFORM_ADMINS.join(",");
  process.env.PLATFORM_ADMIN_PASSWORD ??= DEV_PLATFORM_PASSWORD;

  console.log("=================================================");
  console.log("Starting Care Home Database Seeding (Modular)...");
  console.log("=================================================");

  // 1. System Foundation (roles, packages, risk templates, dev super admins)
  await seedSystem(prisma, { createPlatformAdmins: true });

  // 2. Tenant & Facility Infrastructure
  await seedTenant(prisma);

  // 2b. Assessment Templates (CQC Benchmark, Dementia, Nursing, Nutrition, Respite)
  await seedAssessmentTemplates(prisma);

  // 3. Staff Users & Compliance
  await seedUsers(prisma);

  // 4. Operational Shifts & Rotas
  await seedShifts(prisma);

  // 5. Residents, Profiles, and Bed Allocation
  await seedResidents(prisma);

  // 6. Clinical Care Plans, Escalations, MCA/DoLS & Risks
  await seedClinical(prisma);

  // 7. Tenant Financials (Invoices, Council PO, Payments)
  await seedTenantFinancials(prisma);

  console.log("=================================================");
  console.log("Seeding completed successfully!");
  console.log("Demo Users:");
  console.log("  - Super Admin: admin@platform.com / Password123!");
  console.log("  - Admin:       demo-admin@3dots.co / Password123!");
  console.log("  - Manager:     demo-manager@3dots.co / Password123!");
  console.log("  - Nurse:       demo-nurse@3dots.co / Password123!");
  console.log("  - Carer:       demo-carer@3dots.co / Password123!");
  console.log(`Primary Branch: ${MAIN_BRANCH_ID} (Main Branch)`);
  console.log("=================================================");
}

main()
  .catch((e) => {
    console.error("Seed Error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
