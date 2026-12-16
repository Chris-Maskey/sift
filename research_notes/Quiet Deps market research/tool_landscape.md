# Dependency vulnerability / SCA tool landscape (as of Dec 2026)

Notation: items marked **[unverified]** come from researcher background knowledge (pre-2026) and were NOT re-checked in this session. The cited URL is the canonical project page. Treat them as leads to confirm, not facts. All other items were checked against a fetched page or search result in Dec 2026.

## Q1. Per-tool: input, output, noise, pricing

### Takeaway
The market splits into (a) free, platform-native PR bots (Dependabot, Renovate), (b) free CLIs that print findings (OSV-Scanner, Trivy, Grype, govulncheck), and (c) per-seat security platforms ($25–$50/dev/month and up, or quote-only) that sell "noise reduction" through reachability. Nobody in the verified set sells "a calm weekly answer to: do I need to act?" as the core product.

### Cited Findings

**GitHub Dependabot (alerts, security updates, auto-triage)**
- Input: automatic for GitHub repos (dependency graph). Output: alerts in repo Security tab, auto PRs, notifications. — [GitHub docs](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-dependabot-notifications)
- Auto-triage rules: beta Sept 2023, GA June 2024. Rules auto-dismiss, snooze, reopen, and control PR generation. Custom rules free for public repos, paid (GHAS / Code Security) for private. — [GitHub changelog GA](https://github.blog/changelog/2024-06-26-dependabot-auto-triage-rules-are-generally-available); [GitHub blog launch](https://github.blog/news-insights/product-news/introducing-auto-triage-rules-for-dependabot)
- Since 2023, Dependabot auto-dismisses low-impact npm devDependency alerts (GitHub's own "alert fatigue" fix). — [GitHub blog](https://github.blog/security/supply-chain-security/dependabot-relieves-alert-fatigue-from-npm-devdependencies)
- Docs now include malware alerts and a "Dismiss package malware alerts" rule (off by default). — [GitHub docs](https://docs.github.com/en/enterprise-cloud@latest/code-security/concepts/supply-chain-security/dependabot-auto-triage-rules)
- 2026 changes found: reachability analysis public preview (Oct 28, 2026), JS/TS only, Enterprise Cloud only, free during preview, off by default. Verdicts: reachable / potentially reachable / unreachable / unavailable. Verdicts add priority only, they do not close alerts; scans every 24h. — [GitHub changelog](https://github.blog/changelog/2026-10-28-prioritize-dependabot-alerts-with-reachability-analysis/); [docs](https://docs.github.com/en/code-security/concepts/supply-chain-security/about-reachability-analysis-for-dependabot-alerts)
- Other late-2026 entries: alerts pause on inactive repos (GA Dec 8, 2026); dismissal requests last 1 year (Nov 16); improved withdrawn-alert detection (Oct 13); REST API returns dependency versions (Oct 20); REST trigger for version updates (Dec 15). — [GitHub changelog, Dependabot label](https://blog.github.com/changelog/?label=dependabot)
- GitHub's own guidance on "taming" Dependabot: group updates, slow cadence, cooldowns. — [GitHub blog](https://github.blog/security/supply-chain-security/tame-dependabot-group-your-updates-slow-the-cadence-keep-security-fast/)
- **Digest:** GitHub already offers a daily or weekly email digest of Dependabot alerts, capped at 10 repositories, via the "Email weekly digest" option; requires watching repos with "Security alerts". Emails carry an `X-GitHub-Severity` header for filtering. — [GitHub docs](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-dependabot-notifications)

**Renovate (Mend)**
- Input: repo bot (GitHub app or self-hosted). Output: PRs plus a "Dependency Dashboard" issue. `vulnerabilityAlerts` depends on platform alert API; `osvVulnerabilityAlerts` (OSV check) added as feature-flagged option in v34.129.0. — [OSV blog](https://osv.dev/blog/posts/renovate_announcement); [Renovate security presets](https://docs.renovatebot.com/presets-security/)
- Users repeatedly ask how to get "security-only" PRs; the workaround is packageRules disabling all + vulnerabilityAlerts enabled, or `dependencyDashboardApproval`. — [Renovate discussion #23243](https://github.com/renovatebot/renovate/discussions/23243); [#15490](https://github.com/renovatebot/renovate/discussions/15490)
- vulnerabilityAlerts historically supported only on GitHub platform (older discussion). — [Renovate discussion #15561](https://github.com/renovatebot/renovate/discussions/15561)
- Free and open source. [unverified for 2026 pricing of Mend-hosted app]

**Snyk Open Source**
- Pricing: Free $0; Team from $25/month per contributing developer; Ignite from $1,260/yr per contributing dev; Enterprise quote. — [Snyk pricing](https://snyk.io/pricing/)
- Free tier: metered; third-party guides cite ~200 open-source tests/month (early 2026). Third-party numbers conflict with each other. — [costbench](https://costbench.com/software/vulnerability-management/snyk/free-plan/); [dev.to pricing breakdown](https://dev.to/rahulxsingh/is-snyk-worth-the-cost-complete-pricing-breakdown-for-2026-39m1)
- Roundups credit fix PRs and breadth; criticize cost at scale. — [Endor Labs roundup](https://www.endorlabs.com/learn/best-sca-tools-05b7a); [cybersecuritynews](https://cybersecuritynews.com/best-sca-tools/)
- Input: repo connect, CLI, IDE. Output: dashboard, fix PRs, email. [unverified detail]

**Socket.dev**
- Focus: malicious/suspicious packages before a CVE exists, plus CVEs. — [cybersecuritynews roundup](https://cybersecuritynews.com/best-sca-tools/)
- Pricing (official page, Dec 2026): Free $0 (1 seat, 1,000 scans/mo, GitHub app, PR block/warn, IDE, MCP server; NO reachability, NO Slack, NO webhooks, 14-day retention). Team $25/dev/mo (min 5 seats): reachability, risk priority scoring, Slack alerts, claims "60% fewer CVE false positives". Business $50/dev/mo (min 20). Enterprise custom (function-level reachability). Email notifications not mentioned. — [Socket pricing](https://www.socket.dev/pricing)
- Free Business upgrade for OSI-licensed open-source projects. — [Socket blog](https://socket.dev/blog/free-business-plan-upgrades-for-open-source)
- Free "Socket Firewall" product announced. — [Socket blog banner](https://socket.dev/blog/announcing-self-service-payment-plans)

**Endor Labs**
- Built on the premise that "traditional SCA is too noisy"; function-level reachability; critique: thin remediation. — [cybersecuritynews roundup](https://cybersecuritynews.com/best-sca-tools/)
- Free: "AURI for Developers" — local agent scanning, no account, read-only vuln data access. Paid: per-contributor (committed in last 90 days), quote-based. — [Endor pricing](https://endorlabs.com/pricing); [ssojet review](https://ssojet.com/security-vendors/application-security/endor-labs/)

**Aikido Security**
- All-in-one (SCA, SAST, secrets, cloud, containers, malware, licenses, EOL), aimed at small–mid teams consolidating tools. — [Aikido blog (vendor)](https://www.aikido.dev/blog/top-enterprise-sca-tools); [cybersecuritynews](https://cybersecuritynews.com/best-sca-tools/)
- Free "Developer" plan: $0 forever, 2 users, no card; third-party: 10 repos, 10 AI AutoFixes/mo, rescans every 3 days. Paid (G2): Basic $350 / Pro $700 / Advanced $1,050 per month per 10 users. One G2 review: price "very steep" past free. — [Aikido pricing](https://www.aikido.dev/pricing?currency=usd); [G2](https://www.g2.com/products/aikido-security/pricing); [codeant blog](https://www.codeant.ai/blogs/aikido-security-pricing)

**Semgrep Supply Chain**
- Reachability-based SCA. Free tier reportedly covers up to 10 contributors / 10 private repos incl. Supply Chain; paid Supply Chain cited at $30–$40/contributor/month. Sources inconsistent. — [Semgrep pricing](https://semgrep.dev/pricing); [dev.to](https://dev.to/rahulxsingh/is-semgrep-free-understanding-oss-vs-semgrep-cloud-in-2026-ge8)

**OSV-Scanner (Google)**
- CLI only: scan directory, lockfile, or container image; V2; offline mode after DB download. No official web upload. Output: terminal/JSON/SARIF. Free, open source. — [GitHub README](https://github.com/google/osv-scanner)

**govulncheck (Go)**
- Reports only vulns whose vulnerable symbols are reachable; no PRs. Valsorda recommends running it on a daily cron in GitHub Actions instead of Dependabot. — [Filippo Valsorda](https://words.filippo.io/dependabot/)

**Vulert** (closest small commercial analogue found)
- Input: upload manifest/SBOM in browser, no repo access; also CI, API, MCP server. Full report requires verifying a work email; free account for monitoring. Output: email alerts on new vulns (hourly monitoring); groups fixes ("Resolve 133 CVEs with 3 Recommended Fixes"). Pricing: $15/monitored app/month ($12.75 annual), 30-day trial. No digest mentioned on homepage. — [Vulert](https://vulert.com/); [Vulert free scanner blog](https://vulert.com/blog/free-online-vulnerability-scanner/)
- Publishes a weekly vulnerability report blog (ecosystem-wide, not per-user). — [Vulert weekly report](https://vulert.com/blog/vulert-weekly-vulnerability-report/)

**Phylum** — assets acquired by Veracode (Jan 6, 2025); malicious-package tech folded into Veracode SCA. No longer an independent product. — [SecurityWeek](https://www.securityweek.com/veracode-targets-malicious-code-threats-with-phylum-acquisition); [Veracode blog](https://www.veracode.com/blog/innovating-secure-software-supply-chains-veracode-acquires-phylum)

**Sonatype** — best known as a repository firewall tied to Nexus (blocks bad packages before build). Enterprise. — [cybersecuritynews](https://cybersecuritynews.com/best-sca-tools/)

**Mend** — positioned on remediation automation (Renovate inside). Enterprise, quote. — [cybersecuritynews](https://cybersecuritynews.com/best-sca-tools/)

**[unverified] others** (background knowledge, confirm before use):
- Trivy (Aqua) — free OSS CLI for containers, filesystems, repos, SBOM; terminal/JSON/SARIF output. [github.com/aquasecurity/trivy](https://github.com/aquasecurity/trivy)
- Grype (Anchore) — free OSS CLI scanning images/dirs/SBOMs (pairs with Syft). [github.com/anchore/grype](https://github.com/anchore/grype)
- deps.dev (Google Open Source Insights) — free web UI + API showing package versions, deps, advisories, OpenSSF Scorecard; per-package lookup, not a lockfile monitor. [deps.dev](https://deps.dev)
- GitHub Advisory Database — free, CC-BY advisory data powering Dependabot; browsable at github.com/advisories. [github.com/advisories](https://github.com/advisories)
- JFrog Xray — enterprise, scans artifacts in Artifactory. [jfrog.com/xray](https://jfrog.com/xray/)
- Debricked — acquired by Micro Focus (2022), now OpenText; was known for a free tier. [debricked.com](https://debricked.com)
- Chainguard — minimal hardened container images and (since 2025) rebuilt libraries; sells "zero-CVE" base images rather than alerts. [chainguard.dev](https://www.chainguard.dev)
- Oligo Security — runtime (eBPF) application detection; claims to show which library vulns are loaded/executed in production. Enterprise. [oligo.security](https://www.oligo.security)

### Inferences
- Pricing gap: once you leave free tiers, paid SCA starts at ~$25/dev/month with seat minimums (Socket Team min 5 seats = $125/mo) or ~$350/mo (Aikido). Solo devs fall into free tiers that strip out exactly the noise-reduction features (Socket free: no reachability).
- Reachability is now the industry's answer to noise, and GitHub is shipping it (preview, Enterprise-only, JS/TS). Expect it to reach free/public repos eventually; a product whose only differentiator is "reachability" is exposed to GitHub.

### Gaps
- Could not fetch Snyk, Endor, Semgrep, JFrog, Sonatype, Mend pricing pages directly; numbers are from search snippets / third parties.
- No 2026 verification for Trivy, Grype, deps.dev, Chainguard, Debricked, Oligo, JFrog Xray (marked [unverified]).
- Did not find 2025–2026 new indie entrants beyond Vulert; no systematic scan of Product Hunt / Show HN.
- Dependabot 2025 changelog entries were truncated (page only showed Aug–Dec 2026); cooldown and EPSS status not confirmed from changelog.

## Q2. Digest emails, "nothing to do" state, and no-signup lockfile paste

### Takeaway
GitHub already ships a weekly/daily Dependabot email digest (max 10 repos), but it lists alerts, not "what to do". No verified tool offers a browser lockfile paste with zero signup; the nearest (Vulert) needs an email. A "nothing to do this week" state was not found as an explicit feature anywhere.

### Cited Findings
- GitHub: daily or weekly digest email for up to 10 repos; needs watch settings with Security alerts. — [GitHub docs](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-dependabot-notifications)
- DeepSource sends a digest email to org admins when new vulnerabilities are detected (Mar 2026 changelog). — [DeepSource changelog](https://deepsource.com/changelog/2026-03-27)
- DIY: n8n templates exist that pull Dependabot + secret-scanning alerts and split them into urgent emails vs a weekly digest (#23649), or rank JS/Python deps via OSV and post one weekly Slack digest (#18934). — [n8n 23649](https://n8n.io/workflows/23649-triage-github-dependabot-and-secret-scanning-alerts-with-email-digests/); [n8n 18934](https://n8n.io/workflows/18934-rank-and-triage-dependency-risk-with-github-osv-slack-npm-pypi-and-openai/)
- Vulert: browser drag-and-drop lockfile upload, full report emailed (email required). — [Vulert blog](https://vulert.com/blog/free-online-vulnerability-scanner/)
- Paid wrappers: Apify actor wraps OSV-Scanner at $0.49/scan; another takes pasted lockfile content (OSV/KEV rollup). — [Apify OSV actor](https://apify.com/ayeeyee/osv-scanner-vulnerability-checker.md); [Apify SBOM rollup](https://apify.com/malonestar/sbom-vulnerability-rollup)
- OSV-Scanner has no official web upload. — [osv-scanner README](https://github.com/google/osv-scanner)
- Socket free tier lacks Slack/webhooks; email not listed. — [Socket pricing](https://www.socket.dev/pricing)

### Inferences
- The existence of n8n templates for "urgent vs weekly digest" shows real demand that users are building themselves.
- GitHub's digest is the incumbent to beat: free, built in, but capped at 10 repos, raw alert list, no reachability/dev-dep judgement, no "all clear" message.
- A no-signup paste-a-lockfile page appears to be an open niche (or at least not well-known); it is easy to build on the free OSV API, so it is a weak moat by itself.

### Gaps
- Did not confirm whether Snyk, Aikido, or Semgrep send weekly summary emails (Snyk historically had weekly report emails [unverified]).
- Did not find any product advertising an explicit "nothing to do this week" state.

## Q3. User complaints

### Takeaway
The loudest 2026 complaint is Dependabot as a "noise machine": alerts and PRs for vulnerabilities in code paths nobody calls. Secondary themes: devDependency noise, PR spam, and cost once past free tiers.

### Cited Findings
- Filippo Valsorda (Go security lead), "Turn Dependabot Off" (Feb 2026): a one-line fix in filippo.io/edwards25519 (~228k dependents, mostly via go-sql-driver/mysql, affected method almost never called) made Dependabot open thousands of PRs on unaffected repos, with a made-up CVSS v4 score and "73% compatibility score". Quote: "Dependabot is a noise machine." and false positives "reduce security by causing alert fatigue." Recommends scheduled govulncheck + daily tests against latest deps. — [words.filippo.io/dependabot](https://words.filippo.io/dependabot/)
- HN front page ~300–360 points (Feb 20–21, 2026), reported broad agreement (via mirrors, thread not directly fetched). — [HN mirror](https://hn-reader-qhungg289.vercel.app/story/47094192); [The Register, Feb 24 2026](https://www.theregister.com/2026/02/24/github_dependabot_noise_machine/); [Techzine](https://www.techzine.eu/news/devops/139097/go-developer-questions-effectiveness-of-dependabot/)
- Developer disabled Dependabot on a Laravel app: it "wasted my time investigating vulnerabilities that didn't affect my production application." — [Oliver Servín](https://world.hey.com/oliver.servin/i-disabled-dependabot-on-my-laravel-app-and-i-m-more-secure-for-it-47112e90)
- "We turned off Dependabot. Our codebase is healthier than ever." — [dev.to](https://dev.to/matthewhou/we-turned-off-dependabot-our-codebase-is-healthier-than-ever-4e64)
- "Why most dependency alerts don't matter." — [dev.to / kilocode](https://dev.to/kilocode/why-most-dependency-alerts-dont-matter-1f7j)
- 2026 guide on taming Dependabot PR noise via grouping and cooldowns. — [dev.to](https://dev.to/instasla/taming-dependabot-a-2026-guide-to-grouping-cooldowns-and-cutting-pr-noise-246e)
- Academic: arXiv 2025 position paper says Dependabot has the "unavoidable side-effect of generating noise"; proposes AI negotiator agents. — [arXiv 2502.06175](https://arxiv.org/abs/2502.06175v1)
- GitHub itself acknowledges devDependency noise (2023 auto-dismiss) and publishes "Cutting through the noise" guidance. — [GitHub blog devDeps](https://github.blog/security/supply-chain-security/dependabot-relieves-alert-fatigue-from-npm-devdependencies); [GitHub blog prioritize](https://github.blog/security/application-security/cutting-through-the-noise-how-to-prioritize-dependabot-alerts/)
- Cost: Snyk criticized for cost at scale; Aikido "very steep" past free (G2 review). — [cybersecuritynews](https://cybersecuritynews.com/best-sca-tools/); [G2 Aikido](https://www.g2.com/products/aikido-security/pricing)
- Renovate users struggle to configure security-only mode. — [Renovate discussion #23243](https://github.com/renovatebot/renovate/discussions/23243)

### Inferences
- The narrative "turn the alerts off and run a scheduled reachability check" has a credible, high-profile advocate in 2026; a product that packages this for non-Go ecosystems (npm, PyPI) for people who will not write CI cron jobs fits the moment.

### Gaps
- No Reddit threads surfaced directly in searches; Reddit sentiment is unverified.
- Did not fetch the HN thread itself; comment-level detail is from mirrors.

## Q4. Indie / open-source "calm" digest tools

### Takeaway
No established indie product positioned as a "calm / only what matters" dependency digest was found. Existing near-matches are DIY workflows (n8n), CLIs on cron (govulncheck, OSV-Scanner), and Vulert (per-app email alerts, not calm-positioned).

### Cited Findings
- n8n digest templates (#23649 email urgent/weekly; #18934 weekly Slack OSV ranking with OpenAI). — [n8n 23649](https://n8n.io/workflows/23649-triage-github-dependabot-and-secret-scanning-alerts-with-email-digests/); [n8n 18934](https://n8n.io/workflows/18934-rank-and-triage-dependency-risk-with-github-osv-slack-npm-pypi-and-openai/)
- Valsorda's recipe (scheduled govulncheck action) is essentially a self-built calm digest for Go. — [words.filippo.io](https://words.filippo.io/dependabot/)
- Vulert: $15/app/mo, email alerts, grouped fixes. — [vulert.com](https://vulert.com/)
- Endor's free AURI: local, no account, agent-oriented scanning (not a digest). — [Endor pricing](https://endorlabs.com/pricing)

### Inferences
- The space is open for positioning but the raw capability (OSV API + reachability) is commoditizing. Differentiation would have to be judgement and tone: dev-dep vs prod, reachable vs not, fix-available vs not, KEV/EPSS, and an explicit "nothing to do" week.

### Gaps
- No systematic search of GitHub topics, Product Hunt, or Show HN for small 2025–2026 launches; there may be indie tools missed.

## Q5. Market gaps / underserved users

### Takeaway
Solo devs and small teams with many small repos (side projects, client sites) are underserved: free tiers strip noise reduction, paid tiers price per seat with minimums, GitHub's digest is capped at 10 repos and is a raw list, and reachability is Enterprise-only at GitHub for now.

### Cited Findings
- Socket free: no reachability, no Slack; Team needs 5 seats min. — [Socket pricing](https://www.socket.dev/pricing)
- GitHub reachability: Enterprise Cloud only, JS/TS, preview. — [GitHub changelog](https://github.blog/changelog/2026-10-28-prioritize-dependabot-alerts-with-reachability-analysis/)
- GitHub digest: max 10 repositories. — [GitHub docs](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/configure-dependabot-notifications)
- Dependabot custom auto-triage rules free only on public repos; private needs paid Code Security. — [GitHub blog](https://github.blog/news-insights/product-news/introducing-auto-triage-rules-for-dependabot)
- Dependabot now pauses alerts on inactive repos (Dec 2026) — GitHub is moving toward less noise itself. — [GitHub changelog](https://blog.github.com/changelog/?label=dependabot)
- Aikido free: 2 users / ~10 repos; paid starts ~$350/mo. — [G2](https://www.g2.com/products/aikido-security/pricing)
- Roundups agree no single tool covers CVEs, malicious packages, and licenses well; Dependabot is the default free baseline. — [cybersecuritynews](https://cybersecuritynews.com/best-sca-tools/)

### Inferences
- Plausible wedge: "one weekly email across all your repos (no 10-repo cap), private repos included, prod-only, reachable-or-KEV only, says 'nothing to do' most weeks", priced flat per user (not per seat with minimums) or free for a few repos.
- Main risk: GitHub could close the gap (reachability GA for free/public, smarter digest). Defensibility would rest on cross-platform input (GitLab, lockfile upload, non-GitHub), tone/judgement, and not needing GitHub Enterprise.

### Gaps
- No quantitative data on how many solo devs pay for SCA or willingness to pay.
- Gartner/Forrester public mentions not found in this session.
