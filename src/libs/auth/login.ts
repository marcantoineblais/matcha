import * as jose from "jose";
import bcrypt from "bcrypt";
import {
  JWT_COOKIE_NAME,
  JWT_SIGN_TOKEN,
  SESSION_DURATION_MS,
} from "@/src/config";
import { getDb, transaction } from "@/src/libs/db";

type Credentials = { username: string; passwordHash: string };

export type LoginResult =
  { ok: true; token: string } | { ok: false; error: string };

export type CreateCredentialsResult =
  { ok: true } | { ok: false; error: string };

export function credentialsExist(): boolean {
  return readCredentials() !== null;
}

function readCredentials(): Credentials | null {
  const row = getDb().prepare("SELECT * FROM users LIMIT 1").get();
  if (!row) return null;
  return {
    username: row.username as string,
    passwordHash: row.password_hash as string,
  };
}

export async function verifyAndCreateSession(
  username: string,
  password: string,
): Promise<LoginResult> {
  const creds = readCredentials();
  if (!creds) {
    return { ok: false, error: "Login is not configured" };
  }

  if (username !== creds.username) {
    return { ok: false, error: "Invalid username or password" };
  }

  const passwordMatch = await bcrypt.compare(password, creds.passwordHash);
  if (!passwordMatch) {
    return { ok: false, error: "Invalid username or password" };
  }

  if (!JWT_SIGN_TOKEN) {
    return { ok: false, error: "JWT sign token is not configured" };
  }

  const secret = new TextEncoder().encode(JWT_SIGN_TOKEN);
  const exp = Math.floor(Date.now() / 1000) + SESSION_DURATION_MS / 1000;

  const token = await new jose.SignJWT({ sub: username })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(exp)
    .setIssuedAt()
    .sign(secret);

  return { ok: true, token };
}

export async function createCredentials(
  username: string,
  password: string,
): Promise<CreateCredentialsResult> {
  const existing = readCredentials();
  if (existing) {
    return { ok: false, error: "Credentials already exist" };
  }

  const trimmed = username.trim();
  if (!trimmed || trimmed.length < 1) {
    return { ok: false, error: "Username is required" };
  }

  if (!password || password.length < 1) {
    return { ok: false, error: "Password is required" };
  }

  const passwordHash = await bcrypt.hash(password, 10);

  // Hashing takes a moment: check again that no account was created meanwhile
  return transaction((db): CreateCredentialsResult => {
    if (readCredentials()) {
      return { ok: false, error: "Credentials already exist" };
    }
    db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run(
      trimmed,
      passwordHash,
    );
    return { ok: true };
  });
}

export function getCookieName(): string {
  return JWT_COOKIE_NAME;
}

export async function verifySessionToken(
  token: string,
): Promise<{ sub: string } | null> {
  if (!JWT_SIGN_TOKEN) return null;
  try {
    const { payload } = await jose.jwtVerify(
      token,
      new TextEncoder().encode(JWT_SIGN_TOKEN),
    );
    const sub = payload.sub;
    return typeof sub === "string" ? { sub } : null;
  } catch {
    return null;
  }
}

export async function getCurrentUser(
  token: string | undefined,
): Promise<string | null> {
  if (!token) return null;
  const payload = await verifySessionToken(token);
  return payload?.sub ?? null;
}
