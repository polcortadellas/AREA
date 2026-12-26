import type { dashboardErrorKey } from './errors';

/**
 * Messages after an action are kept as an i18n key, not as text, so the ones
 * already on screen follow a language switch.
 */
export type Feedback = {
  key:
    | 'dashboard.feedback.resumed'
    | 'dashboard.feedback.paused'
    | 'dashboard.feedback.deleted'
    | 'dashboard.feedback.triggered'
    | 'dashboard.dead.replayPending';
  /** Name of the workflow, for the messages that show it. */
  name?: string;
};

export type ActionErrorKey = ReturnType<typeof dashboardErrorKey>;
