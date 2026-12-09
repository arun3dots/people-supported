-- Add optional email lookup column to AccessUser
ALTER TABLE "AccessUser" ADD COLUMN "email" TEXT;

CREATE INDEX "AccessUser_issuer_email_idx" ON "AccessUser"("issuer", "email");

-- Add central cross-application / cross-organization invitation table
CREATE TABLE "AccessInvitation" (
    "id" UUID NOT NULL,
    "productKey" TEXT NOT NULL,
    "tenantId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "roleKey" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "existingIdentity" BOOLEAN NOT NULL DEFAULT false,
    "invitedByUserId" UUID,
    "acceptedBySub" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccessInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AccessInvitation_tokenHash_key" ON "AccessInvitation"("tokenHash");

CREATE INDEX "AccessInvitation_productKey_tenantId_status_idx" ON "AccessInvitation"("productKey", "tenantId", "status");

CREATE INDEX "AccessInvitation_productKey_tenantId_email_idx" ON "AccessInvitation"("productKey", "tenantId", "email");

ALTER TABLE "AccessInvitation" ADD CONSTRAINT "AccessInvitation_productKey_tenantId_fkey" FOREIGN KEY ("productKey", "tenantId") REFERENCES "AccessTenant"("productKey", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;
