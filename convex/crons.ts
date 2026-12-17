import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("refresh kev", { hours: 6 }, internal.kev.refresh);
// Lockfiles from GitHub, before the scans read them.
crons.daily("sync lockfiles", { hourUTC: 5, minuteUTC: 30 }, internal.github.syncAll, {});
// Daily finds new Act now items (rules 1 and 2); weekly also writes the digests. Weekly runs an hour later on Mondays.
crons.daily("daily scan", { hourUTC: 6, minuteUTC: 0 }, internal.scan.run, { kind: "daily" });
crons.weekly("weekly scan", { dayOfWeek: "monday", hourUTC: 7, minuteUTC: 0 }, internal.scan.run, { kind: "weekly" });

export default crons;
