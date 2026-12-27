---
description: Serve the videos, screenshots, traces and report of a verify-feature run to the owner's browser
---

Serve the runs of `$ARGUMENTS` (a Linear ID like `PAF-123`, ask if empty).

1. Start it as a **background** command of your shell tool, with no timeout, writing to a file:

   ```sh
   pnpm verify:feature report <ID> > "${TMPDIR:-/tmp}/verify-report-<ID>.log" 2>&1
   ```

   It serves the local network by default. Add `--local` when the owner wants this machine only, and
   `--port=<n>` for a fixed port.

2. Once it is up, read the file and **put every URL in your chat reply**, one per line with where it
   works (this machine, network), followed by the warning line. The owner doesn't see the tool output
   or the file. The trace viewer works on the `127.0.0.1` URL; network URLs offer the trace download.
3. Leave it running. When the owner asks to stop it, run the `kill <pid>` it printed.

The URLs carry a token, new on each start: give them to the owner only.
