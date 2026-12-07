import type { UserRepository, UserUseCasePorts } from "../../../../../core/src/ports/users";
import type { Env } from "../env";

export function createUserUseCasePorts(env: Env): UserUseCasePorts {
  return { users: createD1UserRepository(env) };
}

export function createD1UserRepository(env: Env): UserRepository {
  const db = () => {
    if (!env.DB) throw new Error("D1 binding DB is not configured.");
    return env.DB;
  };
  return {
    async recordSignIn(input) {
      if (!env.DB) return input;
      // The name is set when the user is created; after that it is theirs to change (Access may not send one).
      await db()
        .prepare(
          `INSERT INTO users (id, email, name, access_group, updated_at)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(email) DO UPDATE SET access_group = excluded.access_group, updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(input.id, input.email, input.name, input.group)
        .run();
      // A user created earlier (seed data, older ids) keeps its id and name.
      const stored = await db()
        .prepare("SELECT id, email, name FROM users WHERE email = ?")
        .bind(input.email)
        .first<{ id: string; email: string; name: string | null }>();
      return stored ? { id: stored.id, email: stored.email, name: stored.name || input.name } : input;
    },
    async updateName(userId, name) {
      await db()
        .prepare("UPDATE users SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(name, userId)
        .run();
    },
  };
}
