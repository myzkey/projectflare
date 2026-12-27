import type { EmailUserRepository } from "@projectflare/core/ports/sign-in";
import type { UserRepository, UserUseCasePorts } from "@projectflare/core/ports/users";
import { database, sqlNow } from "../database";
import type { Env } from "../../cloudflare/env";
import { newUserId } from "../../cloudflare/ids";
import { ApplicationError } from "@projectflare/core/domain/errors";

export function createUserUseCasePorts(env: Env): UserUseCasePorts {
  return { users: createD1UserRepository(env) };
}

export function createD1UserRepository(env: Env): UserRepository {
  const db = () => {
    return database(env).db;
  };
  return {
    async findById(userId) {
      const row = await db()
        .selectFrom("users")
        .select(["id", "email", "name"])
        .where("id", "=", userId)
        .executeTakeFirst();
      return row ? { ...row, name: row.name ?? "" } : null;
    },
    async recordSignIn(input) {
      const now = sqlNow();
      // Found by email: a user created earlier (seed data, older ids) keeps its id and name. The name is set when the
      // user is created; after that it is theirs to change (Access may not send one). Whatever its case: one stored
      // before emails were lowercased (or restored from an older backup) is the same user (users_email_lower).
      const find = () =>
        db()
          .selectFrom("users")
          .select(["id", "email", "name", "access_group"])
          .where((eb) => eb(eb.fn("lower", ["email"]), "=", input.email.toLowerCase()))
          .executeTakeFirst();
      let stored = await find();
      // Every authenticated request signs in: a known user is written only when their Access group changed, so the
      // common request writes nothing (nothing reads users.updated_at as a "last seen" time).
      if (stored && stored.access_group !== input.group) {
        await db()
          .updateTable("users")
          .set({ access_group: input.group, updated_at: now })
          .where("id", "=", stored.id)
          .execute();
      } else if (!stored) {
        // A new user. Should the id be taken all the same, nothing is written (rather than an error on every sign-in)
        // and another random id is tried. A sign-in of the same email at the same moment is found by email.
        for (const id of [input.id, newUserId()]) {
          await db()
            .insertInto("users")
            .values({ id, email: input.email, name: input.name, access_group: input.group, updated_at: now })
            .onConflict((oc) => oc.doNothing())
            .execute();
          stored = await find();
          if (stored) break;
        }
        if (!stored) throw new ApplicationError("sign_in_conflict", 409);
      }
      return { id: stored.id, email: stored.email, name: stored.name || input.name };
    },
    async updateName(userId, name) {
      await db().updateTable("users").set({ name, updated_at: sqlNow() }).where("id", "=", userId).execute();
    },
  };
}

/** Users found by email, for signing in (sign-in.ts signInByEmailUseCase). */
export function createEmailUserRepository(env: Env): EmailUserRepository {
  return {
    recordSignIn: (input) => createD1UserRepository(env).recordSignIn(input),
    async findByEmail(email) {
      const stored = await database(env)
        .db.selectFrom("users")
        .select(["id", "email", "name"])
        .where((eb) => eb(eb.fn("lower", ["email"]), "=", email.toLowerCase()))
        .executeTakeFirst();
      return stored ?? null;
    },
  };
}
