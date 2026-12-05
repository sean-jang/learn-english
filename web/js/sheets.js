// Reads and writes the seven tabs by header name through the Sheets v4
// REST API. Mirrors english_learning/sheets.py and the old iOS client.
import { expireToken, token } from './auth.js';

const CHECKBOX_COLUMNS = new Set(['is_hidden']);

export class SheetsError extends Error {}

export function columnLetter(index) {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** Turn a values grid into {headers, rows}, rows keyed by header. */
export function toTab(values) {
  const [headers = [], ...body] = values ?? [];
  const rows = body.map((cells) => Object.fromEntries(
    headers.map((h, i) => [h, i < cells.length ? String(cells[i]) : ''])));
  return { headers, rows };
}

/**
 * The batchUpdate `data` entries for writing `cells` ({keyValue:
 * {column: value}}) into rows found by `key` in a freshly read tab.
 */
export function updateRanges(sheet, tab, key, cells) {
  const data = [];
  for (const [value, row] of Object.entries(cells)) {
    const index = tab.rows.findIndex((r) => r[key] === value);
    if (index < 0) {
      throw new SheetsError(`${sheet}에서 ${value} 행을 찾지 못했습니다.`);
    }
    for (const [column, cellValue] of Object.entries(row)) {
      const col = tab.headers.indexOf(column);
      if (col < 0) {
        throw new SheetsError(
          `${sheet}에 ${column} 컬럼이 없습니다. `
          + 'Mac에서 init-sheets를 실행해 주세요.');
      }
      data.push({
        range: `'${sheet}'!${columnLetter(col)}${index + 2}`,
        values: [[CHECKBOX_COLUMNS.has(column)
          ? String(cellValue).toUpperCase() === 'TRUE' : cellValue]],
      });
    }
  }
  return data;
}

export class SheetsClient {
  constructor(spreadsheetId) {
    this.base = 'https://sheets.googleapis.com/v4/spreadsheets/'
      + encodeURIComponent(spreadsheetId);
  }

  async read(sheet) {
    const range = encodeURIComponent(`'${sheet}'`);
    const body = await this.send('GET', `${this.base}/values/${range}`);
    return toTab(body.values);
  }

  /**
   * Write cells into rows found by key, re-reading the tab first so a
   * row the batch added or moved meanwhile is still found by its key.
   */
  async update(sheet, key, cells) {
    const tab = await this.read(sheet);
    const data = updateRanges(sheet, tab, key, cells);
    if (data.length === 0) return;
    await this.send('POST', `${this.base}/values:batchUpdate`,
      { valueInputOption: 'RAW', data });
  }

  async send(method, url, body) {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token()}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status === 401) {
      expireToken();
      throw new SheetsError('Google 로그인이 만료되었습니다. 새로고침해 주세요.');
    }
    if (response.status === 404) {
      throw new SheetsError('스프레드시트 ID를 확인해 주세요.');
    }
    if (!response.ok) {
      throw new SheetsError(`Google Sheets 오류 (${response.status})`);
    }
    return response.json();
  }
}
