
#!/usr/bin/env bash

set -Eeuo pipefail

APP_DIR="/home/ubuntu/apps/people-supported"
BRANCH="${DEPLOY_BRANCH:-main}"

echo "=========================================="
echo " PEOPLE SUPPORTED - PRODUCTION DEPLOYMENT"
echo "=========================================="

cd "$APP_DIR"

# Load the installed Node.js version through NVM.
export NVM_DIR="$HOME/.nvm"

if [ ! -s "$NVM_DIR/nvm.sh" ]; then
    echo "ERROR: NVM was not found."
    exit 1
fi

source "$NVM_DIR/nvm.sh"
nvm use 22.23.4

echo
echo "===== CHECK NODE AND PNPM ====="

node --version
pnpm --version

if [ "$(node -v)" != "v22.23.4" ]; then
    echo "ERROR: Expected Node.js v22.23.4."
    exit 1
fi

if [ "$(pnpm --version)" != "9.0.0" ]; then
    echo "ERROR: Expected pnpm 9.0.0."
    exit 1
fi

# Never discard uncommitted tracked server changes.
echo
echo "===== CHECK GIT WORKING TREE ====="

if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "ERROR: There are uncommitted tracked changes."
    echo "Commit or safely resolve them before deploying."
    git status --short
    exit 1
fi

# Fetch the latest main branch.
echo
echo "===== FETCH MAIN ====="

git fetch origin "$BRANCH"

REMOTE_COMMIT="$(git rev-parse "origin/$BRANCH")"
TARGET_COMMIT="${DEPLOY_COMMIT:-$REMOTE_COMMIT}"

# Deploy only the commit that passed CI.
if [ "$REMOTE_COMMIT" != "$TARGET_COMMIT" ]; then
    echo "ERROR: The validated commit is no longer the latest main commit."
    echo "Validated: $TARGET_COMMIT"
    echo "Latest:    $REMOTE_COMMIT"
    echo "Waiting for the latest CI run before deployment."
    exit 1
fi

git checkout "$BRANCH"
git reset --hard "$TARGET_COMMIT"

echo "Deploying commit: $(git rev-parse --short HEAD)"

# Install workspace dependencies.
echo
echo "===== INSTALL DEPENDENCIES ====="

pnpm install --frozen-lockfile

# Keep migration credentials in a subshell so they do not reach PM2.
echo
echo "===== CHECK MIGRATION ENVIRONMENT ====="

if [ ! -f "$APP_DIR/.env.migrate" ]; then
    echo "ERROR: .env.migrate not found."
    exit 1
fi

with_migration_env() (
    set -a
    source "$APP_DIR/.env.migrate"
    set +a

    if [ -z "${DATABASE_URL:-}" ] || [ -z "${AUDIT_DATABASE_URL:-}" ]; then
        echo "ERROR: DATABASE_URL and AUDIT_DATABASE_URL are required in .env.migrate."
        exit 1
    fi
    "$@"
)

# CI generates its own clients. Generate the ignored clients for this checkout too.
echo
echo "===== GENERATE PRISMA CLIENTS ====="

with_migration_env pnpm db:generate

# Build before applying schema changes.
echo
echo "===== BUILD APPLICATIONS ====="

pnpm build

echo '===== BUILD AUTH ACCESS ====='
pnpm --filter auth-access build

# Apply existing migrations only. No db push or seeding.
apply_migrations() {
    echo
    echo "===== APPLY MAIN DATABASE MIGRATIONS ====="
    pnpm --filter @repo/db exec prisma migrate deploy --schema=prisma/schema.prisma

    echo
    echo "===== RUN MAIN DATABASE ROTA BACKFILL ====="
    pnpm --filter @repo/db db:backfill:rota

    echo
    echo "===== APPLY AUDIT DATABASE MIGRATIONS ====="
    pnpm --filter @repo/audit-db exec prisma migrate deploy --schema=prisma/schema.prisma
}

with_migration_env apply_migrations

echo
echo "===== APPLY AUTH ACCESS MIGRATIONS ====="

AUTH_ACCESS_MIGRATE_ENV="/home/ubuntu/.config/people-supported/auth-access-migrate.env"

if [ ! -r "$AUTH_ACCESS_MIGRATE_ENV" ]; then
    echo "ERROR: Auth Access migrator environment missing."
    exit 1
fi

(
    set -a
    source "$AUTH_ACCESS_MIGRATE_ENV"
    set +a

    : "${AUTH_ACCESS_DATABASE_URL:?Missing Auth Access migration URL}"

    pnpm --filter auth-access db:migrate:deploy

    echo
    echo "===== RUN AUTH ACCESS ROTA PERMISSIONS BACKFILL ====="
    pnpm db:backfill:rota:auth-access
)

# Restart the running production applications.
echo
echo "===== RESTART PM2 APPLICATIONS ====="

# Keep the first KMS release on legacy writes, the existing AWS identity, and SES.
KMS_FIELD_WRITES_ENABLED=false AWS_CREDENTIALS_MODE=default MAIL_PROVIDER=ses \
RUNNER_TRACKING_ID="" \
    pm2 startOrReload ecosystem.config.js --update-env
pm2 save

# Verify the applications respond locally.
echo
echo "===== HEALTH CHECKS ====="

check_endpoint() {
    local name="$1"
    local url="$2"
    local attempt=1
    local status=""

    while [ "$attempt" -le 30 ]; do
        status="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$url" || true)"

        case "$status" in
            200|301|302|307|308)
                echo "OK: $name returned HTTP $status"
                return 0
                ;;
        esac

        echo "Waiting for $name (attempt $attempt/30)..."
        sleep 5
        attempt=$((attempt + 1))
    done

    echo "ERROR: $name health check failed. HTTP status: $status"
    return 1
}

check_auth_access() {
    local name="Auth & Access"
    local url="http://127.0.0.1:${AUTH_ACCESS_PORT:-4410}/internal/access/supported-living/check"
    local attempt=1
    local status=""

    while [ "$attempt" -le 30 ]; do
        status="$(curl -s -o /dev/null -w '%{http_code}' -X POST --max-time 10 "$url" || true)"

        if [ "$status" = "401" ]; then
            echo "OK: $name returned HTTP $status"
            return 0
        fi

        echo "Waiting for $name (attempt $attempt/30)..."
        sleep 5
        attempt=$((attempt + 1))
    done

    echo "ERROR: $name health check failed. HTTP status: $status"
    return 1
}

check_endpoint "Web" "http://127.0.0.1:3000/"
check_endpoint "SuperAdmin" "http://127.0.0.1:3001/"
check_endpoint "Backend API" "http://127.0.0.1:4400/api"
check_auth_access

echo
echo "=========================================="
echo " DEPLOYMENT COMPLETED SUCCESSFULLY"
echo " Commit: $(git rev-parse --short HEAD)"
echo "=========================================="
