#!/usr/bin/env bash
# 跑浮窗。参数原样透传给 app/main.py。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

bundle="$HOME/Applications/鲸鱼娘.app"
if [[ $# -eq 0 && -d "$bundle" && "${DSH_HOME:-$HOME/.dsh}" == "$HOME/.dsh" ]]; then
  installed_root=$(/usr/libexec/PlistBuddy -c 'Print :WhaleProjectRoot' "$bundle/Contents/Info.plist" 2>/dev/null || true)
  if [[ "$installed_root" == "$ROOT" ]]; then
    exec /usr/bin/open -g "$bundle"
  fi
fi

if [[ ! -x .venv/bin/python ]]; then
  "$ROOT/scripts/setup.sh"
fi

exec ./.venv/bin/python app/main.py "$@"
