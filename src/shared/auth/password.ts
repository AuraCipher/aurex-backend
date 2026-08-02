import bcrypt from "bcryptjs";

/**
 * Single password hashing scheme for the whole app: bcrypt cost 12.
 *
 * Both legacy users (whose `users.password_hash` was produced by bcryptjs
 * cost 12) and new users share the same scheme, so there is NO hash-format
 * migration and every existing account keeps working without a forced
 * re-register / password reset. better-auth's own scrypt default is bypassed
 * via its `password.hash` / `password.verify` hooks, which forward to these
 * helpers.
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}