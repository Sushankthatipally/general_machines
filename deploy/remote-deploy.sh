#!/usr/bin/env bash
# Deploys Plotline on the server. Run as ec2-user (in the docker group).
# Usage: remote-deploy.sh <image-tag> [dir with compose.yml and nginx.conf]
# Touches only the plotline containers. Never removes other containers, images or volumes.
set -euo pipefail

TAG="${1:?usage: remote-deploy.sh <image-tag> [source-dir]}"
SRC="${2:-$(cd "$(dirname "$0")" && pwd)}"
APP_DIR=/opt/plotline
IMAGE="ghcr.io/sushankthatipally/plotline:${TAG}"

if [[ ! "$TAG" =~ ^[A-Za-z0-9_.-]+$ ]]; then
  echo "Bad image tag: $TAG" >&2
  exit 1
fi

docker compose version >/dev/null

if [[ ! -d "$APP_DIR" || ! -w "$APP_DIR" ]]; then
  sudo mkdir -p "$APP_DIR"
  sudo chown "$(id -un):$(id -gn)" "$APP_DIR"
fi
cd "$APP_DIR"

install -m 644 "$SRC/compose.yml" compose.yml
# install writes a new file, and a running container keeps the old bind-mounted one,
# so remember whether the edge config changed and restart the edge below.
EDGE_CHANGED=1
if [[ -f nginx.conf ]] && cmp -s "$SRC/nginx.conf" nginx.conf; then EDGE_CHANGED=0; fi
install -m 644 "$SRC/nginx.conf" nginx.conf

# App settings (for example GEMINI_API_KEY) live here and are kept between deploys.
if [[ ! -f .env ]]; then
  install -m 600 /dev/null .env
fi

# The image in use, so a plain "docker compose up -d" here restarts the same release.
echo "PLOTLINE_IMAGE=$IMAGE" > release.env

compose() { docker compose --env-file release.env -f compose.yml "$@"; }

echo "Deploying $IMAGE"
compose pull
# "up" waits for the app healthcheck before it starts the edge container.
if ! compose up -d; then
  echo "Deploy failed" >&2
  docker logs --tail 50 plotline >&2 || true
  exit 1
fi

if [[ "$EDGE_CHANGED" == 1 ]]; then
  echo "nginx.conf changed, restarting plotline-edge"
  docker restart plotline-edge >/dev/null
  sleep 2
fi

for name in plotline plotline-edge; do
  if [[ "$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" != "true" ]]; then
    echo "$name is not running" >&2
    docker logs --tail 50 "$name" >&2 || true
    exit 1
  fi
done
if [[ "$(docker inspect -f '{{.State.Health.Status}}' plotline)" != "healthy" ]]; then
  echo "plotline is not healthy" >&2
  exit 1
fi

docker ps --filter name=plotline --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
echo "Deployed $IMAGE"
