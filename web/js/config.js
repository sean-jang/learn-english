// Settings that ship with the app. Nothing here is secret: an OAuth
// client ID is public by design, and the spreadsheet ID is entered in
// the app's settings and kept only on the phone.
export const config = {
  // Google Cloud Console > APIs & Services > Credentials >
  // OAuth client ID > "Web application". Add the app's URL as an
  // authorized JavaScript origin and as an authorized redirect URI.
  googleClientId:
    '872016911218-efsve5s21l38g1v252r07hdo8t5suqph.apps.googleusercontent.com',
  scope: 'https://www.googleapis.com/auth/spreadsheets',
  // Hour (Asia/Seoul) for the daily review reminder in the calendar file.
  reviewReminderHour: 20,
  // Most review cards per day; settings can change it (0 = no limit).
  defaultDailyReviewLimit: 20,
  // Of those, most never-reviewed cards per day.
  newCardsPerDay: 5,
};

const SPREADSHEET_KEY = 'spreadsheetId';

export function spreadsheetId() {
  return localStorage.getItem(SPREADSHEET_KEY) ?? '';
}

export function setSpreadsheetId(value) {
  localStorage.setItem(SPREADSHEET_KEY, value.trim());
}

const LIMIT_KEY = 'dailyReviewLimit';

export function dailyReviewLimit() {
  const saved = localStorage.getItem(LIMIT_KEY);
  const value = saved === null ? config.defaultDailyReviewLimit
    : parseInt(saved, 10);
  return Number.isFinite(value) && value >= 0
    ? value : config.defaultDailyReviewLimit;
}

export function setDailyReviewLimit(value) {
  const number = parseInt(value, 10);
  if (Number.isFinite(number) && number >= 0) {
    localStorage.setItem(LIMIT_KEY, String(number));
  }
}

/** New cards started today, kept on this phone only. */
export function newDoneToday(today) {
  return parseInt(localStorage.getItem(`newReviewed:${today}`) ?? '0', 10);
}

export function countNewDone(today) {
  localStorage.setItem(`newReviewed:${today}`,
    String(newDoneToday(today) + 1));
}
