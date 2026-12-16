# Dependency vulnerability prioritization and alert-fatigue reduction (as of Dec 2026)

Note on sources: Most noise-reduction numbers come from vendors that sell the technique. Independent numbers exist mainly for reachability (academic Maven study, TU Delft report) and for runtime context (Datadog, which is also a vendor). The research ran on 2026-12-16. Some pages carried 2026 dates. Treat every vendor percentage as a ceiling, not a typical result.

## 1. Reachability analysis (function-level vs package-level)

### Takeaway
Function-level reachability builds a call graph from the app's entry points to the vulnerable function named in the advisory. Vendors claim it removes 60–98% of alerts. The best independent study (Maven, 2023) found that fewer than 1% of packages had a reachable call path, against far more flagged at package level. For a solo developer, the free path is govulncheck for Go. OSV-Scanner runs govulncheck for Go and has experimental Rust support. Most other ecosystems need a commercial tool. Static reachability has known false negatives with reflection and dynamic languages.

### Cited Findings
**How it works**
- Endor Labs builds a call graph from entry points and checks for a path to the vulnerable function. It offers dependency-level, function-level and container-level reachability, plus static, dynamic and runtime modes. Its listed languages include Go, Java, JS/TS, Kotlin, .NET, PHP, Python, Ruby, Rust, Scala, Swift/ObjC and C/C++ — [Endor Labs, "How to use reachability to reduce vulnerability alerts"](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- govulncheck "only surfaces vulnerabilities that actually affect you, based on which functions in your code are transitively calling vulnerable functions." This works because the Go Security team reviews every entry in the Go vuln DB for "package and symbol information" — [Go docs, Vulnerability Management](https://go.dev/doc/security/vuln/)
- OSV-Scanner runs call analysis for only some languages. Go is on by default and uses govulncheck, which needs the Go toolchain on PATH. Rust is experimental: it compiles the project and reads DWARF debug info, which also runs dependency build scripts. Call analysis works only when the advisory lists vulnerable symbols — [OSV-Scanner usage docs](https://google.github.io/osv-scanner/usage/); [OSV-Scanner GitHub](https://github.com/google/osv-scanner)
- One third-party blog says OSV-Scanner v2.2.2 added JAR reachability. The official docs do not confirm this — [OneUptime blog, 2026-07-23](https://oneuptime.com/blog/post/2026-07-23-osv-scanner-call-analysis/view)
- Socket offers three tiers. Precomputed reachability uses only the dependency graph and removes about 60% of CVEs. Module or dependency reachability filters out 25–35% of transitive deps as unused, about 35% fewer alerts. Tier 1, full application analysis from the Coana acquisition, removes about 80%, and over 90% in some ecosystems — [Socket blog: precomputed reachability](https://socket.dev/blog/announcing-precomputed-reachability-analysis-in-socket); [Socket blog: Tier 1 reachability](https://socket.dev/blog/introducing-tier-1-reachability); [Socket: module reachability (Apr 2025)](https://socket.dev/blog/introducing-module-reachability); [Socket docs](https://docs.socket.dev/docs/reachability-analysis)
- Socket warns that precomputed mode can wrongly mark a vuln unreachable when code loads a "phantom" dependency that is not in the manifest — [Socket docs, Precomputed Reachability](https://docs.socket.dev/docs/precomputed-reachability)
- Semgrep Supply Chain announced dataflow reachability for 10 languages in Dec 2024 and claims "as much as 98%" less false-positive noise. Later material says 11 or 12 languages. Its Endor comparison page says 7 languages for direct dependencies. For some languages it does only version matching — [Semgrep blog, 2024](https://semgrep.dev/blog/2024/semgrep-supply-chain-announces-dataflow-reachability-support-for-10-languages); [Semgrep docs, feature support](https://docs.semgrep.dev/semgrep-supply-chain/sca-feature-support); [Semgrep reachability whitepaper (12/2025)](https://semgrep.dev/assets/content/whitepapers/semgrep-reachabilityanalysis-whitepaper-1225.pdf)

**Vendor noise-reduction claims**
- Endor Labs: 90.5% of vulns are unreachable at function level, with about 92% average noise reduction. Reachability plus EPSS gives about 98% reduction, so about 2% of findings remain. Endor's example funnel is 1,000 raw findings, about 100 after reachability and about 20 after EPSS. Endor also says 4 of 5 reachable flaws have EPSS ≤1%, 95% of OSS vulns are in transitive deps, and 88% of imported code is unused. Endor gives no dataset or year for these figures — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- Endor Labs State of Dependency Management 2024: fewer than 9.5% of vulns were reachable at function level across 7 languages (Java, Python, Rust, Go, C#/.NET, Kotlin, Scala) — reported via [CSO Online (Chris Hughes)](https://www.csoonline.com/article/3596697/kicking-dependency-why-cybersecurity-needs-a-better-model-for-handling-oss-vulnerabilities.html) and [TechRepublic](https://www.techrepublic.com/article/dependency-vulnerabilities-report-endor-labs/). The 2025 edition is about AI-suggested deps: only 1 in 5 AI-recommended dependency versions was safe — [Endor Labs 2025 report](https://www.endorlabs.com/research-report/state-of-dependency-management-2025)
- Semgrep cites the Doyensec SCA benchmark: Dependabot gave 97 false positives, Snyk 77, and Semgrep "all but two." This is a vendor summary of a vendor-commissioned benchmark — [Semgrep](https://try.semgrep.dev/supply-chain/); [Doyensec SCA Benchmark PDF](https://www.doyensec.com/resources/Doyensec_Software_Composition_Analysis_Benchmark.pdf)

**Independent / academic**
- The Maven study ("On the Effect of Transitivity and Granularity on Vulnerability Propagation in the Maven Ecosystem", 2023) built whole-program call graphs over full transitive dependency sets. It found that fewer than 1% of packages had a reachable call path to vulnerable code, "far lower than that of a naive dependency-based analysis." Its call graphs favor soundness, so spurious edges can cause false positives. It does not model control flow — [arXiv 2301.07972](https://arxiv.org/pdf/2301.07972)
- A TU Delft report on 4,071 repos found that function-level analysis removed 85% of package-level recommendations as false positives. The authors say more data is needed — [TU Delft repository](https://repository.tudelft.nl/file/File_237bb123-c125-4e79-b703-eb88100d7a7e)
- A 2021 SCITEPRESS paper found that 20% of dependencies in its sample were false positives when it checked for use of the vulnerable functions — [SCITEPRESS 2021](https://www.scitepress.org/Papers/2021/105482/105482.pdf)
- OX Security cites a 2025 study: a 92.0% false-positive rate in downstream scanners across 2,414 repos, mainly from unreachable code. The primary paper was not verified — [OX Security](https://www.ox.security/academy/code-security/reachability-analysis-eliminating-vulnerability-backlogs/)

**Critiques**
- Static call graphs miss reflection and dynamic dispatch. Sonatype's docs say Java analysis "does not track reflective calls" and cannot guarantee zero false negatives. In JS, unresolved calls are reported as not reachable — [Sonatype reachability technical overview](https://help.sonatype.com/en/reachability-analysis-technical-overview.html)
- Highly dynamic frameworks such as Spring and Rails give incomplete call graphs, which cause false negatives. Dynamic (runtime-instrumentation) reachability misses paths that tests do not cover — [arXiv 1909.00973, "The Dynamics of Software Composition Analysis"](https://arxiv.org/pdf/1909.00973)
- A 2026 thesis measured lower recall for dynamically invoked functions in Spring Boot apps (only the abstract was seen) — [DiVA thesis](https://www.diva-portal.org/smash/get/diva2:2069186/FULLTEXT01.pdf)
- Over-approximation causes false positives, and under-approximation causes false negatives that hide exploitable bugs. Socket advises buyers to test reflection and dynamic property-write cases — [Socket: how to evaluate an SCA with reachability](https://socket.dev/blog/how-to-evaluate-an-sca-with-reachability)

### Inferences
- Package-level reachability ("is this dependency imported or used at all?") is cheap and language-agnostic. It removes roughly a third of alerts (Socket figures). Function-level reachability removes most of the rest, but only where advisories carry symbol data and a call-graph engine exists for the language.
- Free and solid today: Go, through govulncheck or OSV-Scanner. Everything else is commercial or experimental. A solo-dev digest could treat "reachable" as a strong signal where it is available and otherwise use "package imported + prod scope."
- The "unreachable" label should read as "probably fine," not "safe." A digest that hides unreachable items should still list them in the "rest are fine" bucket with the reason.

### Gaps
- Snyk's current reachability language list and noise numbers were not found in primary sources.
- No independent benchmark of npm/Python function-level reachability accuracy (precision and recall) was found.
- The 2024 Endor report figure comes from press coverage. The PDF was not fetched.

## 2. EPSS (v4), CISA KEV, CVSS 4.0

### Takeaway
EPSS v4 (released 17 Mar 2025) gives a daily 30-day exploitation probability per CVE. Tools use it as a second filter after reachability, or as a threshold. The model gives no official universal threshold, and the threshold-to-effort curve changed between v3 and v4. KEV is a short, high-precision list: about 1,484 entries at the end of 2025, with 245 added in 2025. That makes it a good "act now" trigger but a poor full filter. CVSS 4.0 adoption is partial: about 26–39% of 2025 CVEs had a v4 vector. Threat and environmental metrics are rarely filled in.

### Cited Findings
- FIRST released EPSS v4 on 17 Mar 2025. The model lead says that at matched coverage, effort falls from about 50.7% under CVSS to about 6% under EPSS. v4 has improved data ingestion and long-term support from Empirical Security — [Empirical Security, "Introducing EPSS v4"](https://empiricalsecurity.com/research/introducing-epss-version-4)
- A vendor blog says v4 extended exploitation monitoring to more than 10k vulns per month, used the top 22 CWEs, and added EDR and malware telemetry. FIRST did not confirm this — [Xygeni](https://xygeni.io/?p=46755)
- The v3 and v4 threshold-to-effort relationships cross near an EPSS probability of 2.5%. The change came from new underlying data, mainly added malware activity. The article recommends no threshold — [Empirical Security, "EPSS: Effort vs Coverage" (Mar 2025)](https://research.empiricalsecurity.com/research/epss-effort-vs-coverage)
- Endor: 4 of 5 reachable flaws have EPSS ≤1%. Reachability plus EPSS gives about 98% noise reduction — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- J.P. Morgan "Patchmageddon": 1.5–2.0% of reported vulns are exploited each year. 48,185 CVEs were published in 2025, 20.6% more than the 39,962 in 2024 (Jerry Gamblin, as cited by Endor) — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- Critique: SEI/CERT says EPSS "cannot replace" vulnerability analysis and should not be used alone (v2-era) — [SEI blog, "Probably Don't Rely on EPSS Yet"](https://sei.cmu.edu/blog/probably-dont-rely-on-epss-yet/)
- Critique: EPSS is an ML model. Most FIRST SIG members and the public cannot see its code and data — [Sophos, Prioritizing patching part 2](https://www.sophos.com/en-us/blog/prioritizing-patching-a-deep-dive-into-frameworks-and-tools-part-2-alternative-frameworks)
- Critique: neither EPSS nor CVSS is validated against actual exploitation attempts. EPSS scores are often low or missing when high-severity vulns enter KEV — [arXiv 2606.03453 (FORGE, 2026)](https://arxiv.org/pdf/2606.03453)
- KEV: 245 entries were added in 2025, a 20% increase, for about 1,484 total at year-end. 94 of the 2025 additions were disclosed in 2024 or earlier. 24 were marked ransomware-linked — [SecurityWeek](https://www.securityweek.com/cisa-kev-catalog-expanded-20-in-2025-topping-1480-entries/); [Cyble](https://cyble.com/blog/cisa-kev-2025-exploited-vulnerabilities-growth/); [CISA KEV](https://cisa.gov/kev)
- KEV includes some OSS and supply-chain items, for example the tj-actions GitHub Action compromise in Mar 2025. No open-source count is published — [CISA KEV catalog](https://www.cisa.gov/known-exploited-vulnerabilities-catalog?page=0)
- CVSS 4.0: GitHub advisories have supported v4 since Sep 2024 — [GitHub changelog 2024-09-13](https://github.blog/changelog/2024-09-13-github-security-advisories-support-cvss-4-0)
- About 26% of 43,002 CVEs published in 2025 had v4 enrichment. NVD and CISA ADP rarely publish v4 — [VulnCheck](https://www.vulncheck.com/blog/cvss-severity). This conflicts with about 39% of 28,512 NVD CVEs from Jan–Sep 2025 having a 4.0 vector. That source also estimates that fewer than 8% have complete Threat and Environmental groups, but gives no source for this — [Safeguard.sh](https://safeguard.sh/resources/blog/cvss-4-0-scoring-adoption-review)
- The CVSS v4 Threat group, which captures exploit maturity, is optional — [Malwarebytes, Nov 2025](https://www.malwarebytes.com/blog/news/2025/11/how-cvss-v4-0-works-characterizing-and-scoring-vulnerabilities)
- Datadog: only 18% of CVSS-critical vulns stay critical after runtime context is added (prod, internet exposure, exploit availability). In one example, a filter for prod, exploit available and exposed cut criticals by more than 92% — [Datadog State of DevSecOps 2025](https://www.datadoghq.com/state-of-devsecops-2025/); [Help Net Security](https://www.helpnetsecurity.com/2025/04/28/datadog-state-of-devsecops-2025/). The 2026 report repeats the 18% figure — [Datadog press release, Feb 2026](https://www.datadoghq.com/newsroom/press-releases/datadog-state-of-devsecops-report-2026/)

### Inferences
- A simple, defensible rule: in KEV → act. EPSS above a chosen cutoff → act, if the package is also used or reachable. Everything else → fine. The cutoff (e.g. 1%, 10%) is a judgement call because FIRST/Empirical recommend none and the curve moved in v4. 
- CVSS severity alone is the noisiest signal. CVSS 4.0's threat/environmental fields are too sparsely populated to rely on in 2026.
- EPSS lags new CVEs and can be low when KEV adds an item, so KEV must override EPSS.

### Gaps
- The FIRST EPSS user-guide page returned 404. No official threshold guidance was retrieved, and the "current version" beyond v4 was not confirmed (no v5 found).
- Effort and coverage percentages at specific EPSS thresholds are only in charts that were not extracted.

## 3. SSVC (Track / Track* / Attend / Act)

### Takeaway
SSVC is a decision tree, not a score. CISA's tree takes 5 inputs and outputs Track, Track*, Attend or Act. Its real reach into tooling is through CISA Vulnrichment. That program publishes 3 of the inputs (Exploitation, Automatable, Technical Impact) into CVE records, which any tool can read for free. No mainstream dev SCA tool was found that outputs SSVC decisions. The tree maps naturally to a 2-bucket digest: Act/Attend → "needs action", Track/Track* → "fine".

### Cited Findings
- CISA's tree outputs Track, Track*, Attend or Act from Exploitation status, Technical impact, Automatable, Mission prevalence and Public well-being impact. It was built with SEI in 2020 for US government and critical infrastructure — [CISA SSVC](https://cisa.gov/ssvc); [CISA SSVC guide PDF](https://us-cert.gov/sites/default/files/publications/cisa-ssvc-guide%20508c.pdf)
- The CISA SSVC Calculator exports PDF or JSON — [CISA SSVC Calculator](https://cisa.gov/ssvc-calculator)
- Vulnrichment: CISA acts as a CVE ADP and adds the SSVC decision points Exploitation (none/PoC/active), Automatable (yes/no) and Technical Impact (partial/total) to CVE records. If a CNA later supplies that data, CISA drops its own — [cisagov/vulnrichment](https://github.com/cisagov/vulnrichment); [CISA, Unlocking Vulnrichment](https://cisa.gov/news-events/news/unlocking-vulnrichment-enriching-cve-data)
- Coverage claim from a competitor: VulnCheck has SSVC coverage for 244,866 CVEs, against 64,142 for CISA Vulnrichment (date unclear) — [VulnCheck, Automating SSVC](https://www.vulncheck.com/blog/automating-ssvc)
- Libraries exist: CERTCC/SSVC (official, with CISA decision points as experimental), PyPI `ssvc`/`certcc-ssvc`, npm `ssvc` (TypeScript, plugin-based, CISA methodology included) and CPAN SSVC.pm (Aug 2026) — [CERTCC/SSVC](https://redirect.github.com/CERTCC/SSVC); [npm ssvc](https://npmjs.com/package/ssvc); [PyPI certcc-ssvc](https://pypi.org/project/certcc-ssvc/2025.9.141724/); [SSVC.pm](https://blogs.perl.org/users/giuseppe_di_terlizzi/2026/08/ssvcpm-stakeholder-specific-vulnerability-categorization-on-cpan.html)
- SEI blogs describe the move toward tooling that makes SSVC adoption practical (custom decision models) — [SEI, From Concept to Practice](https://www.sei.cmu.edu/blog/from-concept-to-practice-how-ssvc-has-evolved-to-make-adoption-possible/); [SEI, What's new in SSVC](https://www.sei.cmu.edu/blog/whats-new-in-ssvc-build-explore-and-evolve-your-decision-models/)
- ServiceNow discusses SSVC attributes in enterprise vuln response, which shows enterprise IT/VM use rather than dev SCA use — [ServiceNow community](https://www.servicenow.com/community/secops-articles/beyond-cvss-how-cisa-s-ssvc-attributes-are-changing/ta-p/3599636)

### Inferences
- A solo dev can build a simplified SSVC. Take Exploitation from Vulnrichment or KEV. Take Automatable from Vulnrichment. Replace "mission prevalence" with "is it reachable or used in prod?" The output is act/ignore. This is more explainable than an EPSS cutoff because each decision has a readable reason.
- Mission and well-being inputs do not fit a solo dev, so collapse them to a constant.

### Gaps
- No evidence was found of Dependabot, Snyk, Socket, Endor or Semgrep showing SSVC decisions to developers.
- The current Vulnrichment coverage percentage for OSS-package CVEs (GHSA-only advisories often have no CVE) is unknown.

## 4. VEX (OpenVEX, CSAF VEX, CycloneDX VEX)

### Takeaway
VEX is a machine-readable statement such as "product X is not_affected by CVE Y, because the vulnerable code is not present or not reachable." Scanners (Trivy, Grype, Docker Scout) take a VEX file and suppress matched findings. VEX producers are mainly vendors of images and libraries (Docker Hardened Images, Chainguard, HeroDevs) and tools such as vexctl. For a solo dev, VEX matters mostly as an output format to record "fine, and why." It seldom arrives as input for app dependencies.

### Cited Findings
- Grype and Trivy both ingest OpenVEX (`grype <img> --vex file`, `trivy image <img> --vex file`). vexctl generates OpenVEX documents — [OpenSSF, OpenVEX and OSS scanners](https://openssf.org/?p=4293); [Chainguard: Grype supports OpenVEX](https://www.chainguard.dev/unchained/vexed-then-grype-about-it-chainguard-and-anchore-announce-grype-supports-openvex)
- Trivy needs a PURL as the product ID. OpenVEX works on all Trivy targets, but CycloneDX VEX does not. `--show-suppressed` lists what VEX filtered. `trivy vex repo download` fetches VEX repositories such as VEX Hub — [Trivy VEX docs](https://trivy.dev/docs/v0.53/supply-chain/vex/); [Trivy VEX repo](https://trivy.dev/docs/dev/supply-chain/vex/repo/); [Aqua, VEX Hub](https://www.aquasec.com/blog/introducing-vex-hub-unified-repository-for-vex-statements/)
- Aqua separates VEX (an exchangeable, justified statement) from `.trivyignore`, which is a local subjective suppression — [Trivy VEX docs v0.52](https://trivy.dev/docs/v0.52/supply-chain/vex)
- Grype and Docker Scout suppress VEX-matched CVEs but do not show the justification code. One practitioner went from 70 CVEs to 0 with a VEX workflow — [DEV: VEX suppression workflow with Trivy](https://dev.to/darkedges/from-70-cves-to-0-a-hands-on-vex-suppression-workflow-with-trivy-and-a-path-to-wiz-5gb6); [DEV follow-up](https://dev.to/darkedges/vex-demo-update-adding-docker-scout-attestations-and-three-new-gotchas-dk)
- Docker Hardened Images ship VEX statements — [Docker docs, DHI VEX walkthrough](https://docs.docker.com/guides/dhi-vex-walkthrough/)
- HeroDevs recommends pinning scanner versions because VEX behavior changes across releases — [HeroDevs VEX scanner workflows](https://docs.herodevs.com/guide/vex/scanners)

### Inferences
- A digest could write its "rest are fine" decisions as OpenVEX with justifications (e.g. `vulnerable_code_not_in_execute_path` for unreachable, `vulnerable_code_not_present`). It would then be compatible with Trivy and Grype at no extra cost. This is optional: YAGNI unless users run those scanners.

### Gaps
- Not verified from a source: whether govulncheck or OSV-Scanner emit OpenVEX in 2026. govulncheck is believed to have an `-format openvex` option, but this was not confirmed in this research.
- No data was found on how many OSS packages publish VEX.

## 5. Other signals (dev vs prod, direct vs transitive, fix availability, malicious packages, Dependabot rules)

### Takeaway
The cheapest high-yield filters are dependency scope (dev-only) and fix availability. GitHub ships a preset that auto-dismisses low-impact alerts in npm dev-only dependencies. It is on by default for public repos. Malicious packages are a separate and growing category that should always be "act." Sonatype counted 454,648 new malicious packages in 2025.

### Cited Findings
- Dependabot preset "Dismiss low impact issues for development-scoped dependencies" auto-dismisses certain vulns in npm dev-only deps. It is on by default for public repos and opt-in for private repos. Dismissed alerts reopen when the metadata changes, for example when the dep moves to prod scope. Rules run before notifications are sent, so they cut notification noise — [GitHub docs, Dependabot auto-triage rules](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-auto-triage-rules); [Prioritize with preset rules](https://docs.github.com/en/enterprise-server@3.18/code-security/how-tos/secure-your-supply-chain/manage-your-dependency-security/prioritize-with-preset-rules)
- Custom auto-triage rules (dismiss or reopen by severity, package name, CWE, etc.) need org-owned repos with GitHub Code Security — [GitHub docs](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-auto-triage-rules)
- Datadog's runtime factors (running in prod, internet-exposed, exploit available) cut CVSS-critical vulns to 18%. The average high/critical count per service rose from 11.9 (2024) to 13.5 (2025). Datadog's algorithm cut the per-app average from 12.2 to 7.5 — [Datadog press release 2025](https://www.datadoghq.com/newsroom/press-releases/datadog-state-of-devops-2025/); [Datadog report](https://www.datadoghq.com/state-of-devsecops-2025/)
- Datadog 2026: 87% of organizations run at least one known exploitable vuln in deployed services, which affects 40% of services — [Datadog 2026 press release](https://www.datadoghq.com/newsroom/press-releases/datadog-state-of-devsecops-report-2026/) (figure as cited by [Endor](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts))
- Transitive: 95% of OSS vulns are in transitive deps (Endor) — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- Fixing is costly: Endor reports that about three-quarters of dependency vulnerability patches lead to breakages (2024 report) — [TechRepublic](https://www.techrepublic.com/article/dependency-vulnerabilities-report-endor-labs/)
- Developers spend about 3.5 hours/week manually reviewing scan findings (IDC, via Endor) — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- Malicious packages: Sonatype 2026 report (covering 2025) found 454,648 new malicious packages, over 1.233M cumulative. About 89% of 2025's packages were logged in Q4 from one automated campaign. More than 800 Lazarus-linked packages were found, 97% on npm — [Sonatype SSSC 2026, Open Source Malware](https://sonatype.com/state-of-the-software-supply-chain/2026/open-source-malware); [Infosecurity Magazine](https://www.infosecurity-magazine.com/news/454000-malicious-open-source/)
- Q2 2025: the malware index reached 845K packages, with data exfiltration the leading threat. Q3 2025 had 140% more open source malware — [Sonatype Q2 2025](https://sonatype.com/press-releases/q2-2025-open-source-malware-index); [Sonatype Q3 2025](https://sonatype.com/press-releases/open-source-malware-index-q3-2025)

### Inferences
- Suggested order of signals for a calm digest:
  1. Malicious package or KEV → always act.
  2. Dev-only dependency → fine, unless malicious.
  3. Reachable (where supported) or imported in prod → candidate.
  4. Candidate with fix available and (EPSS above the cutoff, or Vulnrichment Exploitation = PoC/active) → act.
  5. Everything else → fine, with a reason.
- "No fix available" should not mean "fine." It should be a third state ("watch") or fold into "fine, nothing to do yet."

### Gaps
- Package age and maintainer signals (OpenSSF Scorecard, Socket's supply-chain risk scores): no quantitative noise or efficacy data was found in this research.
- No Sonatype data was found on the share of vulnerable deps with a fix available (2025/2026).

## 6. Industry data: what % of vulns are actually exploitable/reachable

### Takeaway
Every source agrees that only a small part of flagged vulns matter. The figures are about 2–10% reachable or actionable (vendor), fewer than 1% of packages with a reachable path (Maven academic study), 18% of criticals still critical after runtime context (Datadog), and 1.5–2% of CVEs exploited per year (J.P. Morgan).

### Cited Findings
- Fewer than 9.5% of vulns are reachable at function level (Endor 2024, 7 languages) — [CSO Online](https://www.csoonline.com/article/3596697/kicking-dependency-why-cybersecurity-needs-a-better-model-for-handling-oss-vulnerabilities.html)
- 90.5% are unreachable, and about 2% remain after reachability plus EPSS (Endor) — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts)
- Fewer than 1% of Maven packages have a reachable call path to vulnerable dependency code (academic, 2023) — [arXiv 2301.07972](https://arxiv.org/pdf/2301.07972)
- Function-level analysis removes 85% of package-level findings (TU Delft, 4,071 repos) — [TU Delft](https://repository.tudelft.nl/file/File_237bb123-c125-4e79-b703-eb88100d7a7e)
- 18% of CVSS-critical vulns stay critical (Datadog 2025 and 2026) — [Datadog](https://www.datadoghq.com/state-of-devsecops-2025/)
- 1.5–2.0% of reported vulns are exploited annually (J.P. Morgan via Endor). KEV holds about 1,484 entries against about 48k CVEs published in 2025 alone — [Endor Labs](https://www.endorlabs.com/learn/how-to-use-reachability-to-reduce-vulnerability-alerts); [SecurityWeek](https://www.securityweek.com/cisa-kev-catalog-expanded-20-in-2025-topping-1480-entries/)
- Socket: about 60% unreachable from the dependency graph alone, about 80% with full analysis — [Socket](https://socket.dev/blog/announcing-precomputed-reachability-analysis-in-socket)

### Inferences
- A digest that says "N need action" should expect N to be roughly 2–10% of raw scanner output, when it can use reachability plus an exploit signal. With only scope, KEV and EPSS (no reachability), expect a larger share.

### Gaps
- No Cyentia report specific to dependency vulns was retrieved. Snyk's State of Open Source Security numbers were not retrieved.

## 7. Common critiques (summary)

### Takeaway
Each filter trades noise for risk of a miss. Reachability gives false negatives with reflection and dynamic code. EPSS is opaque, lags, and has no official threshold. KEV is precise but small and focused on enterprise products. CVSS measures severity, not risk. SSVC has little tooling in dev workflows. VEX depends on publishers and is hard to audit. Dev-scope dismissal assumes that build-time compromise is harmless.

### Cited Findings
- Reachability false negatives (reflection, dynamic frameworks, unresolved calls are marked not reachable) — [Sonatype docs](https://help.sonatype.com/en/reachability-analysis-technical-overview.html); [arXiv 1909.00973](https://arxiv.org/pdf/1909.00973)
- Reachability needs symbol-level advisory data. Without it, there is no result, which is not the same as "not called" — [OSV-Scanner docs](https://google.github.io/osv-scanner/usage/)
- EPSS is opaque, should not be used alone, is not validated against exploitation attempts, and is often low when a CVE enters KEV — [Sophos](https://www.sophos.com/en-us/blog/prioritizing-patching-a-deep-dive-into-frameworks-and-tools-part-2-alternative-frameworks); [SEI](https://sei.cmu.edu/blog/probably-dont-rely-on-epss-yet/); [arXiv 2606.03453](https://arxiv.org/pdf/2606.03453)
- EPSS threshold semantics shifted with v4 — [Empirical Security](https://research.empiricalsecurity.com/research/epss-effort-vs-coverage)
- CVSS measures technical severity, not risk or exploitation (CVSS's own docs, cited in) — [Empirical Security](https://research.empiricalsecurity.com/research/epss-effort-vs-coverage)
- CISA added ransomware flags to 59 KEV entries in 2025 without public notification, so KEV metadata changes silently — [SecurityWeek](https://www.securityweek.com/questions-raised-over-cisas-silent-ransomware-updates-in-kev-catalog/)
- VEX suppression in Grype and Docker Scout hides the justification, which hurts auditability — [DEV](https://dev.to/darkedges/from-70-cves-to-0-a-hands-on-vex-suppression-workflow-with-trivy-and-a-path-to-wiz-5gb6)

### Inferences
- Recent supply-chain attacks (tj-actions, npm worm campaigns) run in CI and dev tooling. So "dev-only → fine" should never apply to malicious-package alerts. This is consistent with GitHub's preset, which dismisses only "low impact" vulns.

### Gaps
- No independent head-to-head study of EPSS vs SSVC vs reachability on the same OSS dataset was found.
