import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { prisma, Tenant, PrismaTransactionClient } from '@repo/db';
import type {
  CreateTenantDTO,
  UpdateTenantDTO,
  SuperAdminCreateTenantDTO,
  PublicOnboardingDTO,
  CustomPackageDTO,
  TenantStatus,
} from '@repo/schema';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { MailService } from '../common/mail/mail.service';
import { toJsonValue } from '../common/utils/json.util';
import { AuditService } from '../audit/audit.service';
import { PaymentService } from '../payments/payment.service';
import { AccessClient } from '../auth-access/integration/access-client';
import { CognitoConfig } from '../auth/cognito/cognito-config';
import { syncTenantStatusToAuthAccess } from './tenant-access-sync.util';
import {
  createTenantAdminProvisioningRecord,
  provisionTenantCognitoAdmin,
  provisionTenantCognitoByTenantId,
  shouldUseCognitoTenantOnboarding,
} from './tenant-cognito-onboarding.util';

/** Tenant augmented with the subscription payment link (when one was created). */
type TenantWithPayment = Tenant & { paymentUrl?: string };

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(
    private mailService: MailService,
    private auditService: AuditService,
    private paymentService: PaymentService,
    @Optional() private readonly access?: AccessClient,
    @Optional() private readonly cognito?: CognitoConfig,
  ) {}

  /**
   * SuperAdmin tenant creation. Optionally accepts a one-off `customPackage`
   * (becomes a hidden, tenant-specific SubscriptionPackage). After provisioning,
   * a payment link is generated for the chosen package and emailed.
   */
  async create(
    dto: SuperAdminCreateTenantDTO,
    adminId: string,
  ): Promise<TenantWithPayment> {
    let packageId = dto.packageId ?? undefined;

    if (dto.customPackage) {
      const custom = await this.createCustomPackage(dto.customPackage, adminId);
      packageId = custom.id;
    }

    const tenant = await this.provisionTenant(dto, packageId, adminId);
    const { paymentUrl } = await this.startSubscriptionPayment(
      tenant,
      packageId,
    );
    return { ...tenant, paymentUrl };
  }

  /**
   * Public, self-serve onboarding. A valid public package must be chosen. Creates
   * the tenant + Admin user, then emails a payment link.
   */
  async publicOnboard(dto: PublicOnboardingDTO): Promise<{
    tenantId: string;
    subdomain: string;
    paymentUrl?: string;
    paymentToken?: string;
  }> {
    const pkg = await prisma.subscriptionPackage.findFirst({
      where: {
        id: dto.packageId,
        isActive: true,
        isPublic: true,
        isCustom: false,
        deletedAt: null,
      },
    });
    if (!pkg) {
      throw new BadRequestException('Selected package is not available');
    }

    const tenant = await this.provisionTenant(dto, pkg.id);
    const { paymentUrl, paymentToken } = await this.startSubscriptionPayment(
      tenant,
      pkg.id,
    );
    return {
      tenantId: tenant.id,
      subdomain: tenant.subdomain,
      paymentUrl,
      paymentToken,
    };
  }

  /** Creates a hidden, tenant-specific custom package. */
  private async createCustomPackage(custom: CustomPackageDTO, adminId: string) {
    return prisma.subscriptionPackage.create({
      data: {
        name: custom.name,
        priceMonthly: custom.priceMonthly,
        residentLimit: custom.residentLimit,
        staffLimit: custom.staffLimit,
        featureFlags: toJsonValue(custom.featureFlags),
        currency: custom.currency,
        isCustom: true,
        isPublic: false,
        createdById: adminId,
      },
    });
  }

  /**
   * Generates + emails a subscription payment link for a tenant's package.
   * Best-effort: never fails tenant creation (a link can be regenerated later
   * via /billing/payment-link). Returns the link URL and token when available.
   */
  private async startSubscriptionPayment(
    tenant: Tenant,
    packageId?: string,
  ): Promise<{ paymentUrl?: string; paymentToken?: string }> {
    if (!packageId) return {};
    try {
      const pkg = await prisma.subscriptionPackage.findUnique({
        where: { id: packageId },
      });
      if (!pkg) return {};
      const payment = await this.paymentService.createPaymentForTenant(
        tenant.id,
        pkg,
        {
          name: tenant.primaryContactName ?? tenant.name,
          email: tenant.primaryContactEmail ?? '',
          phone: tenant.primaryContactPhone ?? undefined,
        },
      );
      if (payment.shortUrl && tenant.primaryContactEmail) {
        await this.paymentService.emailPaymentLink(
          tenant.primaryContactEmail,
          tenant.name,
          payment.shortUrl,
        );
      }
      return {
        paymentUrl: payment.shortUrl ?? undefined,
        paymentToken: payment.token,
      };
    } catch (error) {
      this.logger.error(
        'Tenant created but payment link generation failed:',
        error,
      );
      return {};
    }
  }

  /**
   * Core provisioning: uniqueness checks + Tenant + default Admin Role + Admin
   * User + verification email, in one transaction. Shared by SuperAdmin create
   * and public onboarding. Tenant starts `status:'Pending'`,
   * `subscriptionStatus:'unpaid'`.
   */
  private async provisionTenant(
    dto: Omit<CreateTenantDTO, 'password'> & { password?: string },
    packageId: string | undefined,
    adminId?: string,
  ): Promise<Tenant> {
    try {
      // Normalise optional fields: a blank string would otherwise be stored as
      // "" and collide on the unique cqcNumber index (Postgres allows many
      // NULLs but only one ""). Treat blank as "not provided".
      const cqcNumber = dto.cqcNumber?.trim() ? dto.cqcNumber.trim() : null;
      const cqcProviderId = dto.cqcProviderId?.trim()
        ? dto.cqcProviderId.trim()
        : null;
      const cqcLocationId = dto.cqcLocationId?.trim()
        ? dto.cqcLocationId.trim()
        : null;
      const addressLine2 = dto.addressLine2?.trim()
        ? dto.addressLine2.trim()
        : null;

      const existingTenant = await prisma.tenant.findUnique({
        where: { subdomain: dto.subdomain },
      });
      if (existingTenant) {
        throw new ConflictException('Subdomain already exists');
      }

      if (cqcNumber) {
        const existingCqc = await prisma.tenant.findUnique({
          where: { cqcNumber },
        });
        if (existingCqc) {
          throw new ConflictException('CQC number already registered');
        }
      }

      const cognitoTarget = shouldUseCognitoTenantOnboarding(
        this.access,
        this.cognito,
      );
      const deferOnboardingUntilPayment = Boolean(cognitoTarget && packageId);
      const email = dto.primaryContactEmail.trim().toLowerCase();

      // Check email conflicts: Legacy requires global uniqueness; Cognito allows an
      // existing tenant user to administer a new organization (excluding platform SuperAdmin).
      const existingUser = await prisma.user.findFirst({
        where: cognitoTarget
          ? {
              tenantId: null,
              email: { equals: email, mode: 'insensitive' },
              deletedAt: null,
            }
          : { email: { equals: email, mode: 'insensitive' }, deletedAt: null },
      });
      if (existingUser) {
        throw new ConflictException(
          'Primary contact email is already registered to another account',
        );
      }
      if (!cognitoTarget && (!dto.password || dto.password.length < 8)) {
        throw new BadRequestException('Password must be at least 8 characters');
      }

      // Hash password only for Legacy accounts (Cognito accounts enforce passwordHash = null)
      const passwordHash = cognitoTarget
        ? null
        : await bcrypt.hash(dto.password!, 10);
      const verificationToken = crypto.randomBytes(32).toString('hex');

      return await prisma.$transaction(async (tx: PrismaTransactionClient) => {
        // 1. Create Tenant
        const tenant = await tx.tenant.create({
          data: {
            name: dto.name,
            subdomain: dto.subdomain,
            cqcNumber,
            cqcProviderId,
            cqcLocationId,
            addressLine1: dto.addressLine1,
            addressLine2,
            city: dto.city,
            postcode: dto.postcode,
            primaryContactName: dto.primaryContactName,
            primaryContactEmail: dto.primaryContactEmail,
            primaryContactPhone: dto.primaryContactPhone,
            status: 'Pending',
            subscriptionStatus: 'unpaid',
            ...(dto.agreeTerms && {
              dpaVersion: dto.dpaVersion || 'v1.0-2026-10',
              dpaAcceptedAt: new Date(),
              dpaAcceptedByEmail: dto.primaryContactEmail,
              privacyNoticeVersion: dto.privacyNoticeVersion || 'v1.0-2026-10',
              termsAcceptedAt: new Date(),
            }),
            ...(dto.enforceMfaForAllStaff !== undefined && {
              enforceMfaForAllStaff: dto.enforceMfaForAllStaff,
            }),
            ...(dto.enablePageViewGeolocation !== undefined && {
              enablePageViewGeolocation: dto.enablePageViewGeolocation,
            }),
            packageId,
            ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
          },
        });

        // 2. Create default Branch for the tenant
        const defaultBranch = await tx.branch.create({
          data: {
            tenantId: tenant.id,
            name: 'Main Branch',
            code: 'MAIN',
            addressLine1: dto.addressLine1,
            addressLine2,
            city: dto.city,
            postcode: dto.postcode,
            status: 'Active',
          },
        });

        // 3. Resolve Admin Role for the tenant (reuse System Admin role if available)
        const systemAdminRole = await tx.role.findFirst({
          where: { name: 'Admin', isSystem: true, tenantId: null },
        });

        const adminRoleId = systemAdminRole
          ? systemAdminRole.id
          : (
              await tx.role.create({
                data: {
                  name: 'Admin',
                  tenantId: tenant.id,
                  permissions: ['*'],
                  isSystem: false,
                },
              })
            ).id;

        // 4. Create default Admin user
        const adminUser = await tx.user.create({
          data: {
            email,
            passwordHash,
            fullName: dto.primaryContactName,
            tenantId: tenant.id,
            roleId: adminRoleId,
            authMode: cognitoTarget ? 'Cognito' : 'Legacy',
            isActive: !cognitoTarget,
            emailVerified: false,
            verificationToken,
          },
        });

        if (cognitoTarget) {
          await createTenantAdminProvisioningRecord(tx, {
            userId: adminUser.id,
            email,
            poolId: cognitoTarget.poolId,
            verificationDelivery: deferOnboardingUntilPayment
              ? 'NotSent'
              : 'Sent',
          });
        }

        // 5. Create initial UserProfile for the registered Admin user
        await tx.userProfile.create({
          data: {
            userId: adminUser.id,
            phoneNumber: dto.primaryContactPhone || null,
            addressLine1: dto.addressLine1 || null,
            addressLine2,
            city: dto.city || null,
            postcode: dto.postcode || null,
            startDate: new Date(),
          },
        });

        // 6. Assign default Admin user to the default branch
        await tx.userBranch.create({
          data: {
            userId: adminUser.id,
            branchId: defaultBranch.id,
            isPrimary: true,
          },
        });

        // 7. Log to CQC Audit DB (fire-and-forget, won't block transaction)
        void this.auditService.emit({
          categoryType: 'SYSTEM',
          actionType: 'TENANT_CREATED',
          entityType: 'Tenant',
          entityId: tenant.id,
          tenantId: tenant.id,
          userId: adminId ?? adminUser.id,
          newValue: toJsonValue(tenant) as Record<string, unknown>,
        });

        // 5. Send verification email unless Cognito onboarding waits for payment completion
        if (!deferOnboardingUntilPayment) {
          try {
            await this.mailService.sendVerificationEmail(
              dto.primaryContactEmail,
              verificationToken,
              dto.name,
              dto.subdomain,
            );
          } catch (error) {
            this.logger.error(
              'Failed to send verification email, but tenant was created:',
              error,
            );
          }
        }

        return tenant;
      });
    } catch (error) {
      this.logger.error('CRITICAL: Tenant creation failed:', error);
      throw error;
    }
  }

  async verifyTenant(token: string) {
    const user = await prisma.user.findUnique({
      where: { verificationToken: token },
      include: { tenant: true },
    });

    if (!user) {
      throw new NotFoundException('Invalid or expired verification token');
    }

    await prisma.$transaction(async (tx: PrismaTransactionClient) => {
      // 1. Verify user email
      await tx.user.update({
        where: { id: user.id },
        data: {
          emailVerified: true,
          verificationToken: null,
        },
      });

      // 2. Update tenant status to Active if it was Pending
      if (user.tenant && user.tenant.status === 'Pending') {
        await tx.tenant.update({
          where: { id: user.tenant.id },
          data: { status: 'Active' },
        });
      }

      if (user.authMode === 'Cognito') {
        await tx.cognitoProvisioning.updateMany({
          where: { userId: user.id, verifiedAt: null },
          data: { verifiedAt: new Date(), phase: 'ProvisionIdentity' },
        });
      }
    });

    let cognitoProvisioned: boolean | undefined;
    const cognitoTarget =
      user.authMode === 'Cognito' && user.tenantId
        ? shouldUseCognitoTenantOnboarding(this.access, this.cognito)
        : null;
    if (cognitoTarget && this.access && user.tenantId) {
      const result = await provisionTenantCognitoAdmin(
        this.access,
        cognitoTarget.poolId,
        { tenantId: user.tenantId, userId: user.id },
      );
      cognitoProvisioned = result.provisioned && result.invited;
      if (!cognitoProvisioned && result.lastError) {
        this.logger.warn(
          `Cognito tenant admin onboarding incomplete for ${user.tenantId}: ${result.lastError}`,
        );
      }
    }

    return {
      success: true,
      email: user.email,
      ...(cognitoProvisioned !== undefined && { cognitoProvisioned }),
    };
  }

  async provisionCognitoAdmin(tenantId: string) {
    await this.findOne(tenantId);
    return provisionTenantCognitoByTenantId(
      this.access,
      this.cognito,
      tenantId,
    );
  }

  async findAll(): Promise<Tenant[]> {
    return prisma.tenant.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        users: {
          select: {
            verificationToken: true,
          },
          where: {
            verificationToken: { not: null },
          },
          take: 1,
        },
        _count: {
          select: {
            residents: true,
            users: true,
          },
        },
      },
    });
  }

  async findOne(
    id: string,
  ): Promise<Tenant & { package?: { id: string; name: string } | null }> {
    const tenant = await prisma.tenant.findUnique({
      where: { id },
      include: {
        package: {
          select: {
            id: true,
            name: true,
          },
        },
        _count: {
          select: {
            residents: true,
            users: true,
          },
        },
      },
    });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  private buildTenantUpdateData(dto: UpdateTenantDTO) {
    return {
      ...(dto.name && { name: dto.name }),
      ...(dto.subdomain && { subdomain: dto.subdomain }),
      ...(dto.cqcNumber !== undefined && { cqcNumber: dto.cqcNumber }),
      ...(dto.cqcProviderId !== undefined && {
        cqcProviderId: dto.cqcProviderId,
      }),
      ...(dto.cqcLocationId !== undefined && {
        cqcLocationId: dto.cqcLocationId,
      }),
      ...(dto.careHomeType !== undefined && { careHomeType: dto.careHomeType }),
      ...(dto.registeredProvider !== undefined && {
        registeredProvider: dto.registeredProvider,
      }),
      ...(dto.establishedDate !== undefined && {
        establishedDate: dto.establishedDate,
      }),
      ...(dto.website !== undefined && { website: dto.website }),
      ...(dto.addressLine1 !== undefined && { addressLine1: dto.addressLine1 }),
      ...(dto.addressLine2 !== undefined && { addressLine2: dto.addressLine2 }),
      ...(dto.city !== undefined && { city: dto.city }),
      ...(dto.postcode !== undefined && { postcode: dto.postcode }),
      ...(dto.primaryContactName !== undefined && {
        primaryContactName: dto.primaryContactName,
      }),
      ...(dto.primaryContactEmail !== undefined && {
        primaryContactEmail: dto.primaryContactEmail,
      }),
      ...(dto.primaryContactPhone !== undefined && {
        primaryContactPhone: dto.primaryContactPhone,
      }),
      ...(dto.primaryContactRole !== undefined && {
        primaryContactRole: dto.primaryContactRole,
      }),
      ...(dto.packageId !== undefined && { packageId: dto.packageId }),
      ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
    };
  }

  async update(
    id: string,
    updateTenantDto: UpdateTenantDTO,
    adminId: string,
  ): Promise<Tenant> {
    const oldTenant = await this.findOne(id);
    const updatedTenant = await prisma.tenant.update({
      where: { id },
      data: this.buildTenantUpdateData(updateTenantDto),
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'TENANT_UPDATED',
      entityType: 'Tenant',
      entityId: id,
      tenantId: id,
      userId: adminId,
      oldValue: toJsonValue(oldTenant) as Record<string, unknown>,
      newValue: toJsonValue(updatedTenant) as Record<string, unknown>,
    });

    return updatedTenant;
  }

  async updateOwnProfile(
    tenantId: string,
    updateDto: UpdateTenantDTO,
    userId: string,
  ): Promise<Tenant> {
    const oldTenant = await this.findOne(tenantId);
    const updatedTenant = await prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...this.buildTenantUpdateData(updateDto),
        ...(updateDto.enforceMfaForAllStaff !== undefined && {
          enforceMfaForAllStaff: updateDto.enforceMfaForAllStaff,
        }),
        ...(updateDto.enablePageViewGeolocation !== undefined && {
          enablePageViewGeolocation: updateDto.enablePageViewGeolocation,
        }),
      },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: 'UPDATE',
      entityType: 'Organization',
      entityId: tenantId,
      tenantId,
      userId,
      oldValue: toJsonValue(oldTenant) as Record<string, unknown>,
      newValue: toJsonValue(updatedTenant) as Record<string, unknown>,
    });

    return updatedTenant;
  }

  async setStatus(
    id: string,
    status: TenantStatus,
    adminId: string,
  ): Promise<Tenant> {
    const oldTenant = await this.findOne(id);
    const updatedTenant = await prisma.tenant.update({
      where: { id },
      data: { status },
    });

    void this.auditService.emit({
      categoryType: 'SYSTEM',
      actionType: `TENANT_STATUS_CHANGED_${status}`,
      entityType: 'Tenant',
      entityId: id,
      tenantId: id,
      userId: adminId,
      oldValue: { status: oldTenant.status },
      newValue: { status: updatedTenant.status },
    });

    await syncTenantStatusToAuthAccess(this.access, id, status);
    if (status === 'Suspended' || status === 'Inactive') {
      this.logger.log(
        `[Session Manager] Revoked Cognito sessions for tenant: ${id}`,
      );
    }

    return updatedTenant;
  }
}
