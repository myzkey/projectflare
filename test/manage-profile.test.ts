import { describe, expect, it, vi } from "vitest";
import { updateProfileUseCase } from "../packages/core/src/application/usecases/manage-profile";
import { personNameFromIdentity } from "../packages/core/src/domain/access";
import type { UserUseCasePorts } from "../packages/core/src/ports/users";

function createPorts() {
  const updateName = vi.fn(async () => undefined);
  const ports: UserUseCasePorts = {
    users: {
      recordSignIn: async (input) => ({ ...input, belongsToOrganization: false }),
      updateName,
      findById: async () => null,
    },
  };
  return { ports, updateName };
}

describe("profile", () => {
  it("renames the user, tidying the spaces", async () => {
    const { ports, updateName } = createPorts();
    await expect(updateProfileUseCase("usr_1", { name: "  Ada   Lovelace " }, ports)).resolves.toEqual({
      name: "Ada Lovelace",
    });
    expect(updateName).toHaveBeenCalledWith("usr_1", "Ada Lovelace");
  });

  it("refuses an empty, overlong or missing name", async () => {
    const { ports, updateName } = createPorts();
    for (const name of ["   ", "x".repeat(81), undefined, 42]) {
      await expect(updateProfileUseCase("usr_1", { name }, ports)).rejects.toMatchObject({
        code: "invalid_name",
        status: 400,
      });
    }
    expect(updateName).not.toHaveBeenCalled();
  });
});

describe("a name from a sign-in's identity", () => {
  it("is a person's name: cut to 80 characters, never refused", () => {
    expect(personNameFromIdentity("  Ada   Lovelace ", "ada")).toBe("Ada Lovelace");
    expect(personNameFromIdentity("x".repeat(200), "ada")).toBe("x".repeat(80));
    expect(personNameFromIdentity(`${"y".repeat(79)}😀`, "ada")).toBe("y".repeat(79));
  });

  it("falls back to the email's local part, then to no name", () => {
    for (const name of [null, undefined, "", "   ", "a\u0007b", "\uD800"]) {
      expect(personNameFromIdentity(name, "ada")).toBe("ada");
    }
    expect(personNameFromIdentity(null, "z".repeat(100))).toBe("z".repeat(80));
    expect(personNameFromIdentity("\u0000", "")).toBe("");
  });
});
