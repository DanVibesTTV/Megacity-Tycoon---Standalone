import { android } from './platform.js';

// "Send feedback" for test players: opens the feedback Google Form in the player's own browser.
//
// The one place the form link lives. To swap forms, paste the new link here (the "Send form" link,
// or a pre-filled link from tools/feedback/create-feedback-form.gs). Leave it empty and the
// feedback buttons are hidden.
//
// {version} anywhere in the link (or %7Bversion%7D, as Google writes it in a pre-filled link) is
// replaced with the game version when the form opens, so answers say which build was played.
export const FEEDBACK_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSez-0w6Lf1yRoaQFoOLaQeIIuzEgpZ1_Ydaspvd9bw0QlBXQg/viewform?usp=pp_url&entry.1294431788=%7Bversion%7D';

export function hasFeedbackForm() {
  return /^https:\/\//.test(FEEDBACK_FORM_URL);
}

export function feedbackUrl(version, url = FEEDBACK_FORM_URL) {
  const v = encodeURIComponent(version || 'unknown');
  return url.replace(/\{version\}|%7Bversion%7D/gi, v);
}

// Desktop app: the system's default browser (the game window never shows web pages).
// Browser build: a new tab.
export async function openFeedback() {
  if (!hasFeedbackForm()) return false;
  const desktop = window.megacityDesktop;
  if (desktop?.openExternal) {
    const version = await desktop.version?.().catch(() => '') ?? '';
    return desktop.openExternal(feedbackUrl(version));
  }
  if (android) return android.openExternal(feedbackUrl(`${android.version()} (Android)`)), true;
  window.open(feedbackUrl('browser'), '_blank', 'noopener');
  return true;
}
