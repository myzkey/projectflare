import { parsePersonName } from "../../domain/access";
import type { UserUseCasePorts } from "../../ports/users";

/** Renames the signed-in user. The email comes from Cloudflare Access and cannot be changed here. */
export async function updateProfileUseCase(
  userId: string,
  input: { name?: unknown },
  ports: UserUseCasePorts,
): Promise<{ name: string }> {
  const name = parsePersonName(input.name);
  await ports.users.updateName(userId, name);
  return { name };
}
