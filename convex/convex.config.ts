import resend from "@convex-dev/resend/convex.config.js";
import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declared env vars are typed as `env.NAME`, and a deploy fails early when one is missing.
const app = defineApp({ env: { CLERK_JWT_ISSUER_DOMAIN: v.string(), CLERK_SECRET_KEY: v.string(), GITHUB_APP_ID: v.string(), GITHUB_APP_PRIVATE_KEY: v.string() } });
app.use(resend);

export default app;
