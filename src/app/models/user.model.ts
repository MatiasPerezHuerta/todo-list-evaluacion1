export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

export interface UserSession {
  userId: string;
  fullName: string;
  email: string;
  signedInAt: string;
}

export interface AuthResult {
  ok: boolean;
  session?: UserSession;
  message?: string;
}
