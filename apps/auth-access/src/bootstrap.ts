import { readFile } from "node:fs/promises";
import {
  accessPermissionsSchema,
  accessRoleCreateSchema,
  accessSlugSchema,
  z,
} from "@repo/schema";
import { createAccessDatabase, requireDatabaseUrl } from "./access-db";
import { enrollAccessTenant } from "./access-enrollment";

const enrollment = z
  .object({
    product: accessSlugSchema,
    issuer: z.string().url().max(300),
    tenantId: z.string().uuid(),
    permissions: accessPermissionsSchema,
    roles: z.array(accessRoleCreateSchema).min(1).max(50),
    users: z
      .array(
        z
          .object({
            subject: z.string().min(1).max(128),
            name: z.string().trim().min(1).max(150).optional(),
            roleKey: accessSlugSchema,
            canManage: z.boolean().default(false),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

async function main() {
  const path = process.argv[2];
  if (!path || process.argv[3])
    throw new Error("Supply an enrollment JSON file.");
  const input = enrollment.parse(JSON.parse(await readFile(path, "utf8")));
  const roles = new Set(input.roles.map((role) => role.key));
  if (
    !input.users.some((user) => user.canManage) ||
    roles.size !== input.roles.length ||
    new Set(input.users.map((user) => user.subject)).size !==
      input.users.length ||
    input.users.some((user) => !roles.has(user.roleKey)) ||
    input.roles.some((role) =>
      role.permissions.some((p) => !input.permissions.includes(p)),
    )
  ) {
    throw new Error(
      "Enrollment requires unique subjects, registered permissions, and an administrator.",
    );
  }
  const db = createAccessDatabase(requireDatabaseUrl(process.env));
  try {
    await db.$transaction(
      async (tx) => {
        const product = await tx.accessProduct.upsert({
          where: { key: input.product },
          update: {},
          create: {
            key: input.product,
            issuer: input.issuer,
            permissions: input.permissions,
          },
        });
        if (
          product.issuer !== input.issuer ||
          product.permissions.length !== input.permissions.length ||
          product.permissions.some((p) => !input.permissions.includes(p))
        ) {
          throw new Error("Enrollment differs from the registered product.");
        }
        // Creating the tenant is the enrollment boundary. A rerun aborts without
        // overwriting roles, membership status, or prior administrator decisions.
        await enrollAccessTenant(
          tx,
          input.product,
          {
            tenantId: input.tenantId,
            roles: input.roles,
            users: input.users,
          },
          "operator",
        );
      },
      { isolationLevel: "Serializable" },
    );
  } finally {
    await db.$disconnect();
  }
  console.log("Auth & Access tenant enrolled.");
}

void main().catch(() => {
  console.error(
    "Enrollment failed. Check the dedicated database, verified subjects, and prior enrollment.",
  );
  process.exitCode = 1;
});
