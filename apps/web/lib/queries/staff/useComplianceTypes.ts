export type ComplianceMutationPayload = Record<string, unknown>;

export interface RtwRecord {
  id: string;
  userId: string;
  verificationType: string;
  documentType?: string;
  documentNumber?: string;
  issueDate?: string;
  shareCode?: string;
  idvtProvider?: string;
  transactionRef?: string;
  rtwStatus: string;
  verificationDate?: string;
  verifierName?: string;
  expiryDate?: string;
  followUpDate?: string;
  workRestrictions?: string;
  maxHoursPerWeek?: number | null;
  documentUrl?: string;
}

export interface DbsRecord {
  id: string;
  userId: string;
  certificateNumber?: string;
  type: string;
  issueDate?: string;
  expiryDate?: string;
  updateService: boolean;
  status: string;
  documentUrl?: string;
}

export interface CertificationRecord {
  id: string;
  userId: string;
  name: string;
  skills?: string[];
  issueDate: string;
  expiryDate: string;
  status: string;
  certificateUrl?: string;
}

export interface HealthRecord {
  id: string;
  userId: string;
  clearanceDate?: string;
  nextAssessmentDate?: string;
  assessedBy?: string;
  outcome?: string;
  restrictions?: string;
  status: string;
  notes?: string;
  documentUrl?: string;
}

export interface ImmunisationRecord {
  id: string;
  userId: string;
  name: string;
  dateAdministered: string;
  nextDueDate?: string;
  status: string;
  documentUrl?: string;
}

export interface FullComplianceData {
  rtw: RtwRecord | null;
  dbs: DbsRecord | null;
  certifications: CertificationRecord[];
  health: HealthRecord | null;
  immunisations: ImmunisationRecord[];
}

export interface UploadComplianceDocPayload {
  file: File;
  domain: "rtw" | "dbs" | "certification" | "health";
  certId?: string;
}

export interface UploadComplianceDocResult {
  documentUrl: string;
  publicUrl: string;
}
