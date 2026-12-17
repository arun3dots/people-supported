import { stripSensitiveUserFields } from './staff-sanitizer.util';

describe('stripSensitiveUserFields (AUTHZ-02)', () => {
  it('removes passwordHash, mfaSecret, auth tokens, and lockout state while preserving staff fields', () => {
    const raw = {
      id: 'user-1',
      email: 'nurse@example.com',
      fullName: 'Jane Nurse',
      tenantId: 'tenant-1',
      passwordHash: '$2b$10$secretbcrypt',
      mfaSecret: 'JBSWY3DPEHPK3PXP',
      verificationToken: 'verify-tok',
      verificationTokenExpiry: new Date(),
      resetToken: 'reset-tok',
      resetTokenExpiry: new Date(),
      mfaResetToken: 'mfa-reset-tok',
      mfaResetTokenExpiry: new Date(),
      failedLoginAttempts: 3,
      lockedUntil: new Date(),
      isActive: true,
    };

    const safe = stripSensitiveUserFields(raw);

    expect(safe.id).toBe('user-1');
    expect(safe.email).toBe('nurse@example.com');
    expect(safe.fullName).toBe('Jane Nurse');
    expect(safe.isActive).toBe(true);
    expect('passwordHash' in safe).toBe(false);
    expect('mfaSecret' in safe).toBe(false);
    expect('verificationToken' in safe).toBe(false);
    expect('verificationTokenExpiry' in safe).toBe(false);
    expect('resetToken' in safe).toBe(false);
    expect('resetTokenExpiry' in safe).toBe(false);
    expect('mfaResetToken' in safe).toBe(false);
    expect('mfaResetTokenExpiry' in safe).toBe(false);
    expect('failedLoginAttempts' in safe).toBe(false);
    expect('lockedUntil' in safe).toBe(false);
  });
});
