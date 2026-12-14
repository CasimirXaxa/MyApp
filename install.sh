#!/usr/bin/env bash
# KaryaFlow one-command installer.
#
#   Local (inside the repo):   ./install.sh
#   Remote (anywhere):         curl -fsSL https://raw.githubusercontent.com/CasimirXaxa/MyApp/main/install.sh | bash
#
# What it does:
#   1. checks Docker + Docker Compose
#   2. fetches the repo if you ran it standalone
#   3. creates .env with a strong auto-generated encryption key + n8n login
#   4. brings the stack up and waits for n8n to be ready
#   5. prints the URLs and next steps
#
# Flags:  --no-start   set everything up but don't run docker compose up
#         --dir DIR    where to clone when run standalone (default ./karyaflow)
set -euo pipefail

REPO_URL="https://github.com/CasimirXaxa/MyApp.git"
CLONE_DIR="karyaflow"
NO_START=0

while [ $# -gt 0 ]; do
  case "$1" in
    --no-start) NO_START=1 ;;
    --dir) CLONE_DIR="${2:?}"; shift ;;
    -h|--help) grep '^#' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

# ---------- pretty output ----------
if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; C=$'\033[36m'; Z=$'\033[0m'; else B=; G=; Y=; R=; C=; Z=; fi
info(){ printf '%s==>%s %s\n' "$C" "$Z" "$*"; }
ok(){   printf '%s ✓ %s %s\n' "$G" "$Z" "$*"; }
warn(){ printf '%s ! %s %s\n' "$Y" "$Z" "$*"; }
die(){  printf '%s ✗ %s %s\n' "$R" "$Z" "$*" >&2; exit 1; }

# ---------- prerequisites ----------
need(){ command -v "$1" >/dev/null 2>&1; }

info "Checking prerequisites"
if ! need docker; then
  die "Docker is not installed. Install it first:  https://docs.docker.com/engine/install/  (or: curl -fsSL https://get.docker.com | sh)"
fi
if docker compose version >/dev/null 2>&1; then DC="docker compose"
elif need docker-compose;            then DC="docker-compose"
else die "Docker Compose not found. Install the Compose plugin: https://docs.docker.com/compose/install/"; fi
if ! docker info >/dev/null 2>&1; then
  die "The Docker daemon isn't running (or needs sudo). Start Docker, or run this installer with sudo."
fi
ok "Docker and Compose present"

# ---------- locate or fetch the project ----------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || echo "")"
ROOT=""
for d in "$PWD" "$SCRIPT_DIR"; do
  if [ -n "$d" ] && [ -f "$d/docker-compose.yml" ] && [ -d "$d/frontend" ]; then ROOT="$d"; break; fi
done
if [ -z "$ROOT" ]; then
  need git || die "git is required to fetch the project. Install git, or run this from inside the repo."
  info "Fetching KaryaFlow into ./$CLONE_DIR"
  if [ -d "$CLONE_DIR/.git" ]; then (cd "$CLONE_DIR" && git pull --ff-only) || warn "could not update existing clone; using it as-is"
  else git clone --depth 1 "$REPO_URL" "$CLONE_DIR"; fi
  ROOT="$(cd "$CLONE_DIR" && pwd)"
fi
cd "$ROOT"
ok "Project at $ROOT"

# ---------- secret generation ----------
gen_hex(){ # N bytes of hex
  if need openssl; then openssl rand -hex "$1"
  elif [ -r /dev/urandom ]; then head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'
  else date +%s%N | sha256sum | cut -c1-$(( $1 * 2 )); fi
}
gen_pass(){ gen_hex 9; }  # 18 hex chars

# ---------- .env ----------
if [ -f .env ]; then
  warn ".env already exists — keeping your settings (not overwriting secrets)"
else
  [ -f .env.example ] || die ".env.example missing from the project"
  cp .env.example .env
  ENC="$(gen_hex 24)"
  PW="$(gen_pass)"
  # portable in-place edit (GNU & BSD sed)
  sed_i(){ if sed --version >/dev/null 2>&1; then sed -i "$1" .env; else sed -i '' "$1" .env; fi; }
  sed_i "s|^N8N_ENCRYPTION_KEY=.*|N8N_ENCRYPTION_KEY=${ENC}|"
  sed_i "s|^N8N_BASIC_AUTH_PASSWORD=.*|N8N_BASIC_AUTH_PASSWORD=${PW}|"
  ok "Created .env with a fresh encryption key and n8n login"
  GEN_PW="$PW"
fi

# read a value from .env (default if absent); strips inline comments + whitespace
envval(){ v="$(grep -E "^$1=" .env | head -1 | cut -d= -f2- | sed 's/[[:space:]]*#.*$//; s/[[:space:]]*$//')"; [ -n "$v" ] && printf '%s' "$v" || printf '%s' "$2"; }
N8N_PORT="$(envval N8N_PORT 5678)"
WEB_PORT="$(envval WEB_PORT 8080)"
N8N_USER="$(envval N8N_BASIC_AUTH_USER admin)"

if [ "$NO_START" = "1" ]; then
  ok "Setup complete (--no-start). Start later with:  $DC up -d"
  exit 0
fi

# ---------- bring it up ----------
info "Starting the stack (this pulls images on first run — give it a minute)"
$DC up -d

# ---------- wait for n8n ----------
info "Waiting for n8n to be ready"
HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"; [ -n "$HOST_IP" ] || HOST_IP="localhost"
ready=0
for i in $(seq 1 60); do
  if curl -fsS "http://localhost:${N8N_PORT}/healthz" >/dev/null 2>&1 \
     || curl -fsS "http://localhost:${WEB_PORT}/" >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[ "$ready" = "1" ] && ok "n8n is up" || warn "n8n didn't answer yet — it may still be initialising. Check: $DC logs -f n8n"

# ---------- done ----------
cat <<EOF

${B}KaryaFlow is installed.${Z}

  ${B}1.${Z} Open n8n (the engine):   ${C}http://${HOST_IP}:${N8N_PORT}${Z}
       login: ${N8N_USER} / $( [ -n "${GEN_PW:-}" ] && printf '%s' "${GEN_PW}" || printf '(the password in your .env)' )
       finish owner setup, then Settings → n8n API → create an API key.

  ${B}2.${Z} Open the KaryaFlow app:  ${C}http://${HOST_IP}:${WEB_PORT}${Z}
       Settings → paste the API key (leave base URL blank) → Save & test.

  ${B}3.${Z} Build → pick a recipe or use the AI builder. Done.

  Manage:  ${C}$DC ps${Z} · ${C}$DC logs -f${Z} · ${C}$DC down${Z}
  Your secrets live in ${C}$ROOT/.env${Z} (never commit it).
EOF
