# Plan PAF-271: Fix login and onboarding issues

Sub-issues could not be created (Linear free issue limit). Four units on one branch, one commit each.

| Unit | Change | Evidence |
| ---- | ------ | -------- |
| A resize | Client-side downscale/re-encode of the chosen profile photo to <= `AVATAR_MAX_BYTES` (canvas, orientation and aspect kept) in onboarding and profile edit; translated error when undecodable; copy drops "up to 2 MB". Server, bucket and validators keep the 2 MB limit. | Unit tests for the resize module (under limit untouched, oversized reduced, undecodable rejected) and both pickers |
| B camera | "Take photo" action using a second file input with `accept="image/*" capture="user"`, shown only on coarse-pointer devices with a camera; same flow as A. No header change. | Component tests: shown/hidden, captured file goes through resize + preview |
| C level | Remove the exact level field from setup and claim layouts; drop unused strings and code. | Onboarding and provisional-claim tests updated; 0.1 steps still covered |
| D email language | `signUp` sends `options.data` with the app language; `confirmation.html` and subject branch on it (compared only, never printed), English fallback; test stack template copy; `INITIAL_SETUP.md` section 2.5 hosted steps. | Integration test against real Auth for en/es/pt-BR/missing, resend; signup unit test |
