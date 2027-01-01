# Phase C — `useUniverse()` Action → Workspace API Mapping

This document is written **before** changing the repository architecture. It maps every
action currently exposed by `src/hooks/useUniverse.tsx` to the authenticated workspace API
and records every reward-producing path. The same pure command reducer
(`src/services/workspaceCommands.ts`) is executed by the browser (optimistic/local mode)
and by the backend (authoritative mode) so reward and Garden rules are not duplicated.

## API Endpoints (all require an authenticated owner session; unsafe methods also require CSRF)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/workspace` | Load the owner's workspace (creates a clean `cleanState.ts` workspace on first load). Returns `{ revision, state, todayKey, updatedAt }`. |
| `POST` | `/api/workspace/commands` | Apply one domain command with `requestId`, `expectedRevision`, `{ type, payload }`. Server validates, applies the shared reducer authoritatively, runs reward reconciliation, enforces revision CAS and request-id idempotency. |
| `POST` | `/api/workspace/reconcile` | Run server-authoritative `reconcileAllRewards` (daily rollover / activity / achievement / Garden progression) with `requestId` + `expectedRevision`. |
| `POST` | `/api/workspace/reset` | Replace the cloud workspace with a genuinely empty `createCleanUniverseState()` workspace (never demo data). Explicit user action only. |
| `POST` | `/api/workspace/import` | Validate an explicitly selected JSON backup with `migrateAndSanitizeState`, reconcile rewards, and replace the cloud workspace with revision CAS. |
| `PUT` | `/api/workspace` | Authenticated snapshot sync point for the `ApiRepository.save/pushRemoteSnapshot` contract. Sanitizes via `migrateAndSanitizeState`, reconciles rewards, increments revision with CAS. The UI does not use this for normal mutations. |

All mutating responses include the canonical `{ revision, state, todayKey, result }`.
Stale `expectedRevision` responses are `409` with `code: "WORKSPACE_CONFLICT"` and the latest
`{ revision, state, todayKey }` so the client can safely resync. Repeating a `requestId`
returns the stored outcome without applying the command again.

## `useUniverse()` Action Mapping

Legend: **Reward** marks actions that can affect Profile XP, Garden Coins/XP, Namaj rewards,
achievements, claim-once keys, or daily activity targets. Reward-producing commands are
reconciled with `reconcileAllRewards` on the server after the reducer runs.

### Settings, backup & generic XP

| `useUniverse()` action | API mapping | Reward / notes |
| --- | --- | --- |
| `updateSettings(patch)` | `POST /commands` `settings/update` `{ patch }` | No |
| `resetWorkspaceData()` | `POST /reset` (cloud; also `workspace/reset-clean` in reducer) | No; resets to `createCleanUniverseState()` (clean, zero XP/history). Local browser storage is never auto-cleared/uploaded. |
| `importUniverseState(jsonText)` | `POST /import` `{ expectedRevision, jsonText }` | Server sanitizes/migrates with `migrateAndSanitizeState` and reconciles; explicit user action only. Local validation mirrors the server validation and returns the report. |
| `awardXpOnce(sourceKey,label,xp)` | `POST /commands` `xp/award-once` `{ sourceKey,label,xp }` | **Reward**: Profile XP, one-time via `rewardHistory.sourceKey` duplicate guard. |

### Habits

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `setHabitProgress(habitId,value,dateKey?)` | `habit/set-progress` `{ habitId,value,dateKey }` | **Reward**: habit `xpReward` once per `habit-${id}-${date}` on completion; exact undo refund; reconciles achievements. Future date rejected. |
| `toggleHabitComplete(habitId,dateKey?)` | `habit/toggle-complete` `{ habitId,dateKey }` | **Reward** via same rules as `setHabitProgress`. Future date rejected. |
| `toggleHabitRestDay(habitId,dateKey?)` | `habit/toggle-rest-day` | No |
| `toggleHabitPaused(habitId)` | `habit/toggle-paused` | No |
| `archiveHabit(habitId)` | `habit/archive` | No |
| `deleteHabit(habitId)` | `habit/delete` | No direct reward; cleans goal links |
| `saveHabit(input)` | `habit/save` `{ habit }` | No |

### Planner, Calendar & Focus

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `saveTask(task)` | `task/save` `{ task }` | No |
| `toggleTaskComplete(taskId)` | `task/toggle-complete` `{ taskId }` | **Reward**: +15 Profile XP once (`task-${id}`), exact undo refund, reconciles achievements. |
| `deleteTask(taskId)` | `task/delete` `{ taskId }` | Reconciles achievements; unlinks goals/timer. |
| `saveEvent(event)` | `event/save` `{ event }` | No |
| `deleteEvent(eventId)` | `event/delete` `{ eventId }` | No |
| `logFocusSession()` | `focus/log-quick` | **Reward**: +25 Profile XP, session `focusSessionsCompleted`, reconciles achievements. |
| `updateActiveTimer(updater)` | `timer/set` `{ timer }` | No; client computes next timer with shared `timer.ts` helpers and sends the resulting snapshot. |
| `completeAndSaveFocusSession(notes?)` | `focus/complete-timer` `{ notes? }` | **Reward**: 10–60 Profile XP once per saved session (`focus-${session.id}`), linked task `actualMinutes`, dedup guard, reconciles achievements; returns the saved session. |
| `discardActiveTimer()` | `timer/discard` | No |
| `deleteFocusSession(id)` | `focus/delete` `{ id }` | **Reward correction**: refunds session XP, subtracts linked task minutes, reconciles activity/achievement rewards. |

