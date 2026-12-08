#!/bin/sh
# Opens the dev page on a Quest plugged in by USB, entering the headset at a tap: the Quest's localhost:5199 is
# forwarded to this machine's dev server, which a headset's browser allows WebXR on without HTTPS. Run `npm run dev`
# first. The address is quoted inside the Quest's own shell, or its ? is lost on the way.
set -e
adb reverse tcp:5199 tcp:5199
adb shell "am start -a android.intent.action.VIEW -d 'http://localhost:5199/dev/?vr' com.oculus.browser"
