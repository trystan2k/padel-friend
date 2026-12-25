# PAF-271 findings

| id  | severity | scope    | location | title | status | owner | iteration | disposition evidence |
| --- | -------- | -------- | -------- | ----- | ------ | ----- | --------- | -------------------- |
| C1  | minor | required | supabase/templates/confirmation.html:5 | Invited player signing up gets English-only email | fixed | implementer | 1 | AC-D |
| C2  | minor | required | src/features/player/avatar-resize.ts:27 | `from-image` option rejects photos on older browsers | fixed | implementer | 1 | AC-A |
| C3  | nit | related | test/player.onboarding-avatar.test.tsx:160 | Stale test name | fixed | implementer | 1 | |
| U1  | major | optional | src/features/player/PlayerOnboarding.tsx:533 | Editable claim has no stepper | observed | user | 1 | User chose "claim keeps the slider" when asked; design frame draws slider only |
| U2  | minor | related | src/features/player/PlayerOnboarding.tsx:551 | Locked claim keeps unlabelled disabled slider card | fixed | implementer | 1 | |
| U3  | minor | required | src/features/player/OnboardingAvatar.tsx:124 | Processing status may not be announced, shifts layout | fixed | implementer | 1 | |
| U4  | minor | required | src/features/player/PlayerOnboarding.tsx:605 | Continue disabled without nearby reason | fixed | implementer | 1 | |
| U5  | minor | required | src/features/player/TakePhotoButton.tsx:44 | Late button shifts form | fixed | implementer | 1 | |
| U6  | minor | required | src/features/player/AvatarUpload.tsx:113 | Take photo outweighs Change photo | fixed | implementer | 1 | |
| U7  | minor | required | docs/design/onboarding-fields.md:55 | Design doc stale (exact field, 2 MB) | fixed | implementer | 1 | |
| U8  | minor | optional | docs/design/padel-friend-clubhouse.pen pVKqY | Design helper text still says "up to 2 MB" | fixed | orchestrator | 3 | User asked; removed from pVKqY. csseqvl (venue photo) keeps it, limit still real |
| N1  | nit | optional | src/features/player/profile-edit.styles.ts:134 | Take photo wraps at 320px in English | observed | - | 2 | UX re-review |
| N2  | nit | optional | src/features/player/AvatarUpload.tsx:115 | 14px and 16px camera icons side by side | observed | - | 2 | UX re-review |
| R1  | minor | required | src/features/auth/AccountSignup.tsx:76 | Only `en` covered for sign-up language | fixed | orchestrator | 4 | OpenCode review; es/pt-BR test added |
| R2  | nit | optional | src/features/player/TakePhotoButton.tsx:57 | Camera could return a type other than JPEG/PNG/WebP | observed | - | 4 | Phone cameras return JPEG; Android Chrome cannot decode HEIC, so converting would not help |
| R3  | nit | optional | src/features/player/avatar-resize.ts:31 | Small files are now decoded before upload | observed | - | 4 | Reviewer: no change needed |
