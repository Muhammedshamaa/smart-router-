#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image="system-images;android-${1};google_apis;x86_64"
sudo chmod 666 /dev/kvm
sdkmanager "emulator" "$image" >/dev/null
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --force -n router-test -k "$image" -p "$ANDROID_AVD_HOME/router-test.avd"
test -f "$ANDROID_AVD_HOME/router-test.avd/config.ini"
printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-%s\n' "$ANDROID_AVD_HOME/router-test.avd" "$1" > "$ANDROID_AVD_HOME/router-test.ini"
emulator -list-avds | grep -Fx router-test
adb start-server
emulator -avd router-test -no-window -noaudio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 2048 >"$RUNNER_TEMP/emulator.log" 2>&1 &
pid=$!
trap 'adb emu kill || true; tail -20 "$RUNNER_TEMP/emulator.log"' EXIT
for n in $(seq 1 60); do
  kill -0 "$pid" || exit 1
  if adb devices | grep -q 'emulator-'; then break; fi
  sleep 2
done
timeout 120 adb wait-for-device
for attempt in $(seq 1 80); do
  if adb shell getprop sys.boot_completed | grep -q 1; then break; fi
  sleep 3
done
adb shell getprop sys.boot_completed | grep -q 1
adb shell input keyevent 82
adb shell wm dismiss-keyguard || true
adb install Smart-Router-9-preview5-debug-testing-only.apk
adb install app-debug-androidTest.apk
adb shell am instrument -w -e class com.muhammedshamaa.smartrouter.demo.LocalLedgerTest com.muhammedshamaa.smartrouter.demo.engine95.test/androidx.test.runner.AndroidJUnitRunner | tee "$RUNNER_TEMP/results"
grep -q "OK (11 tests)" "$RUNNER_TEMP/results"
adb shell am start -W -n com.muhammedshamaa.smartrouter.demo.engine95/com.muhammedshamaa.smartrouter.demo.MainActivity
sleep 8
adb shell pidof com.muhammedshamaa.smartrouter.demo.engine95
adb shell uiautomator dump /sdcard/launch.xml
adb shell cat /sdcard/launch.xml > "$RUNNER_TEMP/launch.xml"
if ! grep -q "Smart Router" "$RUNNER_TEMP/launch.xml"; then
  echo "::warning::The accessibility snapshot did not expose the app name. See liveHomeIsRendered for the WebView result."
fi
