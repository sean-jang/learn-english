// Settings that ship with the app. Nothing here is secret: an OAuth
// client ID is public by design, and the spreadsheet ID is entered in
// the app's settings and kept only on the phone.
export const config = {
  // Google Cloud Console > APIs & Services > Credentials >
  // OAuth client ID > "Web application". Add the app's URL as an
  // authorized JavaScript origin and as an authorized redirect URI.
  googleClientId: '',
  scope: 'https://www.googleapis.com/auth/spreadsheets',
  // Hour (Asia/Seoul) for the daily review reminder in the calendar file.
  reviewReminderHour: 20,
};

const SPREADSHEET_KEY = 'spreadsheetId';

export function spreadsheetId() {
  return localStorage.getItem(SPREADSHEET_KEY) ?? '';
}

export function setSpreadsheetId(value) {
  localStorage.setItem(SPREADSHEET_KEY, value.trim());
}
