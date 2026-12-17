# 0003: Sign the GitHub App JWT with Web Crypto

- Status: accepted
- Date: 2026-12-17

## Context

The lockfile sync needs an installation token, and getting one needs a JWT signed with the GitHub App's RSA key (RS256). The usual library is `@octokit/auth-app`. Convex runs actions in its default runtime, which has Web Crypto, or in a Node.js runtime that each call would cross with `runAction`. GitHub issues the key as PKCS#1 (`BEGIN RSA PRIVATE KEY`); Web Crypto imports RSA private keys only as PKCS#8.

## Decision

Sign the JWT in `src/core/github.ts` with `crypto.subtle`, in the default runtime. Wrap a PKCS#1 key in the fixed PKCS#8 header before import (about ten lines). Accept a PKCS#8 key as it is.

## Consequences

- No new dependency, and no Node.js action.
- We own about 25 lines of JWT code. `src/core/github.test.ts` signs with a real PKCS#1 key and verifies the signature and claims with Node's crypto, so a mistake fails a test.
- Revisit if we need more of the GitHub App API than tokens; then `@octokit/auth-app` may pay for itself.
