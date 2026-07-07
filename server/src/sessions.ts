import { randomUUID } from 'node:crypto';

export interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch ms when the access token expires */
  expiresAt: number;
}

/**
 * In-memory session → token store. Tokens never reach the browser; the
 * browser only holds a signed httpOnly cookie with the session id.
 *
 * Tradeoff (documented in the plan): sessions are lost on server restart
 * and this only works single-instance. Fine for a dashboard; swap for
 * Redis if this ever needs to scale out.
 */
export class SessionStore {
  private sessions = new Map<string, TokenSet>();

  create(tokens: TokenSet): string {
    const id = randomUUID();
    this.sessions.set(id, tokens);
    return id;
  }

  get(id: string): TokenSet | undefined {
    return this.sessions.get(id);
  }

  update(id: string, tokens: TokenSet): void {
    this.sessions.set(id, tokens);
  }

  destroy(id: string): void {
    this.sessions.delete(id);
  }
}
