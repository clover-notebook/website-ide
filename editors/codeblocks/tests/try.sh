#!/bin/bash
# Opens a notebook in the installed Code::Blocks with the plugin, runs it with F9
# and saves it. Needs a screen, such as Xvfb with a window manager, and xdotool.
#   tests/try.sh build/notebooks-….cbplugin picture.png
set -euo pipefail
package=$(realpath "$1")
picture=$2
work=$(mktemp -d)
settings="$work/settings"
notebook="$work/try.ccnb"

mkdir -p "$settings/share/codeblocks/plugins"
unzip -q "$package" -d "$settings/share/codeblocks"
mv "$settings/share/codeblocks/notebooks.so" "$settings/share/codeblocks/plugins/"
cp "$(dirname "$0")/try.ccnb" "$notebook"

codeblocks --user-data-dir="$settings" --no-splash-screen --multiple-instance "$notebook" > "$work/log" 2>&1 &
program=$!
finish() {
  import -window root "$picture" || true
  kill -9 "$program" 2> /dev/null || true
}
trap finish EXIT

title() { xdotool getactivewindow getwindowname 2> /dev/null || true; }

# The first start asks about compilers.
for _ in $(seq 60); do
  case "$(title)" in
    "try.ccnb"*) break ;;
    "") ;;
    *) xdotool key Return ;;
  esac
  sleep 1
done
sleep 2
xdotool key F9
for _ in $(seq 30); do
  sleep 1
  xdotool key ctrl+s
  if grep -q '"text": *"42' "$notebook"; then
    echo "The notebook ran and was saved."
    exit 0
  fi
done
echo "The notebook has no result. Active window: $(title)"
cat "$work/log" "$notebook"
exit 1
