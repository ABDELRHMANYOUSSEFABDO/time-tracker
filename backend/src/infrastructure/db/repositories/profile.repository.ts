import type { ProfileRepository } from '../../../application/ports.js';
import type { Profile, Role } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toProfile, type ProfileRow } from './mappers.js';

export class PgProfileRepository implements ProfileRepository {
  constructor(private readonly q: Queryable) {}

  async findById(id: string): Promise<Profile | null> {
    const [row] = await this.q<ProfileRow[]>`
      select id, name, email, role, weekly_target_hours, avatar_path, created_at
        from public.profiles where id = ${id}
    `;
    return row ? toProfile(row) : null;
  }

  async list(filter: { role?: Role } = {}): Promise<Profile[]> {
    const rows = await this.q<ProfileRow[]>`
      select id, name, email, role, weekly_target_hours, avatar_path, created_at
        from public.profiles
       where ${filter.role ? this.q`role = ${filter.role}` : this.q`true`}
       order by name
    `;
    return rows.map(toProfile);
  }

  async updateAvatar(id: string, avatarPath: string): Promise<Profile | null> {
    const [row] = await this.q<ProfileRow[]>`
      update public.profiles set avatar_path = ${avatarPath} where id = ${id}
      returning id, name, email, role, weekly_target_hours, avatar_path, created_at
    `;
    return row ? toProfile(row) : null;
  }
}
