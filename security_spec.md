# FrogyStudy Firestore Security Spec (Phase 0)

## 1. Data Invariants
1. `users/{userId}` contains PII (`email`). Only the authenticated verified owner (`request.auth.uid == userId`) can read or write it.
2. All user subcollections (`/folders`, `/files`, `/dailyQuests`, `/inventory`) enforce path ownership (`request.auth.uid == userId`), identity integrity (`data.userId == userId`), and strict field keys/sizes.
3. `leaderboard/{userId}` contains zero PII (no email) and is readable by authenticated users (`get` and bounded `list`), while writes are strictly limited to the verified owner (`request.auth.uid == userId`).
4. Timestamps (`createdAt`, `updatedAt`, `purchasedAt`) use `request.time` server timestamps on Firestore writes.
5. `FileItem.status` can only be `UNREAD`, `IN_PROGRESS`, or `COMPLETED`.
6. `townPresence/{userId}` contains zero PII (no email) and represents active learners in FocusTown Lobby. Owner creates/deletes and updates their own desk/focus state, while verified peers may only increment `cheerCount` by exactly `1` along with `updatedAt == request.time`.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/user_1` -> Denied.
2. Authenticated User A reading `/users/user_B` -> Denied (PII protection).
3. Authenticated User A creating `/users/user_A` with extra ghost field `isAdmin: true` -> Denied (`hasOnly` check).
4. User A creating a file under `/users/user_B/files/f1` -> Denied (path ownership).
5. User A creating a folder with `userId: "user_B"` inside `/users/user_A/folders/f1` -> Denied (`data.userId == request.auth.uid`).
6. User A creating a file with invalid status `"HACKED"` -> Denied (status enum check).
7. User A injecting a 2000-char folder ID -> Denied (`isValidId` max 128 chars).
8. User A updating `createdAt` on an existing file -> Denied (immutable `createdAt`).
9. User A forging a client-side past/future `updatedAt` timestamp -> Denied (`request.time` check).
10. User A writing `email` into `/leaderboard/user_A` or `/townPresence/user_A` -> Denied (`hasOnly` excludes PII).
11. User A updating `/leaderboard/user_B` -> Denied (owner-only write).
12. User A with unverified email (`email_verified == false`) writing to any collection -> Denied.
13. User A editing `statusText` or jumping `cheerCount` by +50 on `/townPresence/user_B` -> Denied (peer action restricted strictly to `cheerCount + 1`).

