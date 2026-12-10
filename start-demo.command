#!/bin/bash
# Yawn Detector demo launcher (Mac). Double-click to start everything.
# 1. Starts the local server in the background (keeps running after this window closes).
# 2. Opens the detector and the projector overlay in Chrome.
cd "$(dirname "$0")"

# Only start the server if it isn't already running.
if ! curl -s -o /dev/null --max-time 2 http://127.0.0.1:8000/; then
  nohup python3 -m http.server 8000 --bind 127.0.0.1 >/dev/null 2>&1 &
  sleep 2
fi

open -na "Google Chrome" --args --new-window http://localhost:8000/
open -na "Google Chrome" --args --new-window http://localhost:8000/overlay/
