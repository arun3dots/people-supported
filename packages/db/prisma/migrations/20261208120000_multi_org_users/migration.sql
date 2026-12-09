-- Scope User email and cognitoSub uniqueness per tenantId so one Cognito identity can belong to multiple organizations
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_email_key";
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "User_cognitoSub_key";
ALTER TABLE "CognitoProvisioning" DROP CONSTRAINT IF EXISTS "CognitoProvisioning_email_key";

DROP INDEX IF EXISTS "User_email_key";
DROP INDEX IF EXISTS "User_cognitoSub_key";
DROP INDEX IF EXISTS "CognitoProvisioning_email_key";

CREATE UNIQUE INDEX "User_tenantId_email_key" ON "User"("tenantId", "email");
CREATE UNIQUE INDEX "User_tenantId_cognitoSub_key" ON "User"("tenantId", "cognitoSub");
CREATE UNIQUE INDEX "User_platform_email_key" ON "User"("email") WHERE "tenantId" IS NULL;
CREATE UNIQUE INDEX "User_platform_cognitoSub_key" ON "User"("cognitoSub") WHERE "tenantId" IS NULL;

CREATE INDEX "User_email_idx" ON "User"("email");
CREATE INDEX "User_cognitoSub_idx" ON "User"("cognitoSub");
CREATE INDEX "CognitoProvisioning_email_idx" ON "CognitoProvisioning"("email");
