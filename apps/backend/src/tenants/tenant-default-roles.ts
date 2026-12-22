import {
  supportedLivingAccessCatalog,
  type AccessRoleCreate,
} from '@repo/schema';

export const DEFAULT_SUPPORTED_LIVING_TENANT_ROLES: AccessRoleCreate[] = [
  {
    key: 'admin',
    name: 'Admin',
    permissions: [...supportedLivingAccessCatalog],
  },
  {
    key: 'manager',
    name: 'Manager',
    permissions: [
      'riskAssessments.read',
      'riskAssessments.write',
      'riskAssessments.delete',
      'riskAssessments.approve',
      'rota.read',
      'rota.write',
      'rota.publish',
      'rota.delete',
      'rota.overrideCompliance',
      'rota.manageRequests',
      'rota.manageAgency',
    ],
  },
  {
    key: 'nurse',
    name: 'Nurse',
    permissions: ['riskAssessments.read', 'riskAssessments.write', 'rota.read'],
  },
  {
    key: 'carer',
    name: 'Carer',
    permissions: ['riskAssessments.read', 'riskAssessments.write', 'rota.read'],
  },
];
