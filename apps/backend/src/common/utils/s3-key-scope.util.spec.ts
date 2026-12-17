import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  assertComplianceS3Key,
  assertTenantS3Key,
  normalizeS3Key,
} from './s3-key-scope.util';

describe('s3-key-scope.util', () => {
  describe('normalizeS3Key', () => {
    it('strips same-bucket s3:// and AWS S3 https:// prefixes cleanly', () => {
      expect(
        normalizeS3Key(
          'https://cantra-files.s3.eu-north-1.amazonaws.com/tenant-t1/resident-r1/doc.pdf',
          'cantra-files',
        ),
      ).toBe('tenant-t1/resident-r1/doc.pdf');

      expect(
        normalizeS3Key(
          's3://cantra-files/tenants/t1/staff/u1/compliance/dbs/a.pdf',
          'cantra-files',
        ),
      ).toBe('tenants/t1/staff/u1/compliance/dbs/a.pdf');
    });

    it('preserves literal % in filenames while still blocking %2e%2e and %252e%252e traversal', () => {
      expect(
        normalizeS3Key('tenant-t1/resident-r1/100%_care_report.pdf'),
      ).toBe('tenant-t1/resident-r1/100%_care_report.pdf');
      expect(
        normalizeS3Key('tenant-t1/resident-r1/rate_50%beef.pdf'),
      ).toBe('tenant-t1/resident-r1/rate_50%beef.pdf');
    });

    it('rejects external URL hosts, foreign s3:// buckets, and data:/javascript: URIs', () => {
      expect(() =>
        normalizeS3Key(
          'https://cdn.example.com/tenant-t1/resident-r1/doc.pdf',
          'cantra-files',
        ),
      ).toThrow(ForbiddenException);
      expect(() =>
        normalizeS3Key(
          's3://other-bucket/tenant-t1/resident-r1/doc.pdf',
          'cantra-files',
        ),
      ).toThrow(ForbiddenException);
      expect(() =>
        normalizeS3Key('data:text/html,<script>alert(1)</script>'),
      ).toThrow(ForbiddenException);
      expect(() => normalizeS3Key('javascript:alert(1)')).toThrow(
        ForbiddenException,
      );
    });

    it('rejects path traversal, double-encoded traversal, backslashes, and null bytes', () => {
      expect(() =>
        normalizeS3Key('tenant-t1/../tenant-t2/secret.pdf'),
      ).toThrow(ForbiddenException);
      expect(() =>
        normalizeS3Key('tenant-t1/%2e%2e/tenant-t2/secret.pdf'),
      ).toThrow(ForbiddenException);
      expect(() =>
        normalizeS3Key('tenant-t1/%252e%252e/tenant-t2/secret.pdf'),
      ).toThrow(ForbiddenException);
      expect(() =>
        normalizeS3Key('tenant-t1\\..\\tenant-t2\\secret.pdf'),
      ).toThrow(ForbiddenException);
      expect(() => normalizeS3Key('tenant-t1/doc.pdf\0.png')).toThrow(
        ForbiddenException,
      );
      expect(() => normalizeS3Key('')).toThrow(BadRequestException);
    });
  });

  describe('assertTenantS3Key', () => {
    it('allows keys under tenant-<id>/ and tenants/<id>/', () => {
      expect(
        assertTenantS3Key('tenant-t1/resident-r1/file.pdf', 't1'),
      ).toBe('tenant-t1/resident-r1/file.pdf');
      expect(
        assertTenantS3Key('tenants/t1/staff/u1/profile-photo', 't1'),
      ).toBe('tenants/t1/staff/u1/profile-photo');
    });

    it('blocks cross-tenant keys and prefix collisions', () => {
      expect(() =>
        assertTenantS3Key('tenant-t2/resident-r1/file.pdf', 't1'),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertTenantS3Key('tenant-t10/resident-r1/file.pdf', 't1'),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertTenantS3Key(
          'https://bucket.s3.amazonaws.com/tenant-t2/secret.pdf',
          't1',
        ),
      ).toThrow(ForbiddenException);
    });
  });

  describe('assertComplianceS3Key', () => {
    it('allows tenant-scoped and legacy staff-scoped keys for verified staff', () => {
      expect(
        assertComplianceS3Key(
          'tenants/t1/staff/u1/compliance/rtw/passport.pdf',
          't1',
          'u1',
        ),
      ).toBe('tenants/t1/staff/u1/compliance/rtw/passport.pdf');
      expect(
        assertComplianceS3Key('staff/u1/compliance/dbs/cert.pdf', 't1', 'u1'),
      ).toBe('staff/u1/compliance/dbs/cert.pdf');
    });

    it('blocks arbitrary S3 keys and other staff members compliance keys', () => {
      expect(() =>
        assertComplianceS3Key('tenant-t2/resident-r1/passport.pdf', 't1', 'u1'),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertComplianceS3Key('staff/u2/compliance/dbs/cert.pdf', 't1', 'u1'),
      ).toThrow(ForbiddenException);
      expect(() =>
        assertComplianceS3Key(
          'data:text/html,<script>alert(1)</script>',
          't1',
          'u1',
        ),
      ).toThrow(ForbiddenException);
    });
  });
});
