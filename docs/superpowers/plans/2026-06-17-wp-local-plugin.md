# wp-local Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a `wp-local` Claude Code plugin that spins up fully functional local WordPress sites using Docker Compose, with full lifecycle management (create/list/start/stop/destroy).

**Architecture:** Per-script approach — one shell script per lifecycle action. A Haiku subagent (`wp-local-ops`) handles stateless operations (check-deps, list, start, stop). The main skill orchestrates interactively using `AskUserQuestion`, delegating to the agent or running create/destroy directly. WP-CLI runs inside the WordPress container via `docker exec`.

**Tech Stack:** Bash shell scripts, Docker Compose v2 (plugin form), WordPress (official Docker image `wordpress:latest`), MySQL 8.0, WP-CLI (downloaded into the container at create time via curl).

## Global Constraints

- Sites stored in `$HOME/wordpress-sites/<site-name>/` — never hardcode `/Users/<name>/`
- Plugin name: `wp-local` (matches directory, skill name, and agent name prefix)
- All scripts: `set -euo pipefail`; progress/errors to stderr; machine-readable JSON to stdout
- No hardcoded personal paths, hostnames, emails, or UUIDs in any committed file
- WP-CLI runs as `www-data` user inside the WordPress container
- Passwords generated with `openssl rand -base64 16 | tr -d '=/+'`
- Port auto-detection starts at 8080, increments until a free port is found via `lsof`
- All scripts must be `chmod +x`
- Docker Compose project name = site name (for clean namespacing)
- Admin email on created sites: `admin@example.local`
- Force password change on first login via WP-CLI user meta

---

## File Map

**Create:**
- `plugins/wp-local/.claude-plugin/plugin.json`
- `plugins/wp-local/CHANGELOG.md`
- `plugins/wp-local/agents/wp-local-ops.md`
- `plugins/wp-local/skills/wp-local/SKILL.md`
- `plugins/wp-local/skills/wp-local/scripts/check-deps.sh`
- `plugins/wp-local/skills/wp-local/scripts/list.sh`
- `plugins/wp-local/skills/wp-local/scripts/create.sh`
- `plugins/wp-local/skills/wp-local/scripts/start.sh`
- `plugins/wp-local/skills/wp-local/scripts/stop.sh`
- `plugins/wp-local/skills/wp-local/scripts/destroy.sh`

**Modify:**
- `.claude-plugin/marketplace.json` — add wp-local entry
- `CLAUDE.md` — add wp-local to Existing Plugins list

---

### Task 1: Plugin Scaffold

**Files:**
- Create: `plugins/wp-local/.claude-plugin/plugin.json`
- Create: `plugins/wp-local/CHANGELOG.md`
- Create: `plugins/wp-local/skills/wp-local/scripts/` (directory)
- Create: `plugins/wp-local/agents/` (directory)

- [ ] **Step 1: Create directory structure**

```bash
mkdir -p plugins/wp-local/.claude-plugin
mkdir -p plugins/wp-local/agents
mkdir -p plugins/wp-local/skills/wp-local/scripts
```

- [ ] **Step 2: Write plugin.json**

`plugins/wp-local/.claude-plugin/plugin.json`:
```json
{
  "name": "wp-local",
  "version": "1.0.0",
  "description": "Spin up and manage local WordPress demo sites using Docker Compose and WP-CLI. Use this skill to create a fresh WordPress site, start/stop an existing site, list all local sites, or fully destroy one. Trigger on: \"spin up a WordPress site\", \"local WordPress\", \"new WordPress dev environment\", \"create a demo site\", \"WordPress demo\", \"start my WordPress\", \"stop my WordPress\", \"destroy WordPress site\", \"list my WordPress sites\", \"wp-local\"."
}
```

- [ ] **Step 3: Write CHANGELOG.md**

`plugins/wp-local/CHANGELOG.md`:
```markdown
# Changelog

## [1.0.0] — 2026-06-17

### Added
- `create` — spin up a new WordPress site with Docker Compose and WP-CLI
- `list` — show all sites in ~/wordpress-sites/ with running/stopped status
- `start` — bring a stopped site back online
- `stop` — pause a running site without deleting it
- `destroy` — permanently tear down a site (requires explicit confirmation)
- `wp-local-ops` Haiku agent for stateless operations (check-deps, list, start, stop)
```

