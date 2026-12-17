# Keeps every cache and download inside local-ai/. Sourced by the scripts below.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export UV_CACHE_DIR="$HERE/.uv-cache" UV_PYTHON_INSTALL_DIR="$HERE/.python" UV_PYTHON_BIN_DIR="$HERE/.python/bin" UV_PYTHON_PREFERENCE=only-managed
export HF_HOME="$HERE/.models" HF_HUB_DISABLE_TELEMETRY=1
export PLAYWRIGHT_BROWSERS_PATH="$HERE/.browsers"
