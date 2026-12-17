// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { primaryEmail } from "./users";

const modules = import.meta.glob("./**/*.ts");

/** Shaped like Clerk's GET /v1/users/{id}, with fake values and one unknown field. */
const clerkUser = (email: string, status = "verified") => ({
  id: "user_test",
  primary_email_address_id: "idn_primary",
  email_addresses: [
    { id: "idn_other", email_address: "other@example.com", verification: { status: "verified" } },
    { id: "idn_primary", email_address: email, verification: { status, strategy: "from_oauth_github" } },
  ],
  unknown_future_field: true,
});

function clerkReturns(body: unknown) {
  const fetch = vi.fn(async () => Response.json(body));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("users.store", () => {
  it("creates the row once, keeps the unsubscribe token, and follows email changes", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fake");
    const t = convexTest(schema, modules);
    const asUser = t.withIdentity({ subject: "user_test" });

    const fetch = clerkReturns(clerkUser("dev@example.com"));
    await asUser.action(api.users.store, {});
    expect(fetch).toHaveBeenCalledWith("https://api.clerk.com/v1/users/user_test", { headers: { authorization: "Bearer sk_test_fake" } });
    const [first] = await t.run((ctx) => ctx.db.query("users").collect());
    expect(first).toMatchObject({ clerkId: "user_test", email: "dev@example.com", allClearEmails: true });

    clerkReturns(clerkUser("new@example.com"));
    await asUser.action(api.users.store, {});
    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ email: "new@example.com", unsubscribeToken: first?.unsubscribeToken });
  });

  it("refuses a caller with no session, and a Clerk user with no verified email", async () => {
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_fake");
    const t = convexTest(schema, modules);
    await expect(t.action(api.users.store, {})).rejects.toThrow("Not signed in");

    clerkReturns(clerkUser("dev@example.com", "unverified"));
    await expect(t.withIdentity({ subject: "user_test" }).action(api.users.store, {})).rejects.toThrow("no verified primary email");
    expect(await t.run((ctx) => ctx.db.query("users").collect())).toHaveLength(0);
  });
});

describe("primaryEmail", () => {
  it("ignores bodies that are not Clerk users", () => {
    expect(primaryEmail(null)).toBeUndefined();
    expect(primaryEmail({ primary_email_address_id: "x", email_addresses: "nope" })).toBeUndefined();
  });
});
