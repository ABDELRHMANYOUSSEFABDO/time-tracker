import type { Principal, Profile } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import type { AuthProvider, AuthSession, FileStorage, UnitOfWork } from '../ports.js';

export interface TokenInspector {
  /** Verifies a freshly issued access token and returns its principal. */
  principalFromToken(token: string): Promise<Principal>;
}

export interface SessionWithProfile extends AuthSession {
  profile: Profile;
  avatarUrl: string | null;
}

const AVATAR_BUCKET = 'avatars';
const AVATAR_URL_TTL = 60 * 60;

export class AuthService {
  constructor(
    private readonly auth: AuthProvider,
    private readonly uow: UnitOfWork,
    private readonly tokens: TokenInspector,
    private readonly storage: FileStorage,
  ) {}

  async register(input: { name: string; email: string; password: string }) {
    const { session } = await this.auth.register(input);
    if (!session) return { requiresEmailConfirmation: true as const, session: null };
    return { requiresEmailConfirmation: false as const, session: await this.withProfile(session) };
  }

  async login(input: { email: string; password: string }): Promise<SessionWithProfile> {
    return this.withProfile(await this.auth.login(input));
  }

  async refresh(refreshToken: string): Promise<SessionWithProfile> {
    return this.withProfile(await this.auth.refresh(refreshToken));
  }

  async forgotPassword(email: string): Promise<void> {
    // Never reveal whether the account exists.
    await this.auth.sendPasswordReset(email).catch(() => undefined);
  }

  async me(principal: Principal): Promise<{ profile: Profile; avatarUrl: string | null }> {
    const profile = await this.uow.run(principal, (r) => r.profiles.findById(principal.userId));
    if (!profile) throw Errors.notFound('Profile');
    return { profile, avatarUrl: await this.avatarUrl(profile) };
  }

  async uploadAvatar(principal: Principal, file: { body: Buffer; contentType: string }) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.contentType];
    if (!ext) throw Errors.validation('Avatar must be a JPEG, PNG or WebP image');
    const path = `${principal.userId}/avatar-${Date.now()}.${ext}`;
    await this.storage.upload(AVATAR_BUCKET, path, file.body, file.contentType);
    const profile = await this.uow.run(principal, (r) => r.profiles.updateAvatar(principal.userId, path));
    if (!profile) throw Errors.notFound('Profile');
    return { profile, avatarUrl: await this.avatarUrl(profile) };
  }

  avatarUrl(profile: Pick<Profile, 'avatarPath'>): Promise<string | null> {
    return profile.avatarPath
      ? this.storage.signedUrl(AVATAR_BUCKET, profile.avatarPath, AVATAR_URL_TTL)
      : Promise.resolve(null);
  }

  private async withProfile(session: AuthSession): Promise<SessionWithProfile> {
    const principal = await this.tokens.principalFromToken(session.accessToken);
    const { profile, avatarUrl } = await this.me(principal);
    return { ...session, profile, avatarUrl };
  }
}
