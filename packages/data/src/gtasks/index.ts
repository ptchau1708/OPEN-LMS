/** Google Tasks — mã THUẦN dùng chung cho app và Edge Function `google-tasks` (docs/GOOGLE_TASKS.md). */
export type { GTask, GTaskList, GTasksSnapshot, GTasksStatus, StaffGoogleEmail } from './types';
export {
  normEmail, isEmail, isSyntheticEmail, sameGoogleEmail, expectedGoogleEmail, wrongEmailMessage, decodeIdToken, checkIdToken,
  type ExpectedEmail, type IdClaims, type IdCheck,
} from './email';
export {
  GOOGLE_TOKEN_URL, GOOGLE_REVOKE_URL, TASKS_API, TASKS_SCOPE, GTASKS_SCOPES, GoogleError, exchangeCode, refreshAccessToken, revokeToken, mapTask, fetchOpenTasks,
  type FetchLike, type GoogleErrorCode, type OAuthClient, type TokenSet, type OpenTasks,
} from './google';
export { sealToken, openToken } from './seal';
export { DUE_GROUP_LABEL, daysUntil, dueGroup, dueText, groupTasks, taskCounts, type DueGroup, type TaskGroup } from './view';
