import type { FileText, Source } from './types'

/** Turns a document into text that code can search. Scans have no text layer and are marked as such. */
export async function readFile(name: string, bytes: Uint8Array): Promise<FileText> {
  if (/\.pdf$/i.test(name)) {
    const { getDocumentProxy } = await import('unpdf')
    const pdf = await getDocumentProxy(new Uint8Array(bytes))
    let text = ''
    const tiny: string[] = []
    for (let p = 1; p <= pdf.numPages; p++) {
      const { items } = await (await pdf.getPage(p)).getTextContent()
      for (const i of items as any[]) {
        if (typeof i.str !== 'string') continue
        text += i.str + (i.hasEOL ? '\n' : ' ')
        if (i.str.trim() && Math.hypot(i.transform[2], i.transform[3]) < 5) tiny.push(i.str.trim())
      }
      text += '\n'
    }
    return { kind: 'pdf', text, scan: !text.trim(), tiny: tiny.length ? [tiny.join(' ')] : [] }
  }
  if (/\.xlsx$/i.test(name)) {
    const { default: Excel } = await import('exceljs')
    const wb = new Excel.Workbook()
    await wb.xlsx.load(Buffer.from(bytes) as any)
    const sheets = wb.worksheets.map((ws) => {
      const rows: (string | number | null)[][] = []
      for (let r = 1; r <= Math.min(ws.rowCount, 3000); r++) {
        const row: (string | number | null)[] = []
        for (let c = 1; c <= Math.min(ws.columnCount, 60); c++) {
          let v: any = ws.getCell(r, c).value
          if (v && typeof v === 'object')
            v =
              v instanceof Date
                ? v.toISOString().slice(0, 10)
                : 'result' in v || 'formula' in v
                  ? (v.result ?? null)
                  : (v.richText?.map((t: any) => t.text).join('') ?? v.text ?? null)
          row.push(typeof v === 'boolean' ? String(v) : typeof v === 'object' ? null : (v ?? null))
        }
        rows.push(row)
      }
      return { name: ws.name, rows }
    })
    return {
      kind: 'sheet',
      text: sheets.map((s) => s.rows.map((r) => r.filter((v) => v !== null).join(' ')).join('\n')).join('\n'),
      scan: false,
      tiny: [],
      sheets,
    }
  }
  return { kind: 'text', text: new TextDecoder().decode(bytes), scan: false, tiny: [] }
}

export const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** What to tell an agent whose quote was not found: a wrong file name and a wrong quote need different fixes. */
export const notFound = (names: string[], file: string) =>
  names.includes(file)
    ? `the quote is not in ${file}. Copy it exactly.`
    : `there is no file called "${file}". Use one of: ${names.join(', ')}.`
/** Confirms that a quoted passage really is in the document it is credited to. */
export function checkQuote(
  files: { name: string; read: FileText }[],
  file: string,
  quote: string,
): Source['check'] {
  const f = files.find((x) => x.name === file)
  if (!f || !squash(quote)) return 'not_found'
  if (f.read.scan) return 'scan'
  return squash(f.read.text).includes(squash(quote)) ? 'matched' : 'not_found'
}
