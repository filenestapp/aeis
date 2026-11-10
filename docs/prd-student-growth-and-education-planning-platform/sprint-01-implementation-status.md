# Sprint 01 Implementation Status

更新日期：2026-08-17  
总体状态：In progress  
本次完成边界：有状态 JWT 登录、家庭自动初始化、P01 登录核心态、受保护应用壳层、迁移与测试基础。

## Completed

| Work item | Result | Evidence |
| --- | --- | --- |
| DB-020 | users、identity、challenge、stateful session、family、membership、invitation tables | `020_identity_family.sql` clean apply and repeat apply passed |
| DB-024A | idempotency、append-only audit、data job foundation | `024_platform_safety.sql` clean apply and repeat apply passed |
| AUTH-001 | One-time email challenge contract and development delivery link | Invalid input, one-time use, expiry structure and 5/15-minute rate limit implemented |
| AUTH-002 core | HS256 JWT with `sub/sid/jti/iss/aud/iat/nbf/exp`; PostgreSQL state check; logout revocation | Session 200 before logout; same JWT 401 after logout; challenge replay 400 |
| WEB-P01-001 | Approved P01 responsive login screen, sent/error/rate-limit/verification/success states | `/login` 200, noindex present, 390/desktop CSS implemented |
| BFF auth boundary | JWT stored only in HttpOnly SameSite cookie; browser never receives JWT JSON | Challenge, verify, session and logout route handlers implemented |
| Cache boundary | Public school/content APIs remain cacheable; planner/auth/session are private no-store | Header checks passed |
| Test foundation | Go unit/integration and Vitest component tests | Go test, 6 Web tests, lint and production build passed |
| Dependency safety | Next.js upgraded from 16.2.10 to 16.3.1 | Production and full npm audit report 0 vulnerabilities |
| FAMILY-001 foundation | First sign-in creates one default family and active `family_owner` membership in the auth transaction; current context is membership checked | `/api/v1/me`, `/api/v1/families/current`, and idempotent `POST /api/v1/families` integration checks passed |
| WEB-SHELL-001 | Approved responsive private shell, server-side session DAL, family context, user menu, sign-out, and private plan empty state | Unauthenticated and revoked sessions redirect; authenticated `/plan` renders at 390/desktop CSS breakpoints and is `noindex` |

## In progress / Remaining for Sprint 01

| Work item | Remaining |
| --- | --- |
| ARCH-001 | Move public school/content handlers out of the legacy `httpapi` file and add family/student/planning package boundaries |
| API-CORE-001 | Migrate legacy public endpoint errors to the stable error envelope; add shared idempotency execution helper |
| AUTH-001 production | Resend transactional sender adapter and strict non-development configuration are implemented; verified sender domain, production smoke test, retry policy and OIDC decision remain before release |
| AUTH-002 hardening | Add session list/device revoke endpoint, key rotation plan, recent-auth checks and production CSRF review |
| TEST-FOUND-001 | Playwright browser runner, public/private smoke suite, authenticated family lifecycle, 390/768/1440 viewport layout checks and public/private screenshot baselines are implemented; CI service orchestration remains |
| OBS-001 | Add auth latency/error metrics and security alert thresholds; request ID and audit events are already present |
| FAMILY-001 remaining | Add object-storage cleanup verification; current-family switching, scoped invitation/revoke, Resend delivery, preference controls, notification outbox/worker, authenticated browser coverage and synchronous privacy jobs are implemented in FAMILY-002/P14 |

## Stateful JWT Contract

- Browser cookie: `sg_session`, `HttpOnly`, `SameSite=Lax`, `Secure` in production.
- JWT signature: HS256 with a minimum 32-character secret; production uses a managed independent secret.
- Required claims: `sub`, `sid`, `jti`, `iss`, `aud`, `iat`, `nbf`, `exp`.
- Database check: `auth_sessions.id = sid`, stored `sha256(jti)` matches, session is not revoked or expired, and user status is active.
- Revocation: logout updates `revoked_at` and `revoke_reason`; the previously signed JWT immediately returns 401.
- Storage: raw challenge tokens and raw `jti` are never stored; only SHA-256 digests are persisted.
- BFF: Go returns the JWT only to the server-side Next.js route handler, which writes the cookie and strips the token from the browser response.

## Verification Snapshot

```text
health=200
challenge=202
verify=200
session_before_logout=200
logout=200
same_jwt_after_logout=401
current_context=200 + family_owner + member_count=1
private_plan_authenticated=200 + noindex
private_plan_unauthenticated_or_revoked=307 to login
private_shell_css=200
challenge_replay=400
sixth_challenge_in_window=429
login_page=200 + noindex
public_cache=public
private_cache=private,no-store
database_jti_hash_length=64
```

This document distinguishes completed implementation from the remaining Sprint 01 work. It is not a production-release approval.
