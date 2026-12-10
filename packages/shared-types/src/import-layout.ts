/**
 * Where a bank file's transactions start. Many exports open with a few lines
 * of preamble (account number, statement period, a title) before the column
 * names and the first transaction. Shared so the import wizard's suggestion
 * and the importer agree on how a file's lines are split.
 */

/** Looks like a date: 2024-01-31, 31/01/2024, 1.31.24, "Jan 31, 2024", "31 Jan 2024". */
const DATE_LIKE = /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}[ -](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ ,-]+\d{2,4}|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ .-]+\d{1,2},?[ -]+\d{2,4})(\s.*)?$/i;
/** Looks like an amount: 12, -12.50, 1,234.56, ($12.00), €3. */
const AMOUNT_LIKE = /^[-+(]?\s?[$€£]?\s?-?[\d,]*\.?\d+\)?$/;

const filled = (row: string[]) => row.filter((cell) => cell.trim() !== "");

/** A transaction line: a date somewhere, an amount somewhere, and at least three filled cells. */
export function looksLikeTransaction(row: string[] | undefined): boolean {
  if (!row) return false;
  const cells = filled(row).map((cell) => cell.trim());
  return cells.length >= 3 && cells.some((cell) => DATE_LIKE.test(cell)) && cells.some((cell) => AMOUNT_LIKE.test(cell) && !DATE_LIKE.test(cell));
}

/** A column-names line: mostly words (no dates or amounts), about as wide as the transactions under it. */
function looksLikeHeader(row: string[] | undefined, dataRow: string[]): boolean {
  if (!row) return false;
  const cells = filled(row).map((cell) => cell.trim());
  if (cells.length < 2 || cells.length < filled(dataRow).length - 1) return false;
  return cells.every((cell) => !DATE_LIKE.test(cell) && !AMOUNT_LIKE.test(cell));
}

export interface DataStart {
  /** Lines before the column names, or before the first transaction when there are none. */
  skipRows: number;
  hasHeader: boolean;
  /** Zero-based line of the first transaction. */
  firstTransactionLine: number;
}

/**
 * Suggests where the transactions start: the first line that looks like a
 * transaction and is followed by another (so a lone "Statement date … Balance
 * …" line isn't mistaken for one), and whether the line just above it holds
 * column names. Falls back to "starts on line 1" when nothing looks like a
 * transaction.
 */
export function detectDataStart(rows: string[][]): DataStart {
  const first = rows.findIndex((row, i) => looksLikeTransaction(row) && (i === rows.length - 1 || looksLikeTransaction(rows[i + 1])));
  if (first === -1) {
    // Nothing looks like a full transaction: line 1 is column names only if line 2 has a date or an amount.
    const hasValue = (row: string[] | undefined) => !!row?.some((cell) => DATE_LIKE.test(cell.trim()) || AMOUNT_LIKE.test(cell.trim()));
    const hasHeader = rows.length > 1 && !hasValue(rows[0]) && hasValue(rows[1]);
    return { skipRows: 0, hasHeader, firstTransactionLine: hasHeader ? 1 : 0 };
  }
  const hasHeader = first > 0 && looksLikeHeader(rows[first - 1], rows[first]);
  return { skipRows: hasHeader ? first - 1 : first, hasHeader, firstTransactionLine: first };
}

/** Splits a file's lines by a profile's layout: skip the preamble, then the column names (if any), then data. */
export function splitProfileRows(rows: string[][], skipRows: number, hasHeader: boolean): { headerRow: string[] | null; dataRows: string[][] } {
  const body = rows.slice(skipRows);
  return hasHeader ? { headerRow: body[0] ?? null, dataRows: body.slice(1) } : { headerRow: null, dataRows: body };
}
