import "server-only";
import * as XLSX from "xlsx";
import { sepFiscalTimestamp } from "./sep-automation-policy";
import type { SepCredentials } from "./sep-secrets";
import { SepError, withSepTransport, type SepTransport } from "./sep-transport";
export { SepError } from "./sep-transport";
export type SepCell = { columnName: string; value?: unknown; valueDisplay?: unknown; valueDisplayLocal?: unknown };
export type SepRow = { tableRowCells: SepCell[] };
export type SepTable = {
  rowCount: number; tableRows: SepRow[];
  tableColumns: { columnName: string; viewDisabled?: boolean }[];
  exportExcelFromBackend?: boolean;
};

export function sepDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new SepError("INVALID_PERIOD");
  const [, year, month, day] = match;
  const time = Date.UTC(Number(year), Number(month) - 1, Number(day));
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new SepError("INVALID_PERIOD");
  return { time, displayed: `${day}.${month}.${year}` };
}
export function sepPeriod(from: string, to: string) {
  const start = sepDate(from), end = sepDate(to);
  if (start.time > end.time || end.time - start.time > 365 * 86400000) throw new SepError("INVALID_PERIOD");
  return { start, end, filters: [{ name: "IVS_FISCAL_DATE", value: `${start.displayed}-${end.displayed}`, valueList: null, exactFilter: false }] };
}
function tableResponse(value: unknown): SepTable {
  if (!Array.isArray(value) || value.length !== 1) throw new SepError("UNKNOWN_TABLE_FORMAT");
  const table = value[0] as SepTable;
  if (!table || !Array.isArray(table.tableRows) || !Array.isArray(table.tableColumns)) throw new SepError("UNKNOWN_TABLE_FORMAT");
  if (!/^\d+$/.test(String(table.rowCount)) || Number(table.rowCount) > 10000) throw new SepError("INVALID_ROW_COUNT");
  if (table.tableRows.some(row => !Array.isArray(row.tableRowCells))) throw new SepError("UNKNOWN_TABLE_FORMAT");
  return table;
}
function rowKey(row: SepRow) {
  const key = row.tableRowCells.find(cell => cell.columnName === "IVS_FIC")?.value;
  if (typeof key !== "string" || !key.trim()) throw new SepError("MISSING_INVOICE_ID");
  return key.trim().toLowerCase();
}
function shown(cell: SepCell | undefined) { return cell?.valueDisplayLocal ?? cell?.valueDisplay ?? cell?.value ?? ""; }

// A direct export replaces pages 2..N. Check the actual workbook, including
// rows outside the preview, before exposing it to either download or import.
function validateSepExport(bytes: Buffer, table: SepTable, from: string, to: string) {
  if (bytes.length < 4 || bytes.readUInt32BE(0) !== 0x504b0304) throw new SepError("INVALID_EXCEL_RESPONSE");
  const book = XLSX.read(bytes, { type: "buffer", cellDates: false });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet?.["!ref"] || book.SheetNames.length !== 1 || book.Workbook?.WBProps?.date1904) {
    throw new SepError("INVALID_EXCEL_RESPONSE");
  }
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  if (range.e.r > 10000 || range.e.c > 255) throw new SepError("INVALID_EXCEL_RESPONSE");
  const [header, ...rows] = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: false });
  if (rows.length !== Number(table.rowCount)) throw new SepError("EXCEL_ROW_COUNT_MISMATCH");
  const [fic, iic, date, status] = ["JIKR", "IKOF računa", "Datum fiskalizovanja", "Status"].map(name => {
    const index = header?.indexOf(name) ?? -1;
    if (index < 0 || header.lastIndexOf(name) !== index) throw new SepError("MISSING_EXPORT_COLUMNS");
    return index;
  });
  const identities = new Map<string, string>();
  const ikofs = new Set<string>();
  for (const row of rows) {
    const jikr = String(row[fic] ?? "").trim().toLowerCase();
    const ikof = String(row[iic] ?? "").trim().toUpperCase();
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(jikr) || !/^[0-9A-F]{32}$/.test(ikof)) {
      throw new SepError("INVALID_EXCEL_ID");
    }
    if (!String(row[status] ?? "").trim()) throw new SepError("INVALID_EXCEL_RESPONSE");
    if (identities.has(jikr) || ikofs.has(ikof)) throw new SepError("DUPLICATE_EXCEL_ID");
    identities.set(jikr, ikof);
    ikofs.add(ikof);
    let day: string;
    try { day = sepFiscalTimestamp(row[date]).day; }
    catch { throw new SepError("UNVERIFIED_FISCAL_DATE"); }
    if (day < from || day > to) throw new SepError("SEP_FILTER_NOT_APPLIED");
  }
  // Order can differ. A changed selection with the same count must not pass.
  for (const row of table.tableRows) {
    const ikof = identities.get(rowKey(row));
    const previewIic = row.tableRowCells.find(cell => cell.columnName === "IVS_IIC")?.value;
    if (!ikof || (previewIic && ikof !== String(previewIic).trim().toUpperCase())) {
      throw new SepError("TABLE_CHANGED_RETRY");
    }
  }
}

