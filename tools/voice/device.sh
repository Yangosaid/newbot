#!/bin/bash
# installs the maths game and its voice test on the running emulator (or a phone by USB) and prints what the voice did
set -uo pipefail
A=app/build/outputs/apk
adb install -r -g $A/math/debug/app-math-debug.apk && adb install -r -g $A/androidTest/math/debug/app-math-debug-androidTest.apk || exit 1
adb logcat -c; adb logcat -G 8M
adb shell am instrument -w -r com.busbattle.app.math.test/androidx.test.runner.AndroidJUnitRunner | tee out.txt
echo "=== what the voice did"; adb logcat -d -s VOICE:I AndroidRuntime:E libc:F DEBUG:F | tee log.txt
n() { echo "::notice title=$1::$(echo "$2" | tr '\n' ' ' | cut -c1-3500)"; }
n "Voice on $(adb shell getprop ro.product.model | tr -d '\r') Android $(adb shell getprop ro.build.version.release | tr -d '\r')" "$(grep -hE 'READY|SPOKE|FIRST SOUND|AHEAD|PAGE|after the second' log.txt | sed -E 's/^.*VOICE *: *//')"
if grep -q "^OK (" out.txt; then n "Result" "$(grep '^OK (' out.txt)"; else echo "::error title=Voice test::$(grep -hE 'AssertionError|Error in|INSTRUMENTATION_STATUS: stack|Exception' out.txt | head -8 | tr '\n' ' ' | cut -c1-3500)"; exit 1; fi
