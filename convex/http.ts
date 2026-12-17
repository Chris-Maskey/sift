import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";

const http = httpRouter();

const page = (body: string, status = 200) =>
  new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quiet Deps</title></head><body style="font-family:system-ui,sans-serif;max-width:480px;margin:64px auto;padding:0 16px;color:#211f1c;background:#fbfaf8">${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** GET only shows a button: link scanners open GET links, and must not unsubscribe anyone. */
http.route({
  path: "/unsubscribe",
  method: "GET",
  handler: httpAction(async (_, request) => {
    const token = new URL(request.url).searchParams.get("token") ?? "";
    return page(`<h1 style="font-size:22px">Stop all Quiet Deps email?</h1><form method="post" action="/unsubscribe?token=${encodeURIComponent(token)}"><button type="submit" style="font:inherit;padding:8px 16px">Unsubscribe</button></form>`);
  }),
});

/** The button above, and one-click unsubscribe from mail clients (RFC 8058). */
http.route({
  path: "/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const token = new URL(request.url).searchParams.get("token");
    const done = token ? await ctx.runMutation(internal.users.unsubscribe, { token }) : false;
    return done ? page("<p>You're unsubscribed. Quiet Deps will not email you again.</p>") : page("<p>This unsubscribe link is not valid.</p>", 404);
  }),
});

export default http;
