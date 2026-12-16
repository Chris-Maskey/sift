import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// Every 6 hours, so several failed runs still stay inside the 72-hour freshness rule.
crons.interval("refresh kev", { hours: 6 }, internal.kev.refresh);
export default crons;
