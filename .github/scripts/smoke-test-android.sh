#!/usr/bin/env bash
set -euo pipefail

APK="android/app/build/outputs/apk/release/app-release.apk"
LOG="android-emulator-logcat.txt"
WINDOW="android-emulator-window.xml"

test -s "$APK"
adb install -r "$APK"
adb logcat -c
adb shell am force-stop com.radpa.mobile
adb shell am start -n com.radpa.mobile/.MainActivity
sleep 25

adb logcat -d -v threadtime > "$LOG"

if grep -Fq "Unable to load script" "$LOG"; then
  echo "Android runtime could not load the embedded JavaScript bundle."
  grep -n -A 12 -B 12 "Unable to load script" "$LOG" || true
  exit 1
fi

if ! adb shell pidof com.radpa.mobile > /tmp/radpa-app-pid.txt 2>/dev/null; then
  echo "Radpa process exited before the smoke test completed."
  grep -E "FATAL EXCEPTION|AndroidRuntime|ReactNative|UnsatisfiedLinkError|NoClassDefFoundError" "$LOG" | tail -n 100 || true
  exit 1
fi

adb shell uiautomator dump /sdcard/radpa-window.xml >/dev/null 2>&1 || true
adb shell cat /sdcard/radpa-window.xml > "$WINDOW" 2>/dev/null || true

if ! grep -Eq "ردپا|آگهی‌های تازه|ثبت آگهی" "$WINDOW"; then
  echo "The app process is alive, but the expected React Native screen was not found."
  cat "$WINDOW" 2>/dev/null || true
  grep -E "FATAL EXCEPTION|AndroidRuntime|ReactNative|Unable to load script" "$LOG" | tail -n 100 || true
  exit 1
fi

echo "Android release smoke test passed."
echo "App process: $(cat /tmp/radpa-app-pid.txt)"
