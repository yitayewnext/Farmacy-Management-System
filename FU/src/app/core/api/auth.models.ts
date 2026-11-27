export interface ApiUserProfile {
  id: string;
  code: string;
  name: string;
  email: string;
  phone: string;
  roleCode: string;
  roleName: string;
  branchId: string | null;
  branchName: string | null;
  status: string;
  initials: string;
  twoFactorEnabled: boolean;
  lastActiveAt: string | null;
  startedAt: string;
  permissions: string[];
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  user: ApiUserProfile;
}

export interface LoginRequest {
  email: string;
  password: string;
  code?: string | null;
  rememberMe: boolean;
}

export interface LoginResult {
  requiresTwoFactor: boolean;
  challengeToken: string | null;
  session: AuthSession | null;
}

export interface TwoFactorLoginRequest {
  challengeToken: string;
  code: string;
}

export interface BootstrapStatus {
  isInitialized: boolean;
  userCount: number;
}

export interface BootstrapRequest {
  pharmacyLegalName: string;
  pharmacyTradingName: string;
  tin: string;
  licenseNumber: string;
  phone: string;
  email: string;
  address: string;
  branchName: string;
  branchCode: string;
  city: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
}

export interface TwoFactorSetup {
  secret: string;
  otpAuthUri: string;
}

export interface TwoFactorEnabled {
  recoveryCodes: string[];
}

export interface PublicRegistrationRequest {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

export interface RegistrationSubmitted {
  id: string;
  status: string;
}

export interface RegistrationSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  status: string;
  createdAt: string | null;
  decidedAt: string | null;
  reason: string;
  createdUserId: string | null;
}

export interface RegistrationDecisionRequest {
  approve: boolean;
  roleCode?: string | null;
  branchId?: string | null;
  temporaryPassword?: string | null;
  reason?: string | null;
}
