import { BadRequestException, ForbiddenException } from '@nestjs/common';

function decodePercentRunsOnce(input: string): string {
  return input.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
    try {
      return decodeURIComponent(seq);
    } catch {
      return seq;
    }
  });
}

function extractKeyFromAllowedUrl(rawUrl: string, bucketName?: string): string {
  if (rawUrl.startsWith('s3://')) {
    const match = /^s3:\/\/([^/]+)\/(.+)$/.exec(rawUrl);
    if (!match) {
      throw new BadRequestException('Invalid S3 URI');
    }
    const [, uriBucket, keyPart] = match;
    if (bucketName && uriBucket !== bucketName) {
      throw new ForbiddenException('Foreign storage bucket is forbidden');
    }
    return keyPart;
  }

  let urlObj: URL;
  try {
    urlObj = new URL(rawUrl);
  } catch {
    throw new BadRequestException('Invalid document URL');
  }

  const host = urlObj.hostname.toLowerCase();
  const isAwsS3Host =
    host === 's3.amazonaws.com' ||
    /^s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host) ||
    (bucketName
      ? host === `${bucketName.toLowerCase()}.s3.amazonaws.com` ||
        (host.startsWith(`${bucketName.toLowerCase()}.s3.`) &&
          host.endsWith('.amazonaws.com')) ||
        (host.startsWith(`${bucketName.toLowerCase()}.s3-`) &&
          host.endsWith('.amazonaws.com'))
      : /^[a-z0-9.-]+\.s3[.-][a-z0-9-]*\.?amazonaws\.com$/.test(host));

  if (!isAwsS3Host) {
    throw new ForbiddenException('External document URL host is forbidden');
  }

  const parts = urlObj.pathname.split('/').filter(Boolean);
  if (bucketName && parts.length > 0 && parts[0] === bucketName) {
    return parts.slice(1).join('/');
  }
  return parts.join('/');
}

/**
 * Normalizes an S3 object key or S3 URL into a clean relative key, preserves
 * literal '%' in filenames while decoding encoded path-control sequences, and
 * rejects external hosts, path traversal, backslashes, or null bytes.
 */
export function normalizeS3Key(rawKey: string, bucketName?: string): string {
  if (!rawKey || typeof rawKey !== 'string') {
    throw new BadRequestException('Document path is required');
  }

  let cleaned = rawKey.trim();
  if (!cleaned) {
    throw new BadRequestException('Document path is required');
  }

  if (cleaned.startsWith('s3://') || /^https?:\/\//i.test(cleaned)) {
    cleaned = extractKeyFromAllowedUrl(cleaned, bucketName);
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)) {
    // Reject data:, javascript:, file:, blob:, etc.
    throw new ForbiddenException('Unsupported document URI scheme');
  }

  // Decode valid %XX sequences up to two passes (catches %2e%2e and %252e%252e
  // without failing on filenames containing a literal '%' like "100%_report.pdf")
  for (let i = 0; i < 2; i++) {
    const next = decodePercentRunsOnce(cleaned);
    if (next === cleaned) break;
    cleaned = next;
  }

  if (cleaned.includes('\0') || cleaned.includes('\\')) {
    throw new ForbiddenException('Invalid document path');
  }

  cleaned = cleaned.replace(/^\/+/, '');
  if (!cleaned) {
    throw new BadRequestException('Document path is required');
  }

  const segments = cleaned.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new ForbiddenException('Invalid document path');
  }

  return cleaned;
}

/**
 * Asserts that an S3 key/URL is strictly scoped under the caller's tenant prefix.
 * Returns the normalized safe key.
 */
export function assertTenantS3Key(
  rawKey: string,
  tenantId: string,
  bucketName?: string,
): string {
  if (!tenantId) {
    throw new ForbiddenException('Tenant context is required');
  }

  const normalized = normalizeS3Key(rawKey, bucketName);
  const allowedPrefixes = [`tenant-${tenantId}/`, `tenants/${tenantId}/`];

  if (!allowedPrefixes.some((prefix) => normalized.startsWith(prefix))) {
    throw new ForbiddenException('Access to this document is forbidden');
  }

  return normalized;
}

/**
 * Asserts that an S3 key/URL belongs to a verified staff member's compliance scope
 * within the caller's tenant. Caller MUST first verify that `staffId` belongs to `tenantId`.
 */
export function assertComplianceS3Key(
  rawKey: string,
  tenantId: string,
  staffId: string,
  allowedStoredUrls: ReadonlyArray<string | null | undefined> = [],
  bucketName?: string,
): string {
  if (!tenantId || !staffId) {
    throw new ForbiddenException('Tenant and staff context are required');
  }

  const normalized = normalizeS3Key(rawKey, bucketName);
  const allowedPrefixes = [
    `tenants/${tenantId}/staff/${staffId}/compliance/`,
    `tenant-${tenantId}/staff/${staffId}/compliance/`,
    // Backwards-compatible legacy prefix (safe only after staffId is verified in tenantId)
    `staff/${staffId}/compliance/`,
  ];

  if (allowedPrefixes.some((prefix) => normalized.startsWith(prefix))) {
    return normalized;
  }

  const normalizedStored = new Set<string>();
  for (const url of allowedStoredUrls) {
    if (!url) continue;
    try {
      const candidate = normalizeS3Key(url, bucketName);
      // Even historical stored URLs must still belong to this tenant or staff member
      if (
        allowedPrefixes.some((prefix) => candidate.startsWith(prefix)) ||
        candidate.startsWith(`tenants/${tenantId}/`) ||
        candidate.startsWith(`tenant-${tenantId}/`)
      ) {
        normalizedStored.add(candidate);
      }
    } catch {
      // Ignore malformed historical values
    }
  }

  if (normalizedStored.has(normalized)) {
    return normalized;
  }

  throw new ForbiddenException(
    'Access to this compliance document is forbidden',
  );
}
