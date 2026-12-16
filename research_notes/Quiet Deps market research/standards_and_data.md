# Standards and Public Data Sources for Dependency Vulnerability Scanning (as of Dec 2026)

Research date: 2026-12-16. Items marked "UNVERIFIED" came from prior knowledge or secondary sources and need a check against the primary source.

## OSV schema and OSV.dev API

### Takeaway
OSV is the default data layer for a small tool. Schema is at v1.9.x (v1.9.3, 30 Nov 2026). OSV.dev has a free, unauthenticated API with no stated rate limit, plus full bulk dumps in GCS. Use `querybatch` to get IDs, then `GET /v1/vulns/{id}` (or the bulk zip) for full records.

### Cited Findings
- Schema release history (newest first): v1.9.3 (30 Nov) added Raspberry Pi OS, BellSoft Liberica JDK, NIK ecosystems, GRADLE prefix, and identifier charset validation for id/aliases/upstream/related. v1.9.2 (13 Oct) docs only. v1.9.1 (24 Sep) Echo language suffixes, RHLW prefix. v1.9.0 (06 Aug) Homebrew and WordPress ecosystems, wildcard package name `*`. v1.8.0 (09 Jul) Azure Linux, TuxCare, vcpkg ecosystems, and a **severity source field**. v1.7.5 (27 Jan) opam, FreeBSD, DHI, CleanStart. v1.7.0 added the **`upstream` field** and the Kubernetes ecosystem. The releases page shows day/month only. The year mapping (1.7.5 to 1.9.3 = 2026) is inferred from order and from a secondary source that dates 1.9.2 to 13 Oct 2026 — [ossf/osv-schema releases](https://github.com/ossf/osv-schema/releases); [Socket glossary](https://socket.dev/glossary/osv.md)
- Schema v1.6.3 added Malicious Packages and the `MAL` ID prefix — [ossf/osv-schema releases](https://redirect.github.com/ossf/osv-schema/releases)
- Ubuntu publishes OSV records with `"schema_version": "1.7.0"`, so producers lag the latest schema version — [Ubuntu OSV data](https://documentation.ubuntu.com/security/security-updates/osv/)
- API endpoints: `POST /v1/query`, `POST /v1/querybatch`, `GET /v1/vulns/{id}`. Experimental: `POST /v1experimental/determineversion` (C/C++), `GET /v1experimental/importfindings`, `POST /v1experimental/ubuntu/binary-to-source` — [OSV API docs](https://google.github.io/osv.dev/api/)
- Rate limits: "Currently there are no limits on the API." Response size cap is 32 MiB on HTTP/1.1 and none on HTTP/2. HTTP/2 is recommended for large responses — [OSV API docs](https://google.github.io/osv.dev/api/); [OSV FAQ](https://google.github.io/osv.dev/faq)
- `querybatch` returns **only vulnerability IDs and `modified`**. Results are in input order. Pagination starts when one query returns >1,000 vulns or the batch returns >3,000 in total, and only those queries get `next_page_token`. Each query item takes `version` or a versioned purl, not both (both = 400). The page gives no explicit max batch size — [OSV querybatch docs](https://google.github.io/osv.dev/post-v1-querybatch/)
- Freshness target: "Data sources no more than 15 minutes stale, 99.5% of the time" — [OSV FAQ](https://google.github.io/osv.dev/faq)
- Bulk data: `gs://osv-vulnerabilities/all.zip` (all ecosystems, includes withdrawn), per-ecosystem `<ECOSYSTEM>/all.zip`, also over HTTPS (e.g. `https://storage.googleapis.com/osv-vulnerabilities/PyPI/all.zip`). `modified_id.csv` (top-level and per-ecosystem) lists `<iso modified date>,<ecosystem_dir>/<id>`, newest first, so you can stream until you reach your last sync point. `ecosystems.txt` lists ecosystems. OSV.dev "has stopped exporting entries for ecosystems with prefixes" — [OSV data page](https://google.github.io/osv.dev/data/)
- Aggregated sources and licenses: GitHub Advisory DB (CC-BY 4.0), PyPI Advisory DB (CC-BY 4.0), Go Vuln DB (CC-BY 4.0), RustSec (CC0 1.0), OSS-Fuzz (CC-BY 4.0), OpenSSF Malicious Packages (Apache 2.0), PSF (CC-BY 4.0), Haskell (CC0), R Consortium (Apache 2.0), Erlang EEF CNA (CC-BY 4.0), Julia (CC-BY 4.0), Gradle (Apache 2.0), Ubuntu (CC-BY-SA 4.0), Red Hat (CC-BY 4.0), SUSE (CC-BY 4.0), Bitnami (Apache 2.0), Curl (MIT), Drupal (MIT), **Chainguard/Wolfi (CC-BY-NC-ND 4.0 / Chainguard License for Commercial Scanners)**, and others. Converted by the OSV team: Debian (CC-BY 4.0), Alpine SecDB (CC-BY-SA 4.0), **NVD and CVEListV5 CVEs for OSS (CC-BY 4.0)** — [OSV data page](https://google.github.io/osv.dev/data/)
- Ecosystems covered include npm, PyPI, Go, crates.io, Maven, NuGet, Packagist, RubyGems, Hex, Pub, GitHub Actions, SwiftURL, Git, Linux kernel, Debian, Alpine, Ubuntu, and more — [OSV data page](https://google.github.io/osv.dev/data/)

### Inferences
- Minimal digest flow: parse lockfile, then `querybatch` (purl or name+ecosystem+version), then dedupe IDs, then fetch full records via `/v1/vulns/{id}` with a local cache keyed on `modified`. Or mirror per-ecosystem `all.zip` and sync incrementally with `modified_id.csv`. Offline mode avoids API dependence.
- Licenses are mostly permissive or attribution-only (CC-BY 4.0 needs attribution in the product). CC-BY-SA (Ubuntu, Alpine) and CC-BY-NC-ND (Chainguard) need care if you redistribute data commercially. A language-package-only tool can exclude those sources.
- The parser must tolerate unknown fields and new ecosystems (`upstream`, severity source, wildcard `*` names were added in 2026).

### Gaps
- No primary statement of the exact year for each schema release (the page shows day/month only).
- No documented max number of queries per `querybatch`. UNVERIFIED prior knowledge: 1,000 queries per batch.
- The OSV severity `type` enum (CVSS_V2/CVSS_V3/CVSS_V4/Ubuntu) was not confirmed from the spec page. The v1.7.0 notes confirm an "Ubuntu severity type" was added.

## Package URL (purl)

### Takeaway
purl is now an international standard, **ECMA-427 1st edition (December 2025)**, maintained by Ecma TC54. It is the cross-ecosystem key that OSV, CycloneDX, SPDX, deps.dev and VEX documents all use for matching.

### Cited Findings
- ECMA-427 1st edition is dated December 2025 — [ECMA-427 PDF](https://ecma-international.org/wp-content/uploads/ECMA-427_1st_edition_december_2025.pdf); [Ecma page](https://www.ecma-international.org/publications-and-standards/standards/ecma-427/)
- It defines purl syntax `scheme:type/namespace/name@version?qualifiers#subpath` and the schema for defining types. It does not include specific type definitions (npm, pypi, maven), and it excludes version ranges (VERS) — [ECMA-427 spec (TC54)](https://ecma-tc54.github.io/ECMA-427/multipage/purl-specification.html)
- IANA's `pkg` URI scheme registration references ECMA-427 — [IANA pkg](https://www.iana.org/assignments/uri-schemes/prov/pkg)
- OSV querybatch accepts a versioned purl per query in place of name/ecosystem/version — [OSV querybatch docs](https://google.github.io/osv.dev/post-v1-querybatch/)
- deps.dev exposes purl lookup in v3alpha (`https://api.deps.dev/v3alpha/purl/...`) — [deps.dev v3alpha docs](https://docs.deps.dev/api/v3alpha/)

### Inferences
- Normalize every parsed dependency to a purl (`pkg:npm/%40scope/name@1.2.3`, `pkg:pypi/name@x`, `pkg:golang/...`, `pkg:cargo/...`). Use it as the primary key in storage, SBOM output, and VEX matching. Type-specific rules (PyPI name normalization, npm scope encoding) live in the purl-spec type definitions, not in ECMA-427 itself.

### Gaps
- Exact location and versioning of the separate type-definition registry after standardization was not checked.

## SBOM formats: CycloneDX vs SPDX

### Takeaway
**CycloneDX 1.7 (ECMA-424 2nd edition, Dec 2025)** is the most practical format to emit and accept for a security-focused small tool. It has native vulnerabilities/VEX support and purl on components. SPDX stable is **3.0.1** (3.1 was at release-candidate stage in early 2026). SPDX 2.3 is still widely produced, so accept it on input if you can.

### Cited Findings
- CycloneDX 1.7 released 21 Oct 2025, adopted as ECMA-424 2nd edition in December 2025. The 1st edition (June 2024) = CycloneDX 1.6 — [Ecma ECMA-424](https://ecma-international.org/publications-and-standards/standards/ecma-424/); [CycloneDX 1.7 news](https://cyclonedx.org/news/cyclonedx-v1.7-released); [CycloneDX history](https://cyclonedx.org/about/history/)
- SPDX 3.0.1 is the current stable release (spec published Dec 2024). The spdx.dev "specifications" page still says 3.0, which is likely stale — [SPDX 3.0.1 PDF](https://spdx.dev/wp-content/uploads/sites/31/2024/12/SPDX-3.0.1-1.pdf); [spdx-spec repo](https://github.com/spdx/spdx-spec); [spdx.dev specs](https://spdx.dev/use/specifications/)
- SPDX 3.1-RC1 was announced 26 Jan 2026. The FOSDEM Feb 2026 roadmap lists RC2 next. Scope expands to safety, services, hardware, and operations — [spdx.dev 3.1 review](https://spdx.dev/spdx-3-1-ontology-and-schema-available-for-review/); [FOSDEM 2026 slides](https://spdxai.github.io/assets/20260201-spdx31-fosdem.pdf)
- SPDX (2.2.1) is ISO/IEC 5962:2021 — [TechTarget](https://www.techtarget.com/cybersecurity/tip/SBOM-formats-explained-Guide-for-enterprises)
- CISA "2026 Minimum Elements for a Software Bill of Materials" was published 29 Jul 2026 with NSA, FBI and 15 international partners. It replaces the 2021 NTIA baseline. It adds Component Hash Algorithm, Component License, SBOM Tool Name, and SBOM Generation Context. It requires at least one machine-processable identifier per component, and it folds Access Control into Distribution and Delivery. It is non-mandatory and has no deadline — [Help Net Security](https://www.helpnetsecurity.com/2026/07/30/cisa-sbom-guidance-updated/); [CISA bulletin](https://content.govdelivery.com/accounts/USDHSCISA/bulletins/422a7eb); [cyber.gov.au](https://www.cyber.gov.au/publication/2026-minimum-elements-for-a-software-bill-of-materials-sbom); [FOSSA](https://fossa.com/blog/cisa-releases-2026-minimum-sbom-elements/)

### Inferences
- Minimal product: emit CycloneDX 1.6/1.7 JSON with purl per component, tool name, timestamp, hashes when available, and licenses. That covers the new CISA 2026 elements. Accept CycloneDX JSON and SPDX 2.3 JSON on input. SPDX 3.x input can wait until users request it (3.x tool support is thin, and 3.1 was not final at last check).

### Gaps
- Whether SPDX 3.1 reached final release by Dec 2026 is not confirmed.
- The CISA 2026 SBOM PDF itself was not read. Field details come from secondary summaries.

## VEX: OpenVEX, CSAF VEX, CycloneDX VEX, CISA minimums

### Takeaway
VEX is the way to suppress "not affected" findings. CISA's 2023 minimum requirements still define the baseline: per-statement product + vulnerability + one of four statuses, with a justification or impact statement for `not_affected` and an action statement for `affected`. A small tool should **consume** OpenVEX and CycloneDX VEX first. CSAF is heavier and vendor/enterprise oriented.

### Cited Findings
- CISA "Minimum Requirements for VEX" (April 2023) is the primary document — [CISA PDF](https://cisa.gov/sites/default/files/2023-04/minimum-requirements-for-vex-508c.pdf); [CISA alert](https://cisa.gov/news-events/alerts/2023/04/21/cisa-releases-two-sbom-documents)
- Per secondary summaries: a VEX statement must have a status. `not_affected` needs a justification or an impact statement, and `affected` needs an action statement. Four statuses are defined. CISA says the requirements are not binding policy — [Interlynk (Medium)](https://medium.com/@interlynkblog/implementing-minimum-requirements-for-vex-622f073c2f74); [TuxCare](https://tuxcare.com/blog/vex-sbom-audit-evidence/)
- CISA's June 2022 Status Justification doc is archived — [CISA archive](https://www.cisa.gov/resources-tools/resources/vulnerability-exploitability-exchange-vex-status-justification-document-june-2022); related: [When to Issue a VEX (Nov 2023)](https://www.cisa.gov/sites/default/files/2023-11/When-to-Issue-a-VEX-508c.pdf)
- OpenVEX uses justification values such as `component_not_present`, which map to the CISA justifications — [OpenVEX spec](https://github.com/openvex/spec/blob/07cfbe5c4c371c3567d8a798f06d4b1408901304/OPENVEX-SPEC.md); [Interlynk](https://medium.com/@interlynkblog/implementing-minimum-requirements-for-vex-622f073c2f74)
- CSAF 2.0 is the final OASIS Standard and was approved by ISO in May 2025. CSAF 2.1 was at Committee Specification Draft 02 (25 Feb 2026), not a final standard at last check — [CSAF 2.1 CSD02](https://docs.oasis-open.org/csaf/csaf/v2.1/csd02/csaf-v2.1-csd02.pdf); [OASIS CSAF tag](https://www.oasis-open.org/tag/csaf)
- The 2026 CISA SBOM minimum elements do not make VEX mandatory. They describe linking SBOMs to VEX/CSAF. The FDA has started to request VEX with SBOMs in some premarket submissions — [Help Net Security](https://www.helpnetsecurity.com/2026/07/30/cisa-sbom-guidance-updated/); [Dark Reading](https://darkreading.com/cybersecurity-operations/cisa-issues-fresh-sbom-guidance)

### Inferences
- Minimal VEX support: read statements `{vulnerability id, product purl, status ∈ not_affected|affected|fixed|under_investigation, justification?, impact_statement?, action_statement?, timestamp}` and apply them as filters on findings. Write OpenVEX for user "not affected" decisions. This maps 1:1 to CycloneDX `vulnerabilities[].analysis` (state/justification/response).

### Gaps
- The four status names and five justification names (component_not_present, vulnerable_code_not_present, vulnerable_code_not_in_execute_path, vulnerable_code_cannot_be_controlled_by_adversary, inline_mitigations_already_exist) come from prior knowledge of OpenVEX/CISA docs. UNVERIFIED in this session. Check the CISA PDF.
- Current OpenVEX spec version (prior knowledge: v0.2.0) was not confirmed. No 2025–2026 OpenVEX release news was found.
- No new CISA VEX guidance in 2025–2026 was found.

## CVSS 4.0 vs 3.1, NVD backlog, CVE program funding, EUVD, GCVE

### Takeaway
Do not depend on NVD for enrichment. Since 15 Apr 2026, NIST enriches only a risk-prioritized subset and relies on CNA-supplied scores. The CVE program survived the April 2025 contract scare and was reported as "fully funded" in a protected CISA budget line from March 2026, but its terms are not public. EU alternatives exist (ENISA EUVD, ENISA as CVE Root, CIRCL's GCVE). Use OSV/GHSA severities, and support both CVSS 3.1 and 4.0 vectors.

### Cited Findings
- CVSS 4.0 was released 1 Nov 2023. NVD shows v4.0 data when available from NVD enrichment or CNA/ADP contributions — [NVD CVSS v4 announcement](https://nvd.nist.gov/general/news/cvss-v4-0-official-support)
- GitHub advisories support CVSS 4.0 and 3.1 (since Sept 2024). Imported CVEs use whatever version the source assigned. GHSA publishes in OSV format — [GitHub changelog](https://github.blog/changelog/2024-09-13-github-security-advisories-support-cvss-4-0); [GitHub Advisory DB docs](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/github-advisory-database)
- Some scanners lagged on v4: GitLab has an epic for CVSS 4.0 support, citing wrong severities when v4 data was ignored — [GitLab epic](https://gitlab.com/groups/gitlab-org/-/epics/18697)
- NVD: effective 15 Apr 2026, NIST moved to risk-based triage (KEV first, then federal-use/critical software). It will stop routinely adding its own severity score and will use the CNA score. It will not enrich CVEs published in NVD before 1 Mar 2026. About 29k of a 33k+ backlog moved to "Not Scheduled" — [Help Net Security](https://www.helpnetsecurity.com/2026/04/16/nist-national-vulnerability-database-nvd-enrichment/); [CSA research note](https://labs.cloudsecurityalliance.org/research/csa-research-note-nist-nvd-enrichment-overhaul-20260429-csa/); [Black Duck](https://www.blackduck.com/blog/nist-nvd-policy-shift-2026.html)
- A June 2026 Inspector General report found >27,000 CVEs with no NVD enrichment and no sustainable process at NIST. An action plan was due 31 Jul 2026. The headline says severity scores were "wrong 88% of time" — [TechTimes](https://www.techtimes.com/articles/317594/20260602/nist-national-vulnerability-database-severity-scores-wrong-88-time-inspector-general-finds.htm) (secondary; IG report itself not read)
- CVE funding: in April 2025, CISA exercised an 11-month option on MITRE's $57.8M contract (to 16 Mar 2026) — [The Record](https://therecord.media/cisa-extends-cve-program-contract-with-mitre); [The Register](https://www.theregister.com/2025/04/16/cve_program_funding_save/). In March 2026 the contract was reportedly renegotiated, and the program reportedly moved to a protected CISA budget line. CISA's acting director said it is "fully funded". Terms are undisclosed, and the CVE Foundation was "reassessing next steps" — [Dataproof (Mar 2026)](https://www.dataproof.co.za/index.php/2026/03/09/cve-program-funding-secured-easing-fears-of-repeat-crisis/) (secondary)
- ENISA became a CVE Program Root on 20 Nov 2025 (it had been a CNA since Jan 2024). It has 20 CNAs under its Root. The EUVD is operational and syncs EU KEV data — [ENISA CVE Root news](https://enisa.europa.eu/news/stepping-up-our-role-in-vulnerability-management-enisa-becomes-cve-root); [ENISA vulnerability services](https://www.enisa.europa.eu/topics/vulnerability-services); [CSA note](https://labs.cloudsecurityalliance.org/research/csa-research-note-enisa-cve-root-dual-governance-20260518/)
- VulnCheck reportedly found >50,000 CVEs missing from EUVD's main API endpoint, so it is not yet usable as a sole source — [CSA note](https://labs.cloudsecurityalliance.org/research/csa-research-note-enisa-cve-root-dual-governance-20260518/) (AI-assisted secondary)
- GCVE (CIRCL, Luxembourg): decentralised ID allocation by "GNAs", with CIRCL as GNA 1. It maps to existing CVE IDs. db.gcve.eu is a public Vulnerability-Lookup instance with API and pub/sub sync. Vulnerability-Lookup is AGPL-3.0, and EUVD is built on CIRCL's vulnerability-lookup — [GCVE about](https://gcve.eu/about); [db.gcve.eu llms.txt](https://db.gcve.eu/llms.txt); [Vulnerability-Lookup](https://vulnerability.circl.lu/about); [CyberScoop](https://cyberscoop.com/gcve-vulnerability-database-launches/)

### Inferences
- For language packages, OSV/GHSA are the authoritative sources (package+version ranges, CNA/GHSA CVSS). NVD adds little now, and its CPE matching is poor for packages anyway. A digest should show the CVSS version and source of each score and parse both `CVSS:3.1/` and `CVSS:4.0/` vectors.
- Key on OSV IDs and keep the `aliases` (CVE, GHSA, GCVE, EUVD IDs). Do not hard-code "CVE-" as the only identifier.

### Gaps
- No quantitative CVSS 4.0 adoption rate across NVD/GHSA/OSV was found.
- The EUVD API and its terms of use were not reviewed.
- The March 2026 CVE contract details have no primary source.

## EPSS API and CISA KEV feed

### Takeaway
Both are free and easy to join on CVE ID. EPSS (model v4 since 17 Mar 2025) gives a daily exploit probability and percentile. KEV gives a confirmed-exploited flag with a small JSON feed (1,828 entries on 16 Dec 2026). Together they are the standard prioritization signal for a digest.

### Cited Findings
- EPSS API: `https://api.first.org/data/v1/epss` (marked BETA). Params: `cve` (comma list, ≤2000 chars), `date` (history since 2021-04-14), `days`, `epss-gt/lt`, `percentile-gt/lt`, `q`, `scope=public|time-series`. Fields: `cve`, `epss`, `percentile`, `date`. The example shows `limit: 100` — [api.first.org/epss](https://api.first.org/epss)
- EPSS v4 was released 17 Mar 2025. Scores are published daily (CSV, API, GitHub). Re-baseline thresholds on model changes — [Empirical Security: Introducing EPSS v4](https://research.empiricalsecurity.com/research/introducing-epss-version-4); [Wikipedia](https://en.wikipedia.org/wiki/Exploit_Prediction_Scoring_System); [CrowdStrike](https://www.crowdstrike.com/en-us/cybersecurity-101/exposure-management/exploit-prediction-scoring-system-epss/)
- KEV feeds: JSON `https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json`, CSV `.../csv/known_exploited_vulnerabilities.csv`, schema `.../feeds/known_exploited_vulnerabilities_schema.json` (updated 09-02-2026). 1,828 entries, newest added 2026-12-15. License file at `/sites/default/files/licenses/kev/license.txt` — [CISA KEV catalog](https://www.cisa.gov/known-exploited-vulnerabilities-catalog)
- KEV JSON schema (draft-07): top-level `catalogVersion`, `dateReleased`, `count`, `vulnerabilities[]` (all required). Per entry: required `cveID`, `vendorProject`, `product`, `vulnerabilityName`, `dateAdded`, `shortDescription`, `requiredAction`, `dueDate`. Optional `knownRansomwareCampaignUse`, **`forensicTriage`** (new, tied to "BOD 26-04"), `notes`, `cwes[]` — [KEV schema](https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities_schema.json); [CISA KEV catalog](https://www.cisa.gov/known-exploited-vulnerabilities-catalog)
- NVD's new triage enriches KEV-listed CVEs first — [Help Net Security](https://www.helpnetsecurity.com/2026/04/16/nist-national-vulnerability-database-nvd-enrichment/)

### Inferences
- Download the whole KEV JSON once a day (it is small) and join on `cveID` against OSV `aliases`. Query EPSS in batches of CVEs per call (within the 2,000-char `cve` limit), or download the daily CSV.
- Make the KEV parser tolerate new fields (`forensicTriage` was added in 2026).

### Gaps
- The EPSS terms of use and bulk CSV URL were not confirmed in this session (the first.org/epss/api doc page returned 404). UNVERIFIED prior knowledge: daily CSV at `epss.cyentia.com/epss_scores-current.csv.gz` (now possibly moved under Empirical Security), and free use with attribution.
- KEV license text and official update cadence were not read. In practice KEV updates on business days as CISA adds entries (inferred from entry dates).
- What BOD 26-04 requires was not researched.

## Advisory databases: GHSA, deps.dev, Go vulndb, PyPA, RustSec

### Takeaway
All five feed OSV.dev, so a small tool gets them through one API. Licenses: GHSA, PyPA, and Go are CC-BY 4.0. RustSec is CC0. deps.dev v3 adds per-version advisory keys, licenses, and dependency graphs, but it has no published rate limit.

### Cited Findings
- Licenses as listed by OSV.dev: GitHub Advisory DB CC-BY 4.0, PyPI Advisory DB CC-BY 4.0, Go Vulnerability DB CC-BY 4.0, Rust Advisory DB CC0 1.0 — [OSV data page](https://google.github.io/osv.dev/data/)
- OSV.dev freshness target is ≤15 min stale 99.5% of the time — [OSV FAQ](https://google.github.io/osv.dev/faq)
- GHSA supports CVSS 3.1 and 4.0 and publishes in OSV format — [GitHub docs](https://docs.github.com/en/code-security/concepts/vulnerability-reporting-and-management/github-advisory-database)
- deps.dev: v3 is stable with a deprecation policy. v3alpha adds experimental features (incl. purl lookup) and may break. GetVersion `GET /v3/systems/{system}/packages/{name}/versions/{version}` returns licenses (SPDX-mapped, or "non-standard") and `advisoryKeys[].id` (OSV IDs) — [deps.dev v3 docs](https://docs.deps.dev/api/v3/); [deps.dev v3alpha docs](https://docs.deps.dev/api/v3alpha/); [Google Security Blog 2023](https://security.googleblog.com/2023/04/announcing-depsdev-api-critical.html)
- No official deps.dev rate limit was found. A third-party reseller claims 1 rps, which is not authoritative — [oanor.com](https://oanor.com/api/depsdev-api)

### Inferences
- Use OSV.dev as the single vuln source. Add deps.dev only if you need license data or resolved transitive graphs for manifests without lockfiles.
- Credit "GitHub Advisory Database, PyPA, Go vulndb, ... (CC-BY 4.0)" in the product UI/docs.

### Gaps
- No per-source freshness was measured. The lag between GHSA publish and OSV.dev availability is only covered by the 15-min SLO.
- Go vulndb's own API (vuln.go.dev) and PyPA/RustSec repo cadence were not separately checked.

## Regulatory drivers: EU CRA, US EO 14028/OMB, NIST SSDF

### Takeaway
The EU CRA reporting duty is **live since 11 Sep 2026** through ENISA's Single Reporting Platform. Full CRA obligations (incl. SBOM and vulnerability handling) apply from **11 Dec 2027**. The US side is guidance-driven: the 2026 CISA SBOM minimum elements are non-mandatory and gain force through procurement. Small devs selling products with digital elements into the EU are the most directly affected.

### Cited Findings
- CRA reporting obligations (Art. 14) apply from 11 Sep 2026. The main requirements apply from 11 Dec 2027. The ENISA SRP went live 11 Sep 2026. One notification goes to the coordinating CSIRT and ENISA at the same time. Voluntary reporting will be enabled after 11 Sep 2026 — [ENISA SRP launch](https://www.enisa.europa.eu/news/the-cra-single-reporting-platform-is-launched); [ENISA SRP FAQ](https://www.enisa.europa.eu/topics/product-security/single-reporting-platform-srp/frequently-asked-questions); [EC CRA reporting](https://digital-strategy.ec.europa.eu/en/policies/cra-reporting); [ENISA SRP factsheet](https://www.enisa.europa.eu/sites/default/files/2026-07/ENISA_CRA_SRP_Factsheet_v1.0_0.pdf)
- Actively exploited vulnerabilities and severe incidents need a 24-hour early warning, with staged follow-ups — [Eversheds Sutherland](https://www.eversheds-sutherland.com/en/spain/insights/cyber-resilience-act-september-2026); [Irish NCSC](https://ncsc.gov.ie/cra/) (secondary; check Art. 14)
- Open-source stewards have reporting obligations from 11 Dec 2027 — [Eversheds Sutherland](https://www.eversheds-sutherland.com/en/spain/insights/cyber-resilience-act-september-2026)
- CISA 2026 SBOM Minimum Elements (29 Jul 2026) are non-mandatory, with no deadline or enforcement. They apply through procurement and regulation — [Help Net Security](https://www.helpnetsecurity.com/2026/07/30/cisa-sbom-guidance-updated/)

### Inferences
- A digest that flags "is any dependency in KEV / actively exploited" helps CRA manufacturers spot the 24h-reportable cases. That is a concrete selling point from Sep 2026. Producing a CycloneDX SBOM and keeping vulnerability-handling records supports the Dec 2027 obligations.

### Gaps
- The 2025–2026 status of EO 14028, OMB M-22-18/M-23-16 self-attestation, and NIST SSDF (SP 800-218, plus any 800-218 Rev/1.2 update) was **not researched in this session**. Changes under the current US administration (e.g. 2025 executive orders amending EO 14028 or 14144) are unverified. This needs a follow-up search.
- CRA Annex I SBOM format requirements (any harmonised standard or implementing act naming CycloneDX/SPDX) were not checked.

## Lockfile formats and existing parsers

### Takeaway
Do not write parsers from scratch if you can avoid it. OSV-Scanner v2 uses OSV-SCALIBR extractors, which cover package-lock.json, pnpm-lock.yaml, yarn.lock, bun.lock, poetry.lock, uv.lock, Pipfile.lock, pdm.lock, requirements.txt, go.mod, Cargo.lock and more (19+ lockfile types). For a TypeScript tool, the alternative is to call `osv-scanner --format json` or port a few small parsers.

### Cited Findings
- OSV-Scanner V2 (Mar 2025) integrated OSV-SCALIBR and added .NET deps.json, Python **uv.lock**, JavaScript bun.lock, Haskell cabal.project.freeze/stack.yaml.lock. Plan: converge OSV-Scanner and OSV-SCALIBR — [Google Security Blog: OSV-Scanner V2](https://security.googleblog.com/2025/03/announcing-osv-scanner-v2-vulnerability.html); [blog.google](https://blog.google/security/announcing-osv-scanner-v2-vulnerability/)
- The supported list includes JavaScript package-lock.json, pnpm-lock.yaml, yarn.lock, and Python Pipfile.lock, poetry.lock, requirements.txt, pdm.lock. PNPM v9 lockfile support was added — [OSV-Scanner supported lockfiles](https://google.github.io/osv-scanner/supported-languages-and-lockfiles)
- OSV-Scanner supports 11+ language ecosystems and 19+ lockfile types — [osv-scanner README](https://github.com/google/osv-scanner)

### Inferences
- Minimal set for v1: package-lock.json (v2/v3 JSON, easy), pnpm-lock.yaml (YAML, v6 and v9 formats differ), yarn.lock (v1 custom format vs berry YAML), poetry.lock and uv.lock and Cargo.lock (TOML, easy), requirements.txt (only pinned `==` lines are exact), go.mod/go.sum. go.sum lists module hashes, including modules not in the build, so it over-reports. go.mod (with Go ≥1.17 pruned graph) is the better source.
- Use OSV-SCALIBR (Go) to avoid parsing. A JS/TS project can call the osv-scanner binary, or parse the JSON/TOML/YAML formats natively and skip yarn v1 until needed.

### Gaps
- The authoritative current OSV-SCALIBR extractor list (with pnpm v9 and uv.lock side by side) was not read from source.
- Whether osv-scanner reads go.sum or only go.mod was not confirmed in this session (prior knowledge: go.mod).
- Maintained npm/TS lockfile parser libraries were not surveyed.
