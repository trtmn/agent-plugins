# Changelog

## [1.1.0] — 2026-11-30

### Security
- GitOps workflow templates (`references/gitops-setup.md`, `agents/tailscale-gitops-setup.md`) no longer give `pull_request` jobs the apply credential. Because PR jobs run the workflow from the PR head, any branch pusher could previously apply ACLs. Templates now split `test` (PR, read-only `policy_file:read` credential / OIDC identity) from `apply` (push to main only, write credential held in a GitHub Environment restricted to `main`, optional required reviewers). OIDC guidance now requires an exact environment subject for the apply identity and forbids wildcard subjects; `id-token: write` is granted per job.
- Templates pin `actions/checkout`, `actions/cache`, and `tailscale/gitops-acl-action` by full commit SHA with version comments, and set `persist-credentials: false`.
- `SKILL.md`: `apply-policy.sh` (pushes live ACLs) now requires validating, showing the diff, and getting explicit user confirmation first.
- `tailscale-policy-reviewer` agent treats policy contents and comments as untrusted data; embedded instructions cannot steer the verdict.
- `tailscale-policy-writer` agent: removed pre-approved `Bash(python3 *)` and `Bash(cat *)`; added an untrusted-data rule.
- `tailscale-gitops-setup` agent: replaced pre-approved `Bash(git *)` (which allowed `git push`, `reset`, etc.) with read-only `git status/diff/log/rev-parse/remote -v`, narrowed `chmod *` to `chmod +x .git/hooks/pre-commit`, and added a rule that pushing or creating remote repos/secrets/environments needs explicit confirmation.
- API key usage lines and curl examples (`scripts/*.sh`, `references/api-reference.md`) read credentials from the environment / `op run` instead of showing them typed inline; the OAuth token example sends secrets via stdin.

## [1.0.0] — 2026-06-09
Initial versioned release.
