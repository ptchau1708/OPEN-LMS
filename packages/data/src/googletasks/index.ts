/** Google Tasks trên Tổng quan GV (docs/GOOGLE_TASKS.md). */
export { getGTasks, GTasksError, GTASKS_OFF, staffExpectedEmail, type GTasksSource } from './source';
export { DEMO_GTASKS_KEY, DEMO_LOGIN_DOMAIN, demoLoginEmail, demoSampleTasks, readDemoGTasks, writeDemoGTasks, subscribeDemoGTasks, type DemoGTasksStore } from './demo';
export * from './react';
export {
  GTASKS_SCOPES, TASKS_SCOPE, DUE_GROUP_LABEL, daysUntil, dueGroup, dueText, groupTasks, taskCounts,
  normEmail, isEmail, isSyntheticEmail, sameGoogleEmail, expectedGoogleEmail, wrongEmailMessage,
  type GTask, type GTaskList, type GTasksSnapshot, type GTasksStatus, type StaffGoogleEmail, type DueGroup, type TaskGroup,
} from '../gtasks';
export { preloadGoogle } from '../export/gis';