### Health

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `pourWaterGlass(ml?)` | `water/pour` `{ ml? }` | **Reward**: +25 Profile XP once per day on hydration goal (`water-goal-${date}`), syncs `h-water`, reconciles achievements. |
| `removeLastWaterGlass()` | `water/remove-last` | **Reward correction**: refunds hydration goal XP if dropped below goal; syncs `h-water`. |
| `setWaterSettings(mlPerGlass,goalGlasses)` | `water/settings` | No |
| `logSleep(entry)` | `sleep/log` `{ entry }` | No |
| `addWorkout(entry)` | `workout/add` `{ entry }` | **Reward**: +20 Profile XP once per `workout-${date}-${type}`. Future date rejected. |
| `deleteWorkout(id)` | `workout/delete` `{ id }` | No refund (existing behavior preserved) |
| `addBodyMetric(weightKg,waistCm?,restingHr?,notes?)` | `body-metric/add` | No |

### Journal & Diary

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `saveJournalEntry(entry)` | `journal/save` `{ entry }` | **Reward**: +20 Profile XP once per date on create (`journal-date-${date}`), reconciles achievements. Future-dated create rejected. |
| `deleteJournalEntry(id)` | `journal/delete` `{ id }` | Reconciles achievements |
| `saveJournalDraft(draft)` | `journal/save-draft` `{ draft }` | No |
| `saveDiaryPage(dateKey,content)` | `diary/save` `{ dateKey,content }` | Reconciles achievements; empty content deletes page (never persists) |

### Goals, Vision, Forest

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `saveGoal(goal)` | `goal/save` `{ goal }` | Reconciles achievements |
| `toggleGoalMilestone(goalId,milestoneId)` | `goal/toggle-milestone` | **Reward**: +40 Profile XP once (`milestone-${goalId}-${milestoneId}`), exact undo refund, reconciles achievements. |
| `toggleGoalChecklistItem(goalId,itemId)` | `goal/toggle-checklist-item` | Reconciles achievements |
| `toggleGoalCompleted(goalId)` | `goal/toggle-completed` | Reconciles achievements |
| `archiveGoal(goalId)` | `goal/archive` | No |
| `deleteGoal(id)` | `goal/delete` | No |
| `saveVisionItem(item)` | `vision/save` | No |
| `toggleVisionCompleted(id)` | `vision/toggle-completed` | No |
| `deleteVisionItem(id)` | `vision/delete` | No |
| `toggleDecorationPlaced(id)` | `forest/toggle-decoration` | No |

### Finance, Learning, Career, Memories

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `saveTransaction(tx)` | `finance/save-transaction` | No |
| `deleteTransaction(id)` | `finance/delete-transaction` | No |
| `updateBudgetLimit(id,monthlyLimitBdt)` | `finance/update-budget` | No |
| `contributeSavings(id,deltaBdt)` | `finance/contribute-savings` | No |
| `updateBookPages(id,pagesRead)` | `learning/update-book-pages` | No |
| `addBook(book)` | `learning/add-book` | No |
| `deleteBook(id)` | `learning/delete-book` | No |
| `advanceCourseLesson(id)` | `learning/advance-lesson` | No |
| `addStudySession(topic,durationMinutes)` | `learning/add-study-session` | **Reward**: +20 Profile XP once per `study-${todayKey}-${topic}`. |
| `toggleCareerGoal(id)` | `career/toggle-goal` | No |
| `toggleProjectMilestone(projectId,milestoneId)` | `career/toggle-project-milestone` | No |
| `addCareerProject(project)` | `career/add-project` | No |
| `saveJobApplication(app)` | `career/save-job-application` | No |
| `deleteJobApplication(id)` | `career/delete-job-application` | No |
| `updateInterviewNotes(notes)` | `career/update-interview-notes` | No |
| `saveMemory(memory)` | `memory/save` | No |
| `deleteMemory(id)` | `memory/delete` | No |

### Peace & Namaj

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `logPeaceSession(kind,durationMinutes,notes?)` | `peace/log-session` | **Reward**: +20 Profile XP every session (`peace-${timestamp}`). |
| `togglePrayer(dateKey,prayer)` | `prayer/toggle` `{ dateKey,prayer }` | **Reward**: +10 Profile XP per prayer/date (`namaj-${dateKey}-${prayer}`), exact undo refund, reconciles achievements (including Namaj full-day milestones). Future date rejected. |

