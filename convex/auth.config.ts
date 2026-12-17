import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

/** Convex accepts Clerk session tokens for the "convex" audience (Clerk's Convex integration). */
export default {
  providers: [{ domain: env.CLERK_JWT_ISSUER_DOMAIN, applicationID: "convex" }],
} satisfies AuthConfig;
