export type Role = 'student' | 'parent' | 'teacher' | 'school_admin' | 'platform_admin';

export interface AuthUser {
  id: string;
  role: Role;
}

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  typ: 'access';
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: { id: string; role: Role; displayName: string };
}

/** The password was right but the account has two-step sign-in on. Exchange this and a code for tokens. */
export interface MfaChallenge {
  mfaRequired: true;
  mfaToken: string;
}