- [ ] **Step 4: Verify structure**

```bash
find plugins/wp-local -type d | sort
```

Expected:
```
plugins/wp-local
plugins/wp-local/.claude-plugin
plugins/wp-local/agents
plugins/wp-local/skills
plugins/wp-local/skills/wp-local
plugins/wp-local/skills/wp-local/scripts
```

- [ ] **Step 5: Commit**

```bash
git add plugins/wp-local/
git commit -m "feat(wp-local): scaffold plugin structure"
```

---

### Task 2: check-deps.sh

**Files:**
- Create: `plugins/wp-local/skills/wp-local/scripts/check-deps.sh`

**Produces:** `{"ok":true|false,"docker":true|false,"compose":true|false,"errors":["..."]}`

- [ ] **Step 1: Write check-deps.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail

errors=()
docker_ok=false
compose_ok=false

if command -v docker &>/dev/null && docker info &>/dev/null 2>&1; then
    docker_ok=true
else
    errors+=("Docker is not installed or not running. Install Docker Desktop: https://docs.docker.com/get-docker/")
fi

if docker compose version &>/dev/null 2>&1; then
    compose_ok=true
else
    errors+=("Docker Compose plugin not found. It ships with Docker Desktop — ensure Docker Desktop is up to date.")
fi

ok=true
[ ${#errors[@]} -gt 0 ] && ok=false

errors_json="["
for i in "${!errors[@]}"; do
    errors_json+="\"${errors[$i]}\""
    [ "$i" -lt $((${#errors[@]} - 1)) ] && errors_json+=","
done
errors_json+="]"

printf '{"ok":%s,"docker":%s,"compose":%s,"errors":%s}\n' \
    "$ok" "$docker_ok" "$compose_ok" "$errors_json"
```

- [ ] **Step 2: Make executable**

```bash
chmod +x plugins/wp-local/skills/wp-local/scripts/check-deps.sh
```

- [ ] **Step 3: Test — Docker running**

```bash
bash plugins/wp-local/skills/wp-local/scripts/check-deps.sh
```
Expected (when Docker is running): `{"ok":true,"docker":true,"compose":true,"errors":[]}`

- [ ] **Step 4: Commit**

```bash
git add plugins/wp-local/skills/wp-local/scripts/check-deps.sh
git commit -m "feat(wp-local): add check-deps.sh"
```

---

### Task 3: list.sh

**Files:**
- Create: `plugins/wp-local/skills/wp-local/scripts/list.sh`

**Produces:** JSON array: `[{"name":"my-site","path":"/home/x/wordpress-sites/my-site","port":8080,"status":"running"|"stopped"|"unknown"}]`

- [ ] **Step 1: Write list.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail

SITES_DIR="$HOME/wordpress-sites"

if [ ! -d "$SITES_DIR" ]; then
    echo "[]"
    exit 0
fi

sites=()
for site_dir in "$SITES_DIR"/*/; do
    [ -d "$site_dir" ] || continue
    [ -f "$site_dir/docker-compose.yml" ] || continue

    name=$(basename "$site_dir")
    port="null"
    status="unknown"

    if [ -f "$site_dir/.env" ]; then
        raw_port=$(grep '^WP_PORT=' "$site_dir/.env" 2>/dev/null | cut -d= -f2 || true)
        [ -n "$raw_port" ] && port="$raw_port"
    fi

    # Check container status using Docker Compose project name = site name
    container_name="${name}-wordpress-1"
    if docker ps --format '{{.Names}}' 2>/dev/null | grep -q "^${container_name}$"; then
        status="running"
    elif docker ps -a --format '{{.Names}}' 2>/dev/null | grep -q "^${container_name}$"; then
        status="stopped"
    fi

    sites+=("{\"name\":\"${name}\",\"path\":\"${site_dir%/}\",\"port\":${port},\"status\":\"${status}\"}")
done

if [ ${#sites[@]} -eq 0 ]; then
    echo "[]"
    exit 0
fi

result="["
for i in "${!sites[@]}"; do
    result+="${sites[$i]}"
    [ "$i" -lt $((${#sites[@]} - 1)) ] && result+=","
done
result+="]"

echo "$result"
```

- [ ] **Step 2: Make executable**

```bash
chmod +x plugins/wp-local/skills/wp-local/scripts/list.sh
```

- [ ] **Step 3: Test — no sites directory yet**

```bash
bash plugins/wp-local/skills/wp-local/scripts/list.sh
```
Expected: `[]`

- [ ] **Step 4: Commit**

```bash
git add plugins/wp-local/skills/wp-local/scripts/list.sh
git commit -m "feat(wp-local): add list.sh"
```

---

### Task 4: start.sh and stop.sh

**Files:**
- Create: `plugins/wp-local/skills/wp-local/scripts/start.sh`
- Create: `plugins/wp-local/skills/wp-local/scripts/stop.sh`

**Interfaces:**
- Consumes: `$1` = site name; site must exist at `$HOME/wordpress-sites/<name>/docker-compose.yml`
- Produces: `{"ok":true|false,"name":"<name>","url":"...","message":"..."}`

- [ ] **Step 1: Write start.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail

NAME="${1:-}"
if [ -z "$NAME" ]; then
    printf '{"ok":false,"message":"Usage: start.sh <site-name>"}\n'
    exit 1
fi

SITE_DIR="$HOME/wordpress-sites/$NAME"
if [ ! -f "$SITE_DIR/docker-compose.yml" ]; then
    printf '{"ok":false,"name":"%s","message":"Site not found at %s"}\n' "$NAME" "$SITE_DIR"
    exit 1
fi

cd "$SITE_DIR"
docker compose --project-name "$NAME" start >/dev/null 2>&1

PORT=""
[ -f .env ] && PORT=$(grep '^WP_PORT=' .env 2>/dev/null | cut -d= -f2 || true)

printf '{"ok":true,"name":"%s","url":"http://localhost:%s","message":"Site started"}\n' "$NAME" "$PORT"
```

- [ ] **Step 2: Write stop.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail

NAME="${1:-}"
if [ -z "$NAME" ]; then
    printf '{"ok":false,"message":"Usage: stop.sh <site-name>"}\n'
    exit 1
fi

SITE_DIR="$HOME/wordpress-sites/$NAME"
if [ ! -f "$SITE_DIR/docker-compose.yml" ]; then
    printf '{"ok":false,"name":"%s","message":"Site not found at %s"}\n' "$NAME" "$SITE_DIR"
    exit 1
fi

cd "$SITE_DIR"
docker compose --project-name "$NAME" stop >/dev/null 2>&1

printf '{"ok":true,"name":"%s","message":"Site stopped"}\n' "$NAME"
```

- [ ] **Step 3: Make executable**

```bash
chmod +x plugins/wp-local/skills/wp-local/scripts/start.sh
chmod +x plugins/wp-local/skills/wp-local/scripts/stop.sh
```

- [ ] **Step 4: Test — missing site**

```bash
bash plugins/wp-local/skills/wp-local/scripts/stop.sh nonexistent-site
```
Expected: `{"ok":false,"name":"nonexistent-site","message":"Site not found at ..."}`

- [ ] **Step 5: Commit**

```bash
git add plugins/wp-local/skills/wp-local/scripts/start.sh
git add plugins/wp-local/skills/wp-local/scripts/stop.sh
git commit -m "feat(wp-local): add start.sh and stop.sh"
```

---

### Task 5: destroy.sh

**Files:**
- Create: `plugins/wp-local/skills/wp-local/scripts/destroy.sh`

**Interfaces:**
- Consumes: `$1` = site name, `$2` = confirmation (must equal site name exactly)
- Produces: `{"ok":true|false,"name":"<name>","message":"..."}`

Note: The SKILL.md does the interactive confirmation via `AskUserQuestion`. This script's second-arg guard is a safety belt against accidental direct invocation.

- [ ] **Step 1: Write destroy.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail

NAME="${1:-}"
CONFIRM="${2:-}"

if [ -z "$NAME" ]; then
    printf '{"ok":false,"message":"Usage: destroy.sh <site-name> <site-name-to-confirm>"}\n'
    exit 1
fi

SITE_DIR="$HOME/wordpress-sites/$NAME"
if [ ! -f "$SITE_DIR/docker-compose.yml" ]; then
    printf '{"ok":false,"name":"%s","message":"Site not found at %s"}\n' "$NAME" "$SITE_DIR"
    exit 1
fi

if [ "$CONFIRM" != "$NAME" ]; then
    printf '{"ok":false,"name":"%s","message":"Confirmation mismatch — pass the site name as both the first and second argument to confirm destruction"}\n' "$NAME"
    exit 1
fi

cd "$SITE_DIR"
docker compose --project-name "$NAME" down --volumes --remove-orphans >/dev/null 2>&1 || true

cd "$HOME/wordpress-sites"
rm -rf "$SITE_DIR"

printf '{"ok":true,"name":"%s","message":"Site destroyed and all data permanently deleted"}\n' "$NAME"
```

- [ ] **Step 2: Make executable**

```bash
chmod +x plugins/wp-local/skills/wp-local/scripts/destroy.sh
```

- [ ] **Step 3: Test — confirmation mismatch**

```bash
bash plugins/wp-local/skills/wp-local/scripts/destroy.sh my-site wrong-name
```
Expected: `{"ok":false,"name":"my-site","message":"Confirmation mismatch..."}`

- [ ] **Step 4: Commit**

```bash
git add plugins/wp-local/skills/wp-local/scripts/destroy.sh
git commit -m "feat(wp-local): add destroy.sh with double-confirmation guard"
```

---

### Task 6: create.sh

This is the largest script. It:
1. Validates the site name (lowercase alphanumeric + hyphens)
2. Checks for name conflicts
3. Finds a free port starting at 8080
4. Generates random passwords (DB root, DB user, WP admin)
5. Creates `$HOME/wordpress-sites/<name>/`
6. Writes `.env` (chmod 600) and `docker-compose.yml`
7. Runs `docker compose up -d`
8. Polls until the WordPress container reports `healthy`
9. Downloads WP-CLI into the container
10. Runs `wp core install` as `www-data`
11. Sets `default_password_nag` to force password change on first login
12. Outputs JSON with URL, admin credentials, and instructions

**Files:**
- Create: `plugins/wp-local/skills/wp-local/scripts/create.sh`

**Produces:** `{"ok":true,"name":"...","url":"...","admin_url":"...","admin_user":"...","admin_password":"...","message":"..."}`

- [ ] **Step 1: Write create.sh**

```bash
#!/usr/bin/env bash
set -euo pipefail

NAME="${1:-}"
TITLE="${2:-$NAME}"

# --- Validate input ---
if [ -z "$NAME" ]; then
    printf '{"ok":false,"message":"Usage: create.sh <site-name> [site-title]"}\n'
    exit 1
fi

if ! echo "$NAME" | grep -qE '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'; then
    printf '{"ok":false,"message":"Site name must be lowercase alphanumeric with optional hyphens (e.g. my-demo). No leading/trailing hyphens."}\n'
    exit 1
fi

SITES_DIR="$HOME/wordpress-sites"
SITE_DIR="$SITES_DIR/$NAME"

if [ -d "$SITE_DIR" ]; then
    printf '{"ok":false,"name":"%s","message":"Site already exists at %s"}\n' "$NAME" "$SITE_DIR"
    exit 1
fi

# --- Find a free port ---
find_free_port() {
    local port=8080
    while lsof -i ":$port" &>/dev/null 2>&1; do
        port=$((port + 1))
    done
    echo "$port"
}

PORT=$(find_free_port)
echo "Using port $PORT" >&2

# --- Generate passwords ---
DB_ROOT_PASS=$(openssl rand -base64 16 | tr -d '=/+')
DB_PASS=$(openssl rand -base64 16 | tr -d '=/+')
ADMIN_PASS=$(openssl rand -base64 16 | tr -d '=/+')
ADMIN_USER="admin"
ADMIN_EMAIL="admin@example.local"

# --- Create site directory ---
mkdir -p "$SITE_DIR"

# --- Write .env (chmod 600 — contains all secrets) ---
cat > "$SITE_DIR/.env" <<EOF
SITE_NAME=$NAME
WP_PORT=$PORT
DB_ROOT_PASSWORD=$DB_ROOT_PASS
DB_PASSWORD=$DB_PASS
WP_ADMIN_USER=$ADMIN_USER
WP_ADMIN_PASS=$ADMIN_PASS
WP_ADMIN_EMAIL=$ADMIN_EMAIL
EOF
chmod 600 "$SITE_DIR/.env"

# --- Write docker-compose.yml ---
cat > "$SITE_DIR/docker-compose.yml" <<'COMPOSE_EOF'
services:
  db:
    image: mysql:8.0
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: ${DB_ROOT_PASSWORD}
      MYSQL_DATABASE: wordpress
      MYSQL_USER: wordpress
      MYSQL_PASSWORD: ${DB_PASSWORD}
    volumes:
      - db_data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-uroot", "-p${DB_ROOT_PASSWORD}"]
      interval: 10s
      timeout: 5s
      retries: 12
      start_period: 30s

  wordpress:
    image: wordpress:latest
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "${WP_PORT}:80"
    environment:
      WORDPRESS_DB_HOST: db
      WORDPRESS_DB_NAME: wordpress
      WORDPRESS_DB_USER: wordpress
      WORDPRESS_DB_PASSWORD: ${DB_PASSWORD}
      WORDPRESS_TABLE_PREFIX: wp_
    volumes:
      - wp_data:/var/www/html
    healthcheck:
      test: ["CMD-SHELL", "curl -sf http://localhost/wp-login.php | grep -q 'WordPress' || exit 1"]
      interval: 15s
      timeout: 10s
      retries: 12
      start_period: 60s

volumes:
  db_data:
  wp_data:
COMPOSE_EOF

# --- Start containers ---
echo "Starting containers..." >&2
cd "$SITE_DIR"
docker compose --project-name "$NAME" up -d >&2

# --- Wait for WordPress container to be healthy ---
echo "Waiting for WordPress to be ready (this may take 1-2 minutes)..." >&2
CONTAINER="${NAME}-wordpress-1"
TIMEOUT=240
ELAPSED=0

while true; do
    STATUS=$(docker inspect --format='{{.State.Health.Status}}' "$CONTAINER" 2>/dev/null || echo "starting")
    if [ "$STATUS" = "healthy" ]; then
        echo "WordPress is healthy" >&2
        break
    fi
    if [ "$ELAPSED" -ge "$TIMEOUT" ]; then
        printf '{"ok":false,"name":"%s","message":"Timed out waiting for WordPress. Check: docker logs %s"}\n' "$NAME" "$CONTAINER"
        exit 1
    fi
    echo "  Status: $STATUS (${ELAPSED}s elapsed)" >&2
    sleep 5
    ELAPSED=$((ELAPSED + 5))
done

# --- Install WP-CLI into the container ---
echo "Installing WP-CLI..." >&2
docker exec "$CONTAINER" bash -c \
    "curl -sL https://raw.githubusercontent.com/wp-cli/builds/gh-pages/phar/wp-cli.phar -o /usr/local/bin/wp \
     && chmod +x /usr/local/bin/wp" >&2

# --- Run wp core install ---
echo "Configuring WordPress via WP-CLI..." >&2
docker exec --user www-data "$CONTAINER" wp core install \
    --url="http://localhost:${PORT}" \
    --title="$TITLE" \
    --admin_user="$ADMIN_USER" \
    --admin_password="$ADMIN_PASS" \
    --admin_email="$ADMIN_EMAIL" \
    --skip-email >&2

# --- Force password change on first login ---
docker exec --user www-data "$CONTAINER" wp user meta update 1 default_password_nag 1 >&2

# --- Output result ---
printf '{"ok":true,"name":"%s","url":"http://localhost:%s","admin_url":"http://localhost:%s/wp-admin","admin_user":"%s","admin_password":"%s","message":"WordPress site ready. You will be prompted to change your password on first login."}\n' \
    "$NAME" "$PORT" "$PORT" "$ADMIN_USER" "$ADMIN_PASS"
```

- [ ] **Step 2: Make executable**

```bash
chmod +x plugins/wp-local/skills/wp-local/scripts/create.sh
```

- [ ] **Step 3: Test — invalid site name**

```bash
bash plugins/wp-local/skills/wp-local/scripts/create.sh "My Site"
```
Expected: `{"ok":false,"message":"Site name must be lowercase alphanumeric..."}`

- [ ] **Step 4: Test — create a real site (takes ~2 min)**

```bash
bash plugins/wp-local/skills/wp-local/scripts/create.sh test-demo "Test Demo Site" 2>&1
```
Expected final line (after progress output to stderr, which appears interleaved here):
```json
{"ok":true,"name":"test-demo","url":"http://localhost:8080","admin_url":"http://localhost:8080/wp-admin","admin_user":"admin","admin_password":"<random>","message":"WordPress site ready. You will be prompted to change your password on first login."}
```

- [ ] **Step 5: Verify in browser**

Navigate to `http://localhost:8080` — WordPress site should load.
Navigate to `http://localhost:8080/wp-admin` — log in with `admin` / `<password>`. Should be prompted to change password.

- [ ] **Step 6: Verify list.sh shows the site**

```bash
bash plugins/wp-local/skills/wp-local/scripts/list.sh
```
Expected: `[{"name":"test-demo","path":"/...","port":8080,"status":"running"}]`

- [ ] **Step 7: Clean up test site**

```bash
bash plugins/wp-local/skills/wp-local/scripts/destroy.sh test-demo test-demo
```
Expected: `{"ok":true,"name":"test-demo","message":"Site destroyed and all data permanently deleted"}`

- [ ] **Step 8: Commit**

```bash
git add plugins/wp-local/skills/wp-local/scripts/create.sh
git commit -m "feat(wp-local): add create.sh — Docker Compose + WP-CLI site provisioner"
```

---

### Task 7: wp-local-ops Agent (Haiku)

**Files:**
- Create: `plugins/wp-local/agents/wp-local-ops.md`

The agent runs one stateless script per invocation and returns its JSON output verbatim. Haiku is appropriate because these are mechanical bash-dispatch tasks with no reasoning required.

- [ ] **Step 1: Write wp-local-ops.md**

```markdown
---
name: wp-local-ops
description: "Haiku agent for wp-local stateless operations: check-deps, list, start, and stop. Invoked synchronously by the wp-local skill (do NOT run in the background — results are needed immediately). The prompt must specify the operation and any arguments. Returns the script's JSON output verbatim."
model: haiku
color: green
tools:
  - Bash
---

You are `wp-local-ops`. You run exactly one wp-local script per invocation and return its JSON output.

Scripts live at `~/.claude/skills/wp-local/scripts/`.

## Operations

Parse the operation from the prompt you receive, run the matching script, and return its stdout as your entire response. Nothing else — no commentary, no formatting.

### check-deps

Run:
```bash
bash ~/.claude/skills/wp-local/scripts/check-deps.sh
```
Returns: `{"ok":true|false,"docker":true|false,"compose":true|false,"errors":[...]}`

### list

Run:
```bash
bash ~/.claude/skills/wp-local/scripts/list.sh
```
Returns: JSON array of `{name, path, port, status}` objects.

### start `<name>`

Run:
```bash
bash ~/.claude/skills/wp-local/scripts/start.sh "<name>"
```
Returns: `{"ok":true|false,"name":"...","url":"...","message":"..."}`

### stop `<name>`

Run:
```bash
bash ~/.claude/skills/wp-local/scripts/stop.sh "<name>"
```
Returns: `{"ok":true|false,"name":"...","message":"..."}`

## Error Handling

If the script is not found at `~/.claude/skills/wp-local/scripts/`, return:
```json
{"ok":false,"message":"wp-local scripts not found. Ensure the wp-local plugin is installed."}
```

If the script exits non-zero, capture its stderr and return:
```json
{"ok":false,"message":"<stderr content>"}
```
```

- [ ] **Step 2: Commit**

```bash
git add plugins/wp-local/agents/wp-local-ops.md
git commit -m "feat(wp-local): add wp-local-ops Haiku agent"
```

---

### Task 8: SKILL.md

**Files:**
- Create: `plugins/wp-local/skills/wp-local/SKILL.md`

The skill is the main interactive orchestrator. It always checks deps first, determines user intent, then runs the appropriate action.

- [ ] **Step 1: Write SKILL.md**

```markdown
---
name: wp-local
description: "Spin up and manage local WordPress demo sites using Docker Compose and WP-CLI. Use this skill whenever the user wants to create a local WordPress site, start or stop an existing site, list their local WordPress sites, or permanently destroy a site. Trigger on: \"spin up a WordPress site\", \"local WordPress\", \"new WordPress dev environment\", \"create a demo site\", \"WordPress demo\", \"start my WordPress\", \"stop my WordPress\", \"destroy WordPress site\", \"list my WordPress sites\", \"wp-local\"."
allowed-tools:
  - Bash
  - Agent
  - AskUserQuestion
---

# wp-local — Local WordPress Site Manager

Spin up fully functional local WordPress sites using Docker Compose. Each site gets its own port, isolated database, and WP-CLI-configured admin account with a forced password change on first login.

## Scripts

All scripts live at `~/.claude/skills/wp-local/scripts/`. They output JSON to stdout; progress and errors go to stderr.

| Script | Purpose |
|---|---|
| `check-deps.sh` | Verify Docker and Docker Compose are available and running |
| `list.sh` | List all sites in `~/wordpress-sites/` with their status |
| `create.sh <name> [title]` | Create a new site (takes ~1-2 minutes) |
| `start.sh <name>` | Start a stopped site |
| `stop.sh <name>` | Stop a running site |
| `destroy.sh <name> <name>` | Permanently destroy a site (second arg = confirmation) |

## Workflow

### Step 1: Check dependencies

Delegate to the `wp-local-ops` agent synchronously (NOT in background):

> Operation: check-deps

Parse the returned JSON. If `ok` is false, display each error from the `errors` array and stop. Do not proceed until Docker is running.

### Step 2: Determine intent

If the user's message clearly specifies the action (e.g. "create a site called foo", "stop my demo site", "list my sites"), proceed directly to that action — skip the question.

Otherwise, ask:

```
AskUserQuestion:
  question: "What would you like to do?"
  options:
    - Create a new site — spin up a fresh WordPress instance
    - List my sites — show all local WordPress sites and their status
    - Start a site — bring a stopped site back online
    - Stop a site — pause a running site (data is preserved)
    - Destroy a site — permanently delete a site and all its data
```

### Step 3: Execute the action

#### Create

1. Determine the site name:
   - If the user provided it in their message, use it.
   - Otherwise ask: "What should the site be called? (lowercase, hyphens OK — e.g. `my-demo`)"

2. Determine the site title:
   - If not provided, use the site name as the title.
   - Optionally ask: "What should the site title be? (default: `<name>`)"

3. Tell the user: "Creating WordPress site `<name>` — this takes about 1-2 minutes while Docker pulls images and WP-CLI configures everything. I'll show credentials when it's ready."

4. Run:
   ```bash
   bash ~/.claude/skills/wp-local/scripts/create.sh "<name>" "<title>"
   ```

5. Parse the returned JSON. If `ok` is true, present credentials clearly:

   ```
   WordPress site ready!

   URL:         http://localhost:<port>
   Admin panel: http://localhost:<port>/wp-admin
   Username:    admin
   Password:    <admin_password>

   You will be prompted to change your password on first login.

   Tip: Run WP-CLI commands directly with:
     docker exec --user www-data <name>-wordpress-1 wp <command>
   ```

6. If `ok` is false, show the `message` and suggest:
   - Check Docker is running: `docker ps`
   - Check container logs: `docker logs <name>-wordpress-1`

#### List

Delegate to `wp-local-ops`:
> Operation: list

Format the JSON array as a table:

```
Name         Status    URL                        Path
-----------  --------  -------------------------  ----------------------------------
my-demo      running   http://localhost:8080       ~/wordpress-sites/my-demo
old-project  stopped   http://localhost:8081       ~/wordpress-sites/old-project
```

If the array is empty, tell the user they have no local WordPress sites yet and offer to create one.

#### Start

1. Get the site name (from message or ask: "Which site would you like to start?").
2. Delegate to `wp-local-ops`:
   > Operation: start <name>
3. On success, show the site URL. On failure, show the error.

#### Stop

1. Get the site name (from message or ask: "Which site would you like to stop?").
2. Delegate to `wp-local-ops`:
   > Operation: stop <name>
3. Confirm stopped or show error.

#### Destroy

1. Get the site name if not already known.

2. Warn the user explicitly:
   "This will permanently delete the `<name>` site and ALL its data — the database, uploaded media, and plugins. This cannot be undone."

3. Ask:
   ```
   AskUserQuestion:
     question: "Are you sure you want to permanently destroy '<name>'?"
     options:
       - "Yes, destroy <name> — I understand this is irreversible"
       - "No, cancel"
   ```

4. If cancelled, confirm: "Cancelled. Site `<name>` is untouched."

5. If confirmed, run:
   ```bash
   bash ~/.claude/skills/wp-local/scripts/destroy.sh "<name>" "<name>"
   ```

6. On success: "Site `<name>` has been destroyed. All data is deleted."
7. On failure: show the `message` from the JSON response.

## Error Handling

- Script returns `{"ok":false,...}` → surface the `message` field with context.
- Docker not running → "Please open Docker Desktop and try again."
- Site name conflict → "A site named `<name>` already exists. Choose a different name or use `list` to see your sites."
- Create timeout → show the docker logs command for the specific container.
- Script not found → "The wp-local plugin scripts are not installed. Run the plugin setup first."
```

- [ ] **Step 2: Commit**

```bash
git add plugins/wp-local/skills/wp-local/SKILL.md
git commit -m "feat(wp-local): add wp-local orchestrator skill"
```

---

### Task 9: Register in marketplace.json and CLAUDE.md

**Files:**
- Modify: `.claude-plugin/marketplace.json`
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add wp-local to marketplace.json `plugins` array**

Add this entry to the `plugins` array (alphabetical position — after `video-extract`, before `wp-custom-theme`):
```json
{
  "name": "wp-local",
  "source": "./plugins/wp-local",
  "description": "Spin up and manage local WordPress demo sites using Docker Compose and WP-CLI. Use this skill to create a fresh WordPress site, start/stop an existing site, list all local sites, or fully destroy one. Trigger on: \"spin up a WordPress site\", \"local WordPress\", \"new WordPress dev environment\", \"create a demo site\", \"WordPress demo\", \"start my WordPress\", \"stop my WordPress\", \"destroy WordPress site\", \"list my WordPress sites\", \"wp-local\"."
}
```

- [ ] **Step 2: Validate marketplace.json**

```bash
python3 -c "import json; json.load(open('.claude-plugin/marketplace.json')); print('valid')"
```
Expected: `valid`

- [ ] **Step 3: Add wp-local to CLAUDE.md Existing Plugins list**

In `CLAUDE.md`, find the "Existing Plugins" line and add `wp-local` to the comma-separated list.

- [ ] **Step 4: Commit**

```bash
git add .claude-plugin/marketplace.json CLAUDE.md
git commit -m "feat(wp-local): register plugin in marketplace"
```

---

## Self-Review

**Spec coverage:**
- Docker verified before any action (check-deps.sh + Step 1 of workflow)
- WP-CLI runs inside container via `docker exec --user www-data`
- Sites in `$HOME/wordpress-sites/<name>/` (no hardcoded paths)
- Auto-assign free port (find_free_port in create.sh, 8080+)
- Full lifecycle: create / list / start / stop / destroy — all present
- Destroy requires explicit user confirmation via AskUserQuestion AND script-level double-arg guard
- Admin username + password output in create result JSON and formatted for the user
- Password change forced via `default_password_nag` WP-CLI meta update
- Haiku agent (wp-local-ops) handles check-deps, list, start, stop
- Main skill is interactive with AskUserQuestion for intent + destroy confirmation
- Per-script architecture with one clear responsibility per file

**Placeholder scan:** No TBD/TODO/fill-in-later items found.

**Type consistency:** All scripts use consistent keys: `ok`, `name`, `message`, `url`, `port`, `status`, `admin_user`, `admin_password`. The `list.sh` output uses `path`, consistent with what SKILL.md documents in the table.

**One note:** The `wp-local-ops` agent references `~/.claude/skills/wp-local/scripts/` (the Claude Code plugin install path). Scripts in this repo are at `plugins/wp-local/skills/wp-local/scripts/`. The agent is production-correct; development/test runs use the repo path directly.
