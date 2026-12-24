#!/bin/sh
# Give browser tests their own software screen and silent audio output.
set -eu
cd "$(dirname "$0")/.."
for tool in pulseaudio pactl xvfb-run; do
  command -v "$tool" >/dev/null 2>&1 || {
    printf 'Missing Linux test tool: %s\n' "$tool" >&2
    exit 1
  }
done
task_audio_dir=$(mktemp -d)
task_audio_pid=
cleanup() {
  if [ -n "$task_audio_pid" ]; then
    kill "$task_audio_pid" 2>/dev/null || true
    wait "$task_audio_pid" 2>/dev/null || true
  fi
  rm -rf "$task_audio_dir"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -m 700 "$task_audio_dir/runtime"
PULSE_RUNTIME_PATH="$task_audio_dir/runtime" pulseaudio \
  --daemonize=no --use-pid-file=no --exit-idle-time=-1 --log-target=stderr -n \
  --load="module-native-protocol-unix socket=$task_audio_dir/audio.sock auth-anonymous=1" \
  --load="module-null-sink sink_name=christmas_test" \
  >"$task_audio_dir/audio.log" 2>&1 &
task_audio_pid=$!
export PULSE_SERVER="unix:$task_audio_dir/audio.sock"
task_audio_attempt=0
until pactl info >/dev/null 2>&1; do
  task_audio_attempt=$((task_audio_attempt + 1))
  if [ "$task_audio_attempt" -ge 100 ] || ! kill -0 "$task_audio_pid" 2>/dev/null; then
    cat "$task_audio_dir/audio.log" >&2
    exit 1
  fi
  sleep 0.1
done
export LIBGL_ALWAYS_SOFTWARE=1
xvfb-run -a --server-args="-screen 0 1920x1600x24" npm run verify
