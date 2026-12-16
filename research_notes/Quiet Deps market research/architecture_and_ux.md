# Quiet Deps: Scanner Architecture and Calm Digest UX (as of Dec 2026)

Scope: how open-source dependency scanners and continuous monitors are built, how GitHub App tools watch repos, matching edge cases, calm notification design, privacy/trust, and indie precedents. Research ran 2026-12-16. Some vendor docs fetched thinly; gaps are listed per section.

## 1. How OSV-Scanner / OSV-SCALIBR, Trivy, Grype/Syft work internally

### Takeaway
All four tools share one pipeline: extract packages (lockfile/manifest/SBOM) -> normalize to (ecosystem, name, version) or PURL -> match against advisory ranges with ecosystem-specific version comparators. They differ mainly in data delivery: OSV-Scanner queries the OSV.dev API by default or uses per-ecosystem zip downloads offline; Trivy and Grype download a prebuilt local DB that is refreshed on a schedule. For a small digest product, the OSV per-ecosystem zip + OSV schema is the lowest-effort, highest-quality data path.

### Cited Findings
- OSV-Scanner is "an officially supported frontend to the OSV database"; usable as a CLI or Go library (`github.com/google/osv-scanner/v2/pkg/osvscanner`), so v2 is the current major — [OSV-Scanner docs](https://google.github.io/osv-scanner/)
- OSV-Scanner v2 (announced March 2025) became the official CLI front end for the OSV-SCALIBR extraction library, and moved Maven transitive extraction onto OSV-SCALIBR — [Google Security Blog, v2 announcement](https://security.googleblog.com/2025/03/announcing-osv-scanner-v2-vulnerability.html); [Google blog](https://blog.google/security/announcing-osv-scanner-v2-vulnerability/)
- Offline mode checks "against a local database instead of calling the OSV.dev API". Databases are per ecosystem at `https://osv-vulnerabilities.storage.googleapis.com/<ECOSYSTEM>/all.zip` (list at `gs://osv-vulnerabilities/ecosystems.txt`), cached at `{local_db_dir}/osv-scalibr/{ecosystem}/all.zip`; `--offline` sends no project data anywhere; `--offline-vulnerabilities` keeps other network features (e.g. transitive resolution) online; "Commit level scanning is not supported" offline — [OSV-Scanner offline mode](https://google.github.io/osv-scanner/usage/offline-mode/)
- Transitive resolution for Maven: builds an effective POM (inheritance, imported dependencyManagement, interpolation) with deps.dev's Maven parser, then resolves the full graph using the deps.dev API by default (or Maven Central with `--experimental-resolution-data-source=native`), then queries OSV.dev; transitive support was disabled in offline mode at launch — [OSV blog: transitive Maven support](https://osv.dev/blog/posts/announcing-transitive-dependency-support-for-maven-pomxml-in-osv-scanner)
- Guided remediation (`osv-scanner fix`) can remediate direct and transitive deps via direct bumps or overrides (Maven `--strategy=override`, non-interactive only in v2 beta) — [OSV-Scanner v2 beta post](https://osv.dev/blog/posts/osv-scanner-v2-beta1-is-ready)
- Trivy uses two DBs: trivy-db (CVE data from many feeds) and trivy-java-db (artifact/hash index used only to identify JARs). Defaults are OCI artifacts at `ghcr.io/aquasecurity/trivy-db` and `ghcr.io/aquasecurity/trivy-java-db`, with mirrors on Docker Hub and ECR; schema version is the tag (e.g. `:2`) — [Trivy DB docs](https://trivy.dev/docs/dev/configuration/db/)
- trivy-db is built every 6 hours, but the default client update interval in the metadata is 24 hours; flags `--skip-db-update`, `--download-db-only`; scan results are cached separately (`trivy clean --scan-cache`) — [aquasecurity/trivy-db README](https://github.com/aquasecurity/trivy-db); [Trivy DB docs](https://trivy.dev/docs/v0.67/configuration/db/)
- Grype scans images, filesystems, and SBOMs (e.g. Syft JSON via `sbom:./sbom.json`), supports OpenVEX "for filtering and augmenting scan results", and lists EPSS, KEV, and risk scoring for prioritization — [anchore/grype](https://github.com/anchore/grype)
- Anchore docs have dedicated pages for Grype DB architecture, a Grype DB v5 schema end-of-life announcement (i.e. moved to v6), per-ecosystem matching accuracy, match types/confidence levels, and filtering/VEX — [Anchore vulnerability guides](https://oss.anchore.com/docs/guides/vulnerability/); [Grype DB v5 EOL](https://oss.anchore.com/docs/announcements/grype-db-v5-eol/); [Ecosystems guide](https://oss.anchore.com/docs/guides/vulnerability/ecosystems/)
- OSV schema range types: SEMVER (SemVer 2.0.0, no leading "v"), ECOSYSTEM ("arbitrary, uninterpreted strings specific to the package ecosystem" — comparison needs ecosystem rules: Debian ordering, RPM versioncompare, PEP 440, Maven, etc.), GIT (commit hashes, needs repo graph). Events: `introduced` (`"0"` = start), `fixed` (preferred), `last_affected` ("hard ceiling ... at the time of publication", risks false negatives), `limit` — [OSV schema](https://ossf.github.io/osv-schema/)

### Inferences
- A Quiet Deps MVP does not need to write its own lockfile parsers: wrap OSV-SCALIBR / osv-scanner (Go) as a library, or call `osv-scanner --format json`, and store only the resulting (ecosystem, name, version) list.
- Data path choice: nightly download of per-ecosystem `all.zip` for the ecosystems your users have gives full control, deterministic diffs ("what is new since last week"), and no per-user API calls. API mode is simpler but makes "new since last digest" harder to compute.
- Version comparison is the core correctness risk. Reuse OSV-SCALIBR/osv-scanner semantic version packages rather than writing comparators for PEP 440, Maven, Go pseudo-versions, etc.
- Incremental rescans fall out naturally: hash each lockfile; re-extract only when the hash changes; re-match every stored package list whenever the advisory DB changes (cheap, since matching is in-memory).

### Gaps
- Could not fetch OSV-Scanner v2 current docs on the full supported-lockfile list or the exact OSV.dev `querybatch` API limits.
- Grype's exact default CPE-matching settings per ecosystem and DB size/update URL were not retrieved (pages exist; listed above).
- Trivy lockfile parser coverage not retrieved in this session.
- Go pseudo-version handling specifics not found in fetched sources.

## 2. Dependency-Track: architecture and pain points

### Takeaway
Dependency-Track (OWASP) is the closest open-source analogue: ingest CycloneDX SBOMs per project, continuously re-analyze against many vulnerability sources, and push notifications. Since v4.13 it has scheduled summary notifications, effectively a digest. Its pain points are weight (server + DB + per-project SBOM upload pipeline), CPE-based false positives from NVD, and count mismatches.

### Cited Findings
- v4.14 is the current 4.x docs; consumes/produces CycloneDX SBOMs and VEX; tracks components across all versions of every application in a portfolio; API-first for CI/CD — [Dependency-Track docs](https://docs.dependencytrack.org/)
- Sources: NVD, GitHub Advisories, OSV, Sonatype OSS Index, Snyk, Trivy, VulnDB, plus EPSS and a private vuln DB; repository metadata for Cargo, Composer, Gems, Hex, Maven, npm, NuGet, PyPI; policy engine; notifications to Slack, Teams, Mattermost, webhooks, email, Jira — [Dependency-Track docs](https://docs.dependencytrack.org/)
- v5 docs are hosted separately (the "Hyades" rewrite) — [DT v5 docs](https://dependencytrack.github.io/docs/next/concepts/notifications/); [DT 5.1 news](https://dependencytrack.org/news/dependency-track-5-1)
- Scheduled `NEW_VULNERABILITIES_SUMMARY` notifications (added in v4.13.0 to reduce alert fatigue): portfolio scope, informational; "new" means identified since the last trigger; requires an explicit project list (whole-portfolio payloads too large); scheduler checks every minute; "Skip if unchanged" suppresses empty digests; payload has counts (affected projects/components, new vulns, by severity, suppressed) plus per-project summaries — [DT notifications concepts](https://dependencytrack.github.io/docs/next/concepts/notifications/); [DT configuring notifications](https://dependencytrack.github.io/docs/next/guides/user/configuring-notifications/); [v4.13.0 release](https://docs.dependencytrack.org/2025/04/07/v4.13.0); [v4.13.1 fix for PostgreSQL dispatch](https://docs.dependencytrack.org/2025/04/30/v4.13.1)
- Eclipse Foundation's SBOM registry runs DT with a weekly summary cadence; no alert is generated if nothing is new — [Eclipse CSI security handbook](https://eclipse-csi.github.io/security-handbook/sbom/alerts.html)
- NVD matching is by CPE; components with neither CPE nor PURL are not evaluated; the FAQ explains DT only flags a component when it itself is vulnerable, so CVEs listing a component only as part of a configuration are not reported, which causes count mismatches vs NVD search — [DT vulnerability data sources](https://dependencytrack.github.io/docs/next/concepts/about-vulnerability-data-sources/); [DT FAQ](https://docs.dependencytrack.org/FAQ/)
- Recurring FP/FN issues such as "False positives due to erroneous comparison of component versions"; 5.1.0 fixed Red Hat version comparison FPs on UBI images — [DT issues](https://github.com/DependencyTrack/dependency-track/issues); [DT 5.1 news](https://dependencytrack.org/news/dependency-track-5-1)
- CPE-based tools can produce false positives for ~83 of ~84 Apache Struts sub-modules (Sonatype's example) — [Sonatype: NVD overload](https://www.sonatype.com/blog/nvd-overload-unveiling-a-hidden-crisis-in-vulnerability-management)
- SCA tools disagree on whether something is a CVE because of differing data sources and matching — [Endor Labs](https://www.endorlabs.com/learn/why-sca-tools-cant-agree-if-something-is-a-cve)

### Inferences
- Quiet Deps' weekly digest = DT's `NEW_VULNERABILITIES_SUMMARY` + "Skip if unchanged" semantics, but for individuals without running a server, and with a reassuring "all fine" state instead of silence.
- Avoid CPE/NVD matching entirely for language packages; use OSV (PURL/ecosystem-native) data to sidestep DT's biggest FP source.

### Gaps
- No Hacker News thread with DT user complaints found; sentiment on operational weight is inferred, not sourced.

## 3. How GitHub App tools (Renovate, Dependabot, Socket) watch repos

### Takeaway
GitHub App tools combine webhooks (push / pull_request) for change detection with scheduled rescans for new advisories. Contents read access is unavoidable for reading lockfiles because GitHub cannot scope permissions to file patterns. Installation tokens start at 5,000 REST requests/hour.

### Cited Findings
- GitHub App installation tokens: minimum 5,000 requests/hour; scaled by repos and users; Enterprise Cloud installs get 15,000/hour. Older GHES docs state +50/hour per repo above 20 repos and a 12,500/hour cap (not restated on current GitHub.com page) — [GitHub REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api); [GHES 3.0 GitHub App rate limits](https://docs.github.com/en/enterprise-server@3.0/developers/apps/building-github-apps/rate-limits-for-github-apps); [GitHub App rate limits (Enterprise Cloud)](https://docs.github.com/en/enterprise-cloud@latest/apps/creating-github-apps/registering-a-github-app/rate-limits-for-github-apps)
- Prefer the `x-ratelimit-*` response headers over calling `/rate_limit` — [GitHub REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- Socket GitHub App asks for Contents read/write because GitHub "can't target specific file patterns"; Socket says non-manifest files are filtered before fetching; Pull requests read/write (comments), Issues read, Checks read/write; write access is for patch PRs — [Socket GitHub App permissions](https://docs.socket.dev/docs/permissions)
- Socket watches manifest/lock files (package.json, package-lock.json, yarn.lock) and comments on PRs that add risky deps; claims it works "without the need to analyze, upload, or share your source code" (vendor claim) — [Socket for GitHub](https://docs.socket.dev/docs/socket-for-github)
- Users requested reduced permissions (read only package files); Socket said it is working with GitHub on it; no shipped change found — [Socket feedback board](https://feedback.socket.dev/feature-requests/p/github-app-reduced-permissions)
- Renovate Dependency Dashboard: a single repo issue listing pending, deprecated, and closed/ignored updates, with checkboxes to request PRs; approval can be required for majors or specific packages; vulnerability remediation PRs still open immediately even when approval is required; docs warn requiring approval for everything means you may forget to check — [Renovate Dependency Dashboard](https://docs.renovatebot.com/key-concepts/dashboard/)
- Dependabot grouped security updates bundle fixes per ecosystem to reduce PR volume — [GitHub docs: configure security updates](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/configure-security-updates); GitHub's own guidance: "group your updates, slow the cadence, keep security fast" — [GitHub blog](https://github.blog/security/supply-chain-security/tame-dependabot-group-your-updates-slow-the-cadence-keep-security-fast/)
- Dependabot reachability analysis (JS/TS) entered public preview 2026-10-28: "unreachable" alerts are deprioritized but never auto-closed; off by default — [GitHub changelog](https://github.blog/changelog/2026-10-28-prioritize-dependabot-alerts-with-reachability-analysis/) (a 2026 DEV post claiming no native reachability looks outdated: [DEV](https://dev.to/instasla/taming-dependabot-a-2026-guide-to-grouping-cooldowns-and-cutting-pr-noise-246e))

### Inferences
- Minimum Quiet Deps GitHub App: Contents read-only + Metadata read; subscribe to `push` on default branch; on push, fetch only changed lockfiles via the contents API; nightly/weekly job re-matches stored package lists against the advisory DB (no GitHub API calls needed). This stays far below 5,000 req/h.
- Skip write permissions entirely for v1; deliver the fix as an exact command in the email. Add PR creation later only if users ask (it forces Contents write, which hurts trust).

### Gaps
- Exact webhook event list Renovate/Dependabot subscribe to and Renovate's hosted-app schedule cadence not retrieved.

## 4. Matching edge cases and common bugs

### Takeaway
Most noise comes from: matching without ecosystem-correct version comparison, CPE/wrong-ecosystem matches, duplicated advisories under different IDs, withdrawn advisories still shown, and vulnerabilities in code paths nobody calls.

### Cited Findings
- `withdrawn` is an RFC3339 timestamp; if missing, not withdrawn; rationale goes in summary — [OSV schema](https://ossf.github.io/osv-schema/)
- `aliases` = same vuln in other DBs (one patch fixes both); symmetric and transitive; must not point up/downstream. `upstream` is transitive, not symmetric. `related` is symmetric, not transitive — [OSV schema](https://ossf.github.io/osv-schema/)
- ECOSYSTEM version strings "are not guaranteed to exactly match versions of the package found in the upstream package repository"; `last_affected` risks false negatives; `fixed` and `last_affected` may not appear in the same events array — [OSV schema](https://ossf.github.io/osv-schema/)
- Version comparison bugs cause FPs in mature tools (DT "erroneous comparison of component versions"; Red Hat version compare fix in DT 5.1) — [DT issues](https://github.com/DependencyTrack/dependency-track/issues); [DT 5.1](https://dependencytrack.org/news/dependency-track-5-1)
- CPE matching FPs (Struts example) and NVD backlog causing misses for NVD-only tools — [Sonatype](https://www.sonatype.com/blog/nvd-overload-unveiling-a-hidden-crisis-in-vulnerability-management); [Vulert on NVD data](https://dev.to/vulert_official/the-nvd-data-problem-why-vulnerability-databases-arent-always-reliable-4fi9)
- Reachability example: GO-2026-4503 / CVE-2026-26958 in filippo.io/edwards25519 affected only `(*Point).MultiScalarMult`; Dependabot opened thousands of PRs, including on repos that don't import the affected package; govulncheck reported no affected paths. "Dependabot is a noise machine." — [Filippo Valsorda, 2026-02-20](https://words.filippo.io/dependabot/)
- Transitive deps not in a lockfile (Maven pom.xml) require resolution via deps.dev or Maven Central — [OSV blog](https://osv.dev/blog/posts/announcing-transitive-dependency-support-for-maven-pomxml-in-osv-scanner)
- DT ignores CVEs where the component appears only in an NVD configuration — [DT FAQ](https://docs.dependencytrack.org/FAQ/)

### Inferences
- Dedup rule: union-find over `aliases` (they are transitive), pick one canonical ID per group (prefer GHSA/ecosystem ID, display CVE as alias). Do not merge on `related`.
- Drop withdrawn entries on every DB refresh and say so in the digest ("1 earlier alert was withdrawn by the advisory source").
- Key matches on (ecosystem, normalized name, version) only — never cross-ecosystem name matches (e.g. npm `foo` vs PyPI `foo`). Normalize PyPI names per PEP 503.
- For Go, run govulncheck-style symbol reachability where possible; it is the strongest "safe to ignore" explanation available.

### Gaps
- No sourced quantification of alias-duplication rates or PEP 440/Go pseudo-version bug frequency.

## 5. Calm notification design and digest content

### Takeaway
Calm products batch, default to quiet, and suppress when nothing changed. A security digest must invert one convention: "nothing to do" deserves an explicit, short confirmation (that is the product's value), while still never pinging in between unless something is exploited and fixable.

### Cited Findings
- DT summary digests: "Skip if unchanged" suppresses empty runs; payload = counts + per-project summaries — [DT notifications](https://dependencytrack.github.io/docs/next/concepts/notifications/)
- Plausible email reports: weekly (every Monday) and/or monthly, stats "embedded directly in the email, with no login or attachments required"; unlimited recipients; separate threshold-based traffic spike/drop alerts between reports — [Plausible email reports](https://plausible.io/docs/email-reports)
- Postmark weekly activity summary stops sending once the account goes quiet — [Postmark blog](https://postmarkapp.com/blog/the-quest-to-curtail-email-littering)
- Basecamp "Work Can Wait" holds notifications until each user's work hours; batching modes ("electric" one event per email vs "mindful"/"chilled" multiple per email) — [Tallyfy on mindful watchers](https://tallyfy.com/engineering-mindful-watchers/) (secondary source)
- Smashing Magazine (2025) recommends frequency presets (calm / regular / power-user) — [Smashing Magazine](https://smashingmagazine.com/2025/07/design-guidelines-better-notifications-ux/)
- Calm design guidance: "default to silent ... earn the right to interrupt" — [Calm design playbook](https://vnykmshr.github.io/playbook/commands/reviews/pb-calm-design.html) (low-authority source)
- Renovate dashboard = one living issue instead of many PRs; but don't require approval for everything or people forget — [Renovate](https://docs.renovatebot.com/key-concepts/dashboard/)
- Dependabot: grouping and slower cadence for version updates while keeping security fast — [GitHub blog](https://github.blog/security/supply-chain-security/tame-dependabot-group-your-updates-slow-the-cadence-keep-security-fast/)
- Filippo: "only notify you if there is an actual vulnerability you should pay attention to"; update deps on your own dev cycle — [words.filippo.io](https://words.filippo.io/dependabot/)
- Prioritization signals available: EPSS, CISA KEV (used by Grype and by indie tools like Fencer Intel) — [grype](https://github.com/anchore/grype); [Fencer Intel](https://www.producthunt.com/products/fencer-intel)

### Inferences (proposed digest spec)
- Cadence: weekly email (Monday, user's time zone). Out-of-band email only for KEV-listed or exploited + fix available + affects a direct or reachable dep.
- Structure:
  1. Subject line carries the verdict: "Quiet Deps: 1 thing to fix in api-server, 11 projects fine" or "Quiet Deps: all 12 projects fine this week".
  2. "Needs action" (0–3 items max): package, current -> fixed version, project/path, why it matters (severity, KEV/EPSS, direct vs transitive), exact command (`npm install foo@1.2.4`, `uv add 'foo>=1.2.4'`, `go get foo@v1.2.4`) or Renovate/Dependabot-style override for transitive.
  3. "Fine, and why" (collapsed list): grouped reasons — no fix yet (watching), dev-only dependency, not reachable, withdrawn, duplicate of X, version already patched, disputed.
  4. "Changed since last week": newly fixed, resolved by your upgrade, withdrawn.
  5. Footer: what was scanned (lockfile hashes, scan time, DB snapshot date) — proves the silence is real.
- Empty state: unlike DT/Postmark, still send a one-line "all fine" weekly (that reassurance is the product), with an option to switch to "only when action needed".
- Store per-finding state (new / still open / resolved / ignored with reason) so each email is a diff, not a dump.

### Gaps
- No primary source found on Linear's notification design or on Plausible's exact email contents/metrics.
- No primary Basecamp/37signals "Calm Company" quote retrieved this session.

## 6. Privacy and trust for lockfile-upload tools

### Takeaway
The trust bar is: never need source code, only package lists. Tools address it with (a) offline/local scanning, (b) narrow-scope apps that filter to manifest files, (c) uploading only extracted package lists. The 2026 Trivy compromise shows the security tool itself is a high-value target.

### Cited Findings
- OSV-Scanner `--offline` sends no project data anywhere — [OSV-Scanner offline mode](https://google.github.io/osv-scanner/usage/offline-mode/)
- Socket claims to work without analyzing/uploading source code and filters non-manifest files before fetching, but GitHub permissions force full Contents access; users pushed back — [Socket permissions](https://docs.socket.dev/docs/permissions); [Socket feedback](https://feedback.socket.dev/feature-requests/p/github-app-reduced-permissions)
- March 2026 Trivy compromise: on 2026-03-19 attackers used credentials (after a non-atomic rotation following a 2026-03-01 incident) to publish malicious Trivy v0.69.4, and force-pushed 76 of 77 `aquasecurity/trivy-action` tags to credential-stealing code (~17:43 UTC Mar 19 to ~05:40 UTC Mar 20); malicious v0.69.5/0.69.6 Docker Hub images on Mar 22; >10,000 workflow files referenced the action; recommended fix: pin actions to full commit SHA — [Aqua GHSA-69fq-xp46-6x23](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23); [Aqua blog](https://www.aquasec.com/blog/trivy-supply-chain-attack/); [Wiz](https://wiz.io/blog/trivy-compromised-teampcp-supply-chain-attack); [Socket](https://socket.dev/blog/trivy-under-Attack-again-github-actions-compromise); [CVE-2026-33634 (Rapid7)](https://www.rapid7.com/db/vulnerabilities/cve-2026-33634/)

### Inferences
- Offer three ingestion modes in order of trust: (1) CLI/GitHub Action that extracts locally and uploads only `[{ecosystem,name,version,direct?,path}]`; (2) browser drag-drop that parses the lockfile client-side; (3) read-only GitHub App. Show the user the exact JSON sent.
- Don't store lockfiles; store only the package list + hash. Never require write scopes.
- If shipping a GitHub Action, publish with immutable releases and tell users to pin by SHA (direct lesson from Trivy).

### Gaps
- No sourced example of a browser-only (WASM) lockfile parser product found.

## 7. Solo/indie vuln digest projects

### Takeaway
Several small 2025–2026 projects already do "lockfile -> OSV -> scheduled email digest", which validates the shape but means differentiation must come from calm UX quality, "why it's fine" explanations, and trust, not the pipeline.

### Cited Findings
- CVE Stack Monitor: runs every Monday against NVD, uses an LLM to keep only CVEs matching your components, emails a plain-English summary ("Weekly CVE digest for exactly your stack — no noise") — [Product Hunt](https://www.producthunt.com/p/cve-stack-monitor)
- Dependency Risk Audit (Tidy Button): reads lockfiles (package-lock, yarn.lock, pnpm-lock, poetry.lock, Cargo.lock), checks against OSV.dev, rescans saved projects on a schedule, one digest per round — [mcpservers.org listing](https://mcpservers.org/servers/deps-tidybutton-com)
- Oppsy: lockfile upload, OSV matching, alerts via Slack/Discord/Telegram/email/signed webhook; waitlist, summer 2026 launch per listing — [Product Hunt](https://www.producthunt.com/p/oppsy-dependency-vulnerability-alerts)
- Fencer Intel: feeds from lockfile or SBOM, flags exploited vulns via CISA KEV + EPSS — [Product Hunt](https://www.producthunt.com/products/fencer-intel)
- VulnFeed MCP: suppresses low-EPSS CVEs by default, claims ~80% noise cut (self-reported) — [Socket package page](https://socket.dev/pypi/package/vulnfeed-mcp)
- n8n community workflow scans GitHub repos weekly and posts a ranked Slack digest — [n8n workflow](https://n8n.io/workflows/18934)
- Filippo's DIY approach: scheduled GitHub Action running govulncheck daily, notify only on real reachable vulns — [words.filippo.io](https://words.filippo.io/dependabot/)

### Inferences
- Common stack among these: OSV.dev as data source, scheduled job, email. NVD+LLM filtering (CVE Stack Monitor) is weaker than OSV ecosystem-native matching and adds nondeterminism.
- Lesson: reachability (Filippo, Dependabot preview) and KEV/EPSS are the two credible noise filters; use them as "why it's fine / why it matters" explanations, not hidden filters.

### Gaps
- None of these projects published stack details, user numbers, or retrospectives; no Show HN thread found.
