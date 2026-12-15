CREATE TABLE "AccessLoginAttempt" (
    "stateHash" TEXT NOT NULL,
    "productKey" TEXT NOT NULL,
    "appKey" TEXT NOT NULL,
    "bindingHash" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "sealedVerifier" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccessLoginAttempt_pkey" PRIMARY KEY ("stateHash")
);

CREATE INDEX "AccessLoginAttempt_expiresAt_idx" ON "AccessLoginAttempt"("expiresAt");
