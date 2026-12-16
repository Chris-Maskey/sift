# 0002: Store each package's parents

- Status: accepted
- Date: 2026-12-16

## Context

The weekly scan reads stored package lists, not lockfiles. The verdict uses each package's parents (the packages that bring it in, and for npm the version range each one asks for) for three things: the "Comes in through axios" line, the npm choice between `npm update foo` and an `"overrides"` snippet, and malware advice that names the parent to remove. The first privacy rule allowed only purl, scope, direct and the blob SHA.

## Decision

Store parents with each package: the parent's name, and the range when the lockfile records it (npm only). The email then gives the same commands as the paste box.

## Consequences

- Parents are package names and version ranges, the same kind of data as the purls we already keep. We still never store a lockfile or any other repo file.
- `CLAUDE.md` and the README privacy section now list parents.
