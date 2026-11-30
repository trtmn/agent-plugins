# Tailscale GitOps Setup Guide

Managing your Tailscale policy file in git gives you: version history, PR-based review, automatic validation on every change, and no risk of someone fat-fingering a rule in the admin console.

> **Note:** Tailscale also ships a visual policy editor in the admin console (GA Oct 2025) for teams that prefer a GUI. GitOps and the visual editor are mutually exclusive — once you lock the console, direct edits (including via the visual editor) are disabled.

## Table of contents
1. [Repository structure](#repository-structure)
2. [Credential isolation](#credential-isolation-read-this-first)
3. [Auth option A: API key](#auth-option-a-api-key-simplest)
4. [Auth option B: OAuth client (recommended)](#auth-option-b-oauth-client-recommended)
5. [Auth option C: OIDC federated identity (best practice)](#auth-option-c-oidc-federated-identity-best-practice)
6. [Multi-tailnet setup](#multi-tailnet-setup)
7. [Local pre-commit validation](#local-pre-commit-validation)
8. [Admin console lockdown](#admin-console-lockdown)

---

## Repository structure

```
tailscale-policy/
├── policy.hujson               # your policy file
└── .github/
    └── workflows/
        └── tailscale.yml       # the CI/CD workflow
```

For multiple tailnets:
```
tailscale-policy/
├── tailnets/
│   ├── prod.hujson
│   └── staging.hujson
└── .github/
    └── workflows/
        └── tailscale.yml
```

The official GitHub Action is `tailscale/gitops-acl-action`. It does two things:
- `action: test` — validates the policy and runs tests, without applying
- `action: apply` — validates, then pushes to your tailnet

The standard pattern: test on PRs with a read-only credential, apply on merge to main with a write credential held in a `main`-only GitHub Environment.

---

## Credential isolation (read this first)

A `pull_request` job runs the workflow file **from the PR's head branch**, not from `main`. Anyone who can push a branch can therefore edit the workflow and make a PR job do whatever its credentials allow. So:

- **Apply credentials (policy_file write) live only in a GitHub Environment** (e.g. `tailscale-prod`) whose deployment branches are restricted to `main`, optionally with required reviewers. Only the `apply` job references that environment, and it only runs on `push` to `main`.
- **PR/test jobs use a separate, read-only credential** (`policy_file:read` scope on a different OAuth client / federated identity). A PR job can then at worst read the policy, never change it.
- Never give a `pull_request` job the write credential, the apply environment, or `id-token: write` against the apply identity.

Set up the environment: repo **Settings > Environments > New environment** (`tailscale-prod`) > **Deployment branches and tags: Selected branches > `main`** > optionally add **Required reviewers**. Add the write credentials as *environment* secrets there, not as repository secrets.

Trade-off: `action: test` fetches the current policy (for its ETag) and calls the validate endpoint. Tailscale's `policy_file:read` scope is intended for this, but confirm it with a test PR. If your tailnet rejects validation with a read-only credential, keep the write credential only in the environment and run `test` in a job that also targets the environment (it then only runs for `main`, with optional reviewer approval). You lose pre-merge validation on PR branches in that case, so pair it with the local pre-commit validation below.

Pinning: the examples pin actions by full commit SHA (a tag can be moved by the action's owner; a SHA cannot). Refresh the pins deliberately (e.g. with Dependabot) rather than tracking `@v1`.

- `actions/checkout` v6.1.0 = `d23441a48e516b6c34aea4fa41551a30e30af803`
- `tailscale/gitops-acl-action` v1.5.2 = `5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a`
- `actions/cache` v4.3.0 = `0057852bfaa89a56745cba8c7296529d2fc39830`

---

## Auth option A: API key (simplest)

Create an API key in the Tailscale admin console under **Settings > Keys > Generate API key**. Set expiry to 90 days (maximum). API keys carry the creating user's full access and **cannot be scoped to read-only**, so they are the weakest option. If you use one, it must exist only as an *environment* secret on the apply job, and PR jobs should not run the action at all (use the local pre-commit validation instead).

**Secrets (environment `tailscale-prod`):** `TS_API_KEY`, `TS_TAILNET` (e.g. `example.com` or `-` for the default tailnet).

```yaml
# .github/workflows/tailscale.yml
name: Sync Tailscale ACLs

on:
  push:
    branches: ["main"]
    paths: ["policy.hujson"]

permissions:
  contents: read

jobs:
  apply:
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: tailscale-prod   # restricted to main; secrets live here
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false

      - name: Apply ACL (merge to main)
        uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          api-key: ${{ secrets.TS_API_KEY }}
          tailnet:  ${{ secrets.TS_TAILNET }}
          action:   apply
```

Downside: API keys expire, you'll need to rotate them.

---

## Auth option B: OAuth client (recommended)

OAuth clients don't expire and can be scoped. Create **two** clients under **Settings > Trust credentials > OAuth clients**:

1. **Apply client**: scope `policy_file` (read + write). Environment secrets in `tailscale-prod`: `TS_OAUTH_ID`, `TS_OAUTH_SECRET`, `TS_TAILNET`.
2. **Test client**: scope `policy_file:read` only. Repository secrets: `TS_OAUTH_ID_RO`, `TS_OAUTH_SECRET_RO`, `TS_TAILNET`.

```yaml
# .github/workflows/tailscale.yml
name: Sync Tailscale ACLs

on:
  push:
    branches: ["main"]
    paths: ["policy.hujson"]
  pull_request:
    branches: ["main"]
    paths: ["policy.hujson"]

permissions:
  contents: read

jobs:
  test:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false

      - name: Validate ACL (pull request, read-only credential)
        uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.TS_OAUTH_ID_RO }}
          oauth-secret:    ${{ secrets.TS_OAUTH_SECRET_RO }}
          tailnet:         ${{ secrets.TS_TAILNET }}
          action: test

  apply:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: tailscale-prod   # restricted to main; write secrets live here
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false

      - name: Apply ACL (merge to main)
        uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.TS_OAUTH_ID }}
          oauth-secret:    ${{ secrets.TS_OAUTH_SECRET }}
          tailnet:         ${{ secrets.TS_TAILNET }}
          action: apply
```

---

## Auth option C: OIDC federated identity (best practice)

No stored secrets for the credential itself: GitHub's OIDC provider issues short-lived tokens. The security comes from the **subject claim** you trust, so keep the apply identity narrow.

**Setup in Tailscale admin console** (**Settings > Trust credentials**), create two federated identities:

1. **Apply identity**: scope `policy_file`; trusted issuer `https://token.actions.githubusercontent.com`; subject exactly `repo:<org>/<repo>:environment:tailscale-prod` (the environment is restricted to `main`). Do **not** use a wildcard subject such as `repo:<org>/<repo>:*`, which any branch or PR would match.
2. **Test identity**: scope `policy_file:read`; subject `repo:<org>/<repo>:pull_request`.

Give each its own audience string.

**Secrets:** apply identity (`TS_OAUTH_ID`, `TS_AUDIENCE`, `TS_TAILNET`) as *environment* secrets in `tailscale-prod`; test identity (`TS_OAUTH_ID_RO`, `TS_AUDIENCE_RO`, `TS_TAILNET`) as repository secrets.

```yaml
# .github/workflows/tailscale.yml
name: Sync Tailscale ACLs

on:
  push:
    branches: ["main"]
    paths: ["policy.hujson"]
  pull_request:
    branches: ["main"]
    paths: ["policy.hujson"]

permissions:
  contents: read

jobs:
  test:
    if: github.event_name == 'pull_request'
    permissions:
      contents: read
      id-token: write   # OIDC token for the READ-ONLY identity (subject: pull_request)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false

      - name: Validate ACL (pull request, read-only identity)
        uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.TS_OAUTH_ID_RO }}
          audience:        ${{ secrets.TS_AUDIENCE_RO }}
          tailnet:         ${{ secrets.TS_TAILNET }}
          action: test

  apply:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    permissions:
      contents: read
      id-token: write   # OIDC token; subject will be the tailscale-prod environment
    runs-on: ubuntu-latest
    environment: tailscale-prod
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false

      # Optional: cache version file to avoid redundant API calls
      - uses: actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830 # v4.3.0
        with:
          path: ./version-cache.json
          key: version-cache.json-${{ github.run_id }}

      - name: Apply ACL (merge to main)
        uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.TS_OAUTH_ID }}
          audience:        ${{ secrets.TS_AUDIENCE }}
          tailnet:         ${{ secrets.TS_TAILNET }}
          action: apply
```

---

## Multi-tailnet setup

When you manage multiple tailnets (e.g. prod and staging), use separate jobs with separate credentials. Apply credentials stay in per-tailnet environments restricted to `main`; PR jobs use read-only credentials (repository secrets with a `PROD_`/`STAGING_` prefix and `_RO` suffix).

```yaml
# .github/workflows/tailscale.yml
name: Sync Tailscale ACLs

on:
  push:
    branches: ["main"]
  pull_request:
    branches: ["main"]

permissions:
  contents: read

jobs:
  test-prod:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false
      - uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.PROD_TS_OAUTH_ID_RO }}
          oauth-secret:    ${{ secrets.PROD_TS_OAUTH_SECRET_RO }}
          tailnet:         ${{ secrets.PROD_TS_TAILNET }}
          policy-file:     ./tailnets/prod.hujson
          action: test

  test-staging:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false
      - uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.STAGING_TS_OAUTH_ID_RO }}
          oauth-secret:    ${{ secrets.STAGING_TS_OAUTH_SECRET_RO }}
          tailnet:         ${{ secrets.STAGING_TS_TAILNET }}
          policy-file:     ./tailnets/staging.hujson
          action: test

  apply-staging:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: tailscale-staging   # restricted to main
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false
      - uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.TS_OAUTH_ID }}
          oauth-secret:    ${{ secrets.TS_OAUTH_SECRET }}
          tailnet:         ${{ secrets.TS_TAILNET }}
          policy-file:     ./tailnets/staging.hujson
          action: apply

  apply-prod:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: apply-staging
    runs-on: ubuntu-latest
    environment: tailscale-prod      # restricted to main + required reviewers
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false
      - uses: tailscale/gitops-acl-action@5a4a17f5708e9bf96f4ee915a95e9f83c2eebe1a # v1.5.2
        with:
          oauth-client-id: ${{ secrets.TS_OAUTH_ID }}
          oauth-secret:    ${{ secrets.TS_OAUTH_SECRET }}
          tailnet:         ${{ secrets.TS_TAILNET }}
          policy-file:     ./tailnets/prod.hujson
          action: apply
```

Each environment holds its own `TS_OAUTH_ID` / `TS_OAUTH_SECRET` / `TS_TAILNET`. Add **Required reviewers** to `tailscale-prod` so a prod apply waits for a human.

---

## Local pre-commit validation

Validate before you even push by adding a pre-commit hook. This catches syntax errors and failed test assertions locally.

### Simple git hook

```bash
# .git/hooks/pre-commit
#!/bin/bash
set -e

POLICY="policy.hujson"
if [[ ! -f "$POLICY" ]]; then exit 0; fi

if [[ -z "$TS_API_KEY" ]]; then
  echo "Skipping Tailscale validation: TS_API_KEY not set"
  exit 0
fi

echo "Validating Tailscale policy..."
RESULT=$(curl -s \
  -u "${TS_API_KEY}:" \
  -H "Content-Type: application/hujson" \
  --data-binary "@${POLICY}" \
  "https://api.tailscale.com/api/v2/tailnet/${TS_TAILNET}/acl/validate")

if [[ "$RESULT" == "{}" ]]; then
  echo "Policy is valid."
  exit 0
else
  echo "Validation failed:"
  echo "$RESULT" | python3 -m json.tool 2>/dev/null || echo "$RESULT"
  exit 1
fi
```

Make it executable: `chmod +x .git/hooks/pre-commit`

### Using lefthook (for teams)

Install `lefthook` and commit a config so the whole team gets the hook:

```yaml
# lefthook.yml
pre-commit:
  commands:
    tailscale-policy:
      glob: "*.hujson"
      run: |
        RESULT=$(curl -s \
          -u "${TS_API_KEY}:" \
          -H "Content-Type: application/hujson" \
          --data-binary "@{staged_files}" \
          "https://api.tailscale.com/api/v2/tailnet/${TS_TAILNET}/acl/validate")
        if [[ "$RESULT" != "{}" ]]; then
          echo "Tailscale policy validation failed: $RESULT"
          exit 1
        fi
```

### HuJSON syntax check (no network needed)

For pure syntax checking without hitting the API:

```bash
# Install (requires Go)
go install github.com/tailscale/hujson/cmd/hujsonfmt@latest

# Check syntax
hujsonfmt policy.hujson

# Format in-place
hujsonfmt -w policy.hujson
```

This catches JSON syntax errors and HuJSON formatting issues but doesn't validate ACL logic or run tests.

---

## Admin console lockdown

Once you're managing policy via git, prevent accidental direct edits in the admin console:

1. Go to **Access controls** in the admin console
2. Find **Policy file management**
3. Enable "Prevent edits in the admin console"
4. Set the repository URL so teammates know where to make changes

Add this comment at the top of your policy file to make it clear to anyone who opens the admin console:

```hujson
// This tailnet's policy is managed via GitOps.
// Repository: https://github.com/your-org/tailscale-policy
// To make changes: open a PR against the main branch.
// Direct edits in this console are disabled.
{
  ...
}
```
