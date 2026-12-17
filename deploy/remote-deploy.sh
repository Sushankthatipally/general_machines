#!/usr/bin/env bash
# Deploys Plotline on the server with no downtime. Run as ec2-user (in the docker group).
# Usage: remote-deploy.sh <image-tag> [dir with compose.yml, nginx.conf and maintenance.html]
#
# Blue/green: the new release starts in the colour that is not live, nginx switches to it
# once it is healthy (a reload, so open connections finish), then the old colour stops.
# Touches only the plotline containers. Never removes containers, images or volumes.
set -euo pipefail

TAG="${1:?usage: remote-deploy.sh <image-tag> [source-dir]}"
SRC="${2:-$(cd "$(dirname "$0")" && pwd)}"
APP_DIR=/opt/plotline
IMAGE="ghcr.io/sushankthatipally/plotline:${TAG}"
# Time for requests already on the old colour to finish before it stops.
DRAIN_SECONDS="${DRAIN_SECONDS:-10}"
# Removing old images is off until Sushank approves it (see docs/ops.md).
PRUNE_IMAGES="${PRUNE_IMAGES:-0}"
KEEP_IMAGES=5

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
mkdir -p edge

# App settings (for example GEMINI_API_KEY) live here and are kept between deploys.
if [[ ! -f .env ]]; then
  install -m 600 /dev/null .env
fi

# release.env holds the live colour and the image of each colour.
setting() { sed -n "s/^$1=//p" release.env 2>/dev/null | tail -n 1; }
ACTIVE="$(setting PLOTLINE_ACTIVE)"
BLUE_IMAGE="$(setting PLOTLINE_BLUE_IMAGE)"
GREEN_IMAGE="$(setting PLOTLINE_GREEN_IMAGE)"
PREV_BLUE_IMAGE="$BLUE_IMAGE"
PREV_GREEN_IMAGE="$GREEN_IMAGE"
if [[ "$ACTIVE" == blue ]]; then NEW=green; else NEW=blue; fi
if [[ "$NEW" == blue ]]; then BLUE_IMAGE="$IMAGE"; else GREEN_IMAGE="$IMAGE"; fi

write_release() {
  {
    echo "PLOTLINE_ACTIVE=$1"
    echo "PLOTLINE_BLUE_IMAGE=${BLUE_IMAGE:-$IMAGE}"
    echo "PLOTLINE_GREEN_IMAGE=${GREEN_IMAGE:-$IMAGE}"
  } > release.env.tmp
  mv release.env.tmp release.env
}

# A failed deploy leaves the live release and release.env as they were.
abort() {
  echo "$1; the live release is unchanged" >&2
  compose stop "plotline-$NEW" >&2 || true
  BLUE_IMAGE="$PREV_BLUE_IMAGE"
  GREEN_IMAGE="$PREV_GREEN_IMAGE"
  write_release "${ACTIVE:-none}"
  exit 1
}

install -m 644 "$SRC/compose.yml" compose.yml
# The live colour stays live until the new one is healthy.
write_release "${ACTIVE:-none}"

compose() { docker compose --env-file release.env -f compose.yml "$@"; }

echo "Deploying $IMAGE as $NEW (live: ${ACTIVE:-none})"
compose pull --quiet "plotline-$NEW" || abort "Could not pull $IMAGE"
if ! compose up -d --no-deps --wait --wait-timeout 180 "plotline-$NEW"; then
  docker logs --tail 50 "plotline-$NEW" >&2 || true
  abort "plotline-$NEW did not become healthy"
fi

# Edge files: check the new config in a throwaway nginx before the live one sees it.
stage="$(mktemp -d)"
install -m 644 "$SRC/nginx.conf" "$SRC/maintenance.html" "$stage/"
echo "set \$app http://plotline-$NEW:3000;" > "$stage/upstream.conf"
chmod 644 "$stage/upstream.conf"
if ! docker run --rm --network none --entrypoint nginx -v "$stage:/etc/nginx/plotline:ro" nginx:alpine \
    -t -q -c /etc/nginx/plotline/nginx.conf; then
  abort "nginx.conf does not pass nginx -t"
fi
install -m 644 "$stage/nginx.conf" "$stage/maintenance.html" "$stage/upstream.conf" edge/

# Starts or (when compose.yml changed it) recreates the edge, then a reload picks up
# the new colour and any nginx.conf change without dropping open connections.
compose up -d --no-deps plotline-edge
for _ in $(seq 1 10); do
  if docker exec plotline-edge nginx -s reload -c /etc/nginx/plotline/nginx.conf 2>/dev/null; then break; fi
  sleep 1
done

# Through the edge, the live app must now answer.
ok=0
for _ in $(seq 1 15); do
  if [[ "$(docker exec plotline-edge wget -qO- http://127.0.0.1:8080/api/health 2>/dev/null)" == '{"ok":true}' ]]; then
    ok=1
    break
  fi
  sleep 1
done
if [[ "$ok" != 1 ]]; then
  echo "The edge does not reach plotline-$NEW" >&2
  docker logs --tail 30 plotline-edge >&2 || true
  exit 1
fi
write_release "$NEW"
echo "Live: plotline-$NEW"

# Let requests on the old colour finish, then stop it (kept, not removed, for a quick rollback).
sleep "$DRAIN_SECONDS"
if [[ -n "$ACTIVE" && "$ACTIVE" != none ]]; then
  compose stop "plotline-$ACTIVE"
fi
# The container from before blue/green, if it is still running.
if [[ "$(docker inspect --type container -f '{{.State.Running}}' plotline 2>/dev/null)" == "true" ]]; then
  docker stop plotline >/dev/null
  echo "Stopped the old single container 'plotline' (not removed)"
fi

# Old images: one is left per deploy. Keep the newest $KEEP_IMAGES tags and the two in release.env.
repo="ghcr.io/sushankthatipally/plotline"
old_images=()
while read -r ref; do
  grep -qxF "$ref" <(sed -n 's/^PLOTLINE_[A-Z]*_IMAGE=//p' release.env) || old_images+=("$ref")
done < <(docker image ls "$repo" --format '{{.Repository}}:{{.Tag}}' \
  | grep -vE ':(latest|<none>)$' | tail -n +"$((KEEP_IMAGES + 1))")
if [[ ${#old_images[@]} -gt 0 ]]; then
  if [[ "$PRUNE_IMAGES" == 1 ]]; then
    docker image rm "${old_images[@]}" >/dev/null || true
    echo "Removed ${#old_images[@]} old images"
  else
    echo "Old images kept (PRUNE_IMAGES is off): ${old_images[*]##*:}"
  fi
fi

docker ps --filter name=plotline --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'
echo "Deployed $IMAGE"