// This is the same read-only flow used by SEP's public application. No registration calls.
export async function exportSepExcel(transport: SepTransport, pib: string, jmbg: string, from: string, to: string) {
  if (!/^\d{8}$/.test(pib) || !/^\d{13}$/.test(jmbg)) throw new SepError("INVALID_IDENTIFIERS");
  const period = sepPeriod(from, to);
  if (await transport("/eficg/api/checkIfCertificateExists", {}, { form: true }) !== true) throw new SepError("CERTIFICATE_NOT_REGISTERED");
  if (await transport("/eficg/api/checkIfTaxpayerExists", { pib }, { form: true }) !== true) throw new SepError("TAXPAYER_NOT_REGISTERED");
  if (await transport("/eficg/api/checkIfAuthorizedRepresentative", { pib, JMBG: jmbg }, { form: true }) !== true) throw new SepError("NOT_AUTHORIZED");
  await transport("/kickstart/login", { username: pib, password: null });
  const payload = (page: number) => ({
    entityEnum: "INVOICES_FIS", masterEntityEnum: null, masterTablePkColumnValue: null,
    page, perPage: 10, sortParams: null, filterColumnDataList: period.filters,
    filterAllValue: null, exactFilter: null, redirectedEntityPk: null,
  });
  const table = tableResponse(await transport("/eficg/api/tables", payload(1)));
  const total = Number(table.rowCount), rows = [...table.tableRows];
  const seen = new Set(rows.map(rowKey));
  if (seen.size !== rows.length) throw new SepError("PAGINATION_INCONSISTENT");
  const direct = table.exportExcelFromBackend === true;
  if (rows.length > total || (total > 0 && !rows.length)) throw new SepError("PAGINATION_INCONSISTENT");
  let page = 1;
  while (!direct && rows.length < total) {
    const next = tableResponse(await transport("/eficg/api/tables", payload(++page)));
    if (Number(next.rowCount) !== total) throw new SepError("TABLE_CHANGED_RETRY");
    if (!next.tableRows.length) throw new SepError("PAGINATION_INCONSISTENT");
    for (const row of next.tableRows) {
      const id = rowKey(row);
      if (seen.has(id)) throw new SepError("PAGINATION_INCONSISTENT");
      seen.add(id); rows.push(row);
    }
  }
  if (!direct && rows.length !== total) throw new SepError("ROW_COUNT_MISMATCH");
  for (const row of rows) {
    const date = String(shown(row.tableRowCells.find(cell => cell.columnName === "IVS_FISCAL_DATE"))).slice(0, 10);
    if (!/^\d{2}\.\d{2}\.\d{4}$/.test(date)) throw new SepError("UNVERIFIED_FISCAL_DATE");
    const time = sepDate(`${date.slice(6)}-${date.slice(3, 5)}-${date.slice(0, 2)}`).time;
    if (time < period.start.time || time > period.end.time) throw new SepError("SEP_FILTER_NOT_APPLIED");
  }
  const dictionary = await transport("/kickstart/api/getI18n", null, { get: true }) as { locales?: { ME?: Record<string, string> } };
  const locale = dictionary?.locales?.ME ?? {};
  const columns = table.tableColumns.filter(column => !column.viewDisabled);
  if (!columns.length) throw new SepError("MISSING_EXPORT_COLUMNS");
  const label = (name: string) => locale[`INVOICES_FIS.${name}`] ?? name;
  let excel: Buffer;
  if (direct) {
    const response = await transport("/eficg/api/getExcel", {
      ...payload(1), page: null, perPage: null,
      visibleColumnNameTranslations: columns.map(column => ({ name: column.columnName, value: label(column.columnName), exactFilter: false })),
    }, { binary: true });
    if (!Buffer.isBuffer(response)) throw new SepError("INVALID_EXCEL_RESPONSE");
    try {
      validateSepExport(response, table, from, to);
    } catch (error) {
      response.fill(0);
      throw error instanceof SepError ? error : new SepError("INVALID_EXCEL_RESPONSE");
    }
    excel = response;
  } else {
    const values = rows.map(row => columns.map(column => {
      const value = shown(row.tableRowCells.find(cell => cell.columnName === column.columnName));
      return typeof value === "string" ? locale[value] ?? value : value;
    }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([columns.map(column => label(column.columnName)), ...values]), "data");
    excel = XLSX.write(book, { bookType: "xlsx", type: "buffer" });
  }
  return { excel, count: total };
}

export async function downloadSepExcel(credentials: SepCredentials, pib: string, from: string, to: string) {
  sepPeriod(from, to);
  const pfx = Buffer.from(credentials.pfx, "base64");
  try {
    return await withSepTransport("production", pfx, credentials.password, async transport => {
      const steps: Record<string, string> = {
        "/eficg/api/checkIfCertificateExists": "provjera sertifikata",
        "/eficg/api/checkIfTaxpayerExists": "provjera firme",
        "/eficg/api/checkIfAuthorizedRepresentative": "provjera ovlašćenja",
        "/kickstart/api/getI18n": "preuzimanje naziva kolona",
        "/eficg/api/getExcel": "preuzimanje Excel dokumenta"
      };
      let step = "otvaranje SEP sesije";
      let page = 0;
      const tracked: SepTransport = async (path, data, options) => {
        step = path === "/eficg/api/tables" ? `čitanje računa, strana ${++page}` :
          steps[path] ?? "prijava firme";
        return transport(path, data, options);
      };
      try {
        await transport("/kickstart/login", { username: null, password: null });
        return await exportSepExcel(tracked, pib, credentials.jmbg, from, to);
      } catch (error) {
        if (error instanceof SepError) throw new SepError(error.code, step);
        throw new SepError("INVALID_RESPONSE", step);
      }
    });
  } finally { pfx.fill(0); }
}