### Activity Targets & Manual Logs

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `saveActivityTarget(input)` | `activity/save-target` `{ input }` | **Reward reconciliation**: target history changes can refund/claim activity XP/coins/achievements. |
| `toggleActivityTargetEnabled(id)` | `activity/toggle-enabled` | **Reward reconciliation**: disabling/enabling changes Daily Champion eligibility and activity targets. |
| `archiveActivityTarget(id)` | `activity/archive-target` | **Reward reconciliation**: archives/unarchives and reconciles. |
| `reorderActivityTargets(orderedIds)` | `activity/reorder` | No |
| `addManualActivityLog(activityId,dateKey,durationMinutes,note?)` | `activity/add-manual-log` | **Reward**: reconciles activity Profile XP, Daily Champion XP/Coins, achievements. Future date rejected. |
| `deleteManualActivityLog(id)` | `activity/delete-manual-log` | **Reward correction**: reconciles/refunds activity XP/achievements. |

### My Garden

| Action | API mapping | Reward / notes |
| --- | --- | --- |
| `syncGardenRewardsAndProgression()` | `POST /reconcile` (cloud; local runs shared `reconcileAllRewards`) | **Reward**: activity XP/coins cap, achievements, Garden discovery/maturity/milestone XP. |
| `purchaseGardenItem(itemId,quantity?)` | `garden/purchase` `{ itemId,quantity }` | **Economy**: spends Garden Coins via `purchaseGardenItemPure`; no XP; returns boolean. |
| `refundGardenItem(itemId,quantity?)` | `garden/refund` `{ itemId,quantity }` | **Economy**: 60% refund via `refundGardenItemPure`; returns boolean. |
| `plantGardenSeed(itemId,originX,originY)` | `garden/plant` | **Reward**: consumes inventory, validates footprint/collision, `reconcileGardenProgression` discovery/milestone XP; returns boolean. |
| `collectGardenCrop(cropId)` | `garden/collect` `{ cropId }` | **No reward**: one-time `collectedAtIso` only (0 XP, 0 Coins); returns boolean. |
| `uprootGardenCrop(cropId)` | `garden/uproot` `{ cropId }` | No reward (discoveries/XP preserved) |
| `placeGardenObject(itemId,originX,originY)` | `garden/place` | Validates placement/collision; `reconcileGardenProgression`; returns boolean. |
| `moveGardenObject(objectId,originX,originY)` | `garden/move` | Protected landmark/footprint/collision checks; returns boolean. |
| `pickupGardenObject(objectId)` | `garden/pickup` | Protected landmark check; returns boolean. |
| `unlockGardenRegion(regionId)` | `garden/unlock-region` `{ regionId }` | **Reward/Economy**: spends Coins, +100 Garden XP once (`g-region-${regionId}`), expansion transaction; returns boolean. |
| `claimGardenQuest(questId)` | `garden/claim-quest` `{ questId }` | **Reward**: claim-once via `claimedQuestKeys`, adds Quest Coins + Garden XP; returns boolean. |
| `updateGardenSettings(patch)` | `garden/update-settings` `{ patch }` | No |

## Reward Logic Coverage (single shared implementation)

All reward calculations continue to live in the existing canonical pure modules imported by
both browser and server:

- `src/services/metrics.ts` — habit/achievement evaluation, Namaj XP, activity Profile XP,
  Daily Champion, activity badges, permanent reward keys, baseline suppression.
- `src/services/gardenEngine.ts` — Garden coin cap (150/day all-or-nothing, Namaj excluded),
  claim-once keys, purchase/refund, quest evaluation, Garden XP progression/discoveries,
  maturity/milestones/achievements.
- `src/services/rewardSync.ts` — `reconcileAllRewards` orchestrating all automatic streams.
- `src/services/cleanState.ts` — empty workspace defaults (5 Activity Targets, starter Garden
  with 75 Coins/0 XP/baseline-marked starter crops, zero fake history/achievements).
- `src/services/schema.ts` — migration/sanitization used for explicit imports/snapshots.
- `src/services/workspaceCommands.ts` — the new pure command reducer containing action rules;
  executed locally for optimistic UI and authoritatively on the server after validation.
- `src/services/timer.ts`, `src/services/calculations.ts` — focus session and date helpers.

Server-side policy guards for commands: command type whitelist, payload structure validation,
reject future-dated reward claims (`dateKey > server todayKey`), revision CAS, request-id
idempotency receipts, and ownership scoping by `req.auth.owner.id`.

## Frontend Auth & Sync States

- On load the app calls `GET /api/auth/status`. It shows loading, setup, login, or an honest
  unreachable state. **No demo data fallback and no localStorage auto-upload/clear happens.**
- After auth, the app loads `GET /api/workspace` before rendering the 16 pages.
- Every action dispatches an optimistic command through the shared reducer, then queues
  `POST /api/workspace/commands` with the latest server revision and request id.
- On `409`, the client replaces state with the server's safe conflict response. On network
  failure, it reverts to the last confirmed server state and shows an error sync status.
- Logout revokes the server session via `POST /api/auth/logout` with the CSRF header.
- Local browser data is neither read nor modified by the cloud flow; the existing
  `LocalRepository` contract and tests remain intact.
