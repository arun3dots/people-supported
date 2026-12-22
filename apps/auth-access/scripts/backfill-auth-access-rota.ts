import { parseArgs } from "node:util";
import { supportedLivingAccessCatalog } from "@repo/schema";
import { createAccessDatabase, requireDatabaseUrl } from "../src/access-db";

const PRODUCT_KEY = "supported-living";

const ROLE_ROTA_DEFAULTS: Record<string, readonly string[]> = {
  admin: [
    "rota.read",
    "rota.write",
    "rota.publish",
    "rota.delete",
    "rota.overrideCompliance",
    "rota.manageRequests",
    "rota.manageAgency",
    "rota.managePolicy",
  ],
  manager: [
    "rota.read",
    "rota.write",
    "rota.publish",
    "rota.delete",
    "rota.overrideCompliance",
    "rota.manageRequests",
    "rota.manageAgency",
  ],
  nurse: ["rota.read"],
  carer: ["rota.read"],
};

function mergeUniquePermissions(
  current: readonly string[],
  additions: readonly string[],
): { merged: string[]; added: string[] } {
  const existing = new Set(current);
  const added: string[] = [];
  for (const perm of additions) {
    if (!existing.has(perm)) {
      existing.add(perm);
      added.push(perm);
    }
  }
  return { merged: Array.from(existing), added };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log(
      "Idempotent Auth & Access DB Rota Permissions Backfill.\n" +
        "Usage: pnpm --filter auth-access exec tsx scripts/backfill-auth-access-rota.ts [--dry-run]\n" +
        "Requires AUTH_ACCESS_DATABASE_URL. Updates AccessProduct.permissions for 'supported-living',\n" +
        "merges default rota.* grants into enrolled tenant AccessRole rows (admin/manager/nurse/carer),\n" +
        "and records AccessAudit entries only when mutations occur.",
    );
    return;
  }

  const dryRun = Boolean(values["dry-run"]);
  const dbUrl = requireDatabaseUrl(process.env);
  const db = createAccessDatabase(dbUrl);

  const summary = {
    dryRun,
    productKey: PRODUCT_KEY,
    productFound: false,
    productPermissionsAdded: [] as string[],
    tenantsScanned: 0,
    rolesUpdated: 0,
    rolesAlreadyUpToDate: 0,
    auditRowsWritten: 0,
  };

  try {
    await db.$transaction(async (tx) => {
      const product = await tx.accessProduct.findUnique({
        where: { key: PRODUCT_KEY },
      });
      if (!product) {
        return;
      }
      summary.productFound = true;

      const productMerge = mergeUniquePermissions(
        product.permissions,
        supportedLivingAccessCatalog,
      );
      if (productMerge.added.length > 0) {
        summary.productPermissionsAdded = productMerge.added;
        if (!dryRun) {
          await tx.accessProduct.update({
            where: { key: PRODUCT_KEY },
            data: { permissions: productMerge.merged },
          });
        }
      }

      const tenants = await tx.accessTenant.findMany({
        where: { productKey: PRODUCT_KEY },
        select: { tenantId: true },
        orderBy: { tenantId: "asc" },
      });
      summary.tenantsScanned = tenants.length;

      for (const tenant of tenants) {
        const roles = await tx.accessRole.findMany({
          where: { productKey: PRODUCT_KEY, tenantId: tenant.tenantId },
          orderBy: { key: "asc" },
        });

        for (const role of roles) {
          const defaults = ROLE_ROTA_DEFAULTS[role.key.toLowerCase()];
          if (!defaults) continue;

          const roleMerge = mergeUniquePermissions(role.permissions, defaults);
          if (roleMerge.added.length === 0) {
            summary.rolesAlreadyUpToDate++;
            continue;
          }

          summary.rolesUpdated++;
          summary.auditRowsWritten++;
          if (!dryRun) {
            await tx.accessRole.update({
              where: {
                productKey_tenantId_key: {
                  productKey: PRODUCT_KEY,
                  tenantId: tenant.tenantId,
                  key: role.key,
                },
              },
              data: {
                permissions: roleMerge.merged,
                version: { increment: 1 },
              },
            });
            await tx.accessAudit.create({
              data: {
                productKey: PRODUCT_KEY,
                tenantId: tenant.tenantId,
                action: "role.backfill.rota",
                target: role.key,
                changes: {
                  addedPermissions: roleMerge.added,
                  previousVersion: role.version,
                  nextVersion: role.version + 1,
                },
              },
            });
          }
        }
      }
    });

    console.log("=== Auth & Access Rota Backfill Summary ===");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Auth-access rota backfill failed.",
  );
  process.exitCode = 1;
});
