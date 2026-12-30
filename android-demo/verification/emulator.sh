#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image="system-images;android-${1};google_apis;x86_64"
sudo chmod 666 /dev/kvm
sdkmanager "emulator" "$image" >/dev/null
echo no | avdmanager create avd --force -n router-test -k "$image"
emulator -avd router-test -no-window -noaudio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 2048 >"$RUNNER_TEMP/emulator.log" 2>&1 &
trap 'adb emu kill || true; tail -20 "$RUNNER_TEMP/emulator.log"' EXIT
timeout 180 adb wait-for-device
for attempt in $(seq 1 80); do
  if adb shell getprop sys.boot_completed | grep -q 1; then break; fi
  sleep 3
done
adb shell getprop sys.boot_completed | grep -q 1
adb shell input keyevent 82
adb install app-debug.apk
adb install app-debug-androidTest.apk
adb shell am instrument -w -e class com.muhammedshamaa.smartrouter.demo.LocalLedgerTest com.muhammedshamaa.smartrouter.demo.home6.test/androidx.test.runner.AndroidJUnitRunner | tee "$RUNNER_TEMP/results"
grep -q "OK (1 test)" "$RUNNER_TEMP/results"
adb shell am start -W -n com.muhammedshamaa.smartrouter.demo.home6/com.muhammedshamaa.smartrouter.demo.MainActivity
sleep 8
adb shell pidof com.muhammedshamaa.smartrouter.demo.home6
adb shell uiautomator dump /sdcard/launch.xml
adb shell cat /sdcard/launch.xml > "$RUNNER_TEMP/launch.xml"
grep -q VR600 "$RUNNER_TEMP/launch.xml"
