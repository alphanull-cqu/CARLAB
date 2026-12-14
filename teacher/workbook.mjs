// Runtime export for an offline Windows host. No Excel installation or network required.
import { strToU8, zipSync } from 'fflate'
import { subjects, standing } from '../src/grades.ts'
const ns = 'http://schemas.openxmlformats.org/'
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const sheetNS = ns + 'spreadsheetml/2006/main'
const esc = (v) =>
  String(v)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const letter = (i) => String.fromCharCode(66 + i)
const secs = (n) => (n ? n / 120 : null)
const styles = (widths) => `<styleSheet xmlns="${sheetNS}">
<numFmts count="${1 + widths.length}"><numFmt numFmtId="164" formatCode="0.000"/>${widths.map((n, i) => '<numFmt numFmtId="' + (165 + i) + '" formatCode="' + '0'.repeat(n) + '"/>').join('')}</numFmts>
<fonts count="4">${[
  ['183449', 10],
  ['133951', 14],
  ['FFFFFF', 10],
  ['067066', 10],
]
  .map(
    ([c, s], i) =>
      '<font>' +
      (i ? '<b/>' : '') +
      '<sz val="' +
      s +
      '"/><color rgb="FF' +
      c +
      '"/><name val="Helvetica Neue"/></font>',
  )
  .join('')}</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['163C53', 'EFF6F8', 'DAF3EB'].map((c) => '<fill><patternFill patternType="solid"><fgColor rgb="FF' + c + '"/><bgColor indexed="64"/></patternFill></fill>').join('')}</fills>
<borders count="2"><border/><border><bottom style="thin"><color rgb="FF148574"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${11 + widths.length * 2}">${[
  [0, 0],
  [1, 0, 0, 1],
  [3, 0],
  [2, 2],
  [0, 0],
  [0, 3],
  [0, 0, 164],
  [0, 3, 164],
  [3, 4, 164],
  [0, 0, 49],
  [0, 3, 49],
  ...widths.flatMap((_, i) => [
    [0, 0, 165 + i],
    [0, 3, 165 + i],
  ]),
]
  .map(
    ([f, b, n = 0, l = 0], i) =>
      '<xf fontId="' +
      f +
      '" fillId="' +
      b +
      '" borderId="' +
      l +
      '" numFmtId="' +
      n +
      '" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" horizontal="' +
      (i === 1 || i === 2 ? 'left' : n === 164 ? 'right' : 'center') +
      '" shrinkToFit="1"/></xf>',
  )
  .join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
function sheet({ title, note, cols, rows, widths, time, text, total }, digits) {
  const end = letter(cols.length - 1),
    last = 5 + rows.length
  const cell = (ref, s, v, formula) => {
    const c = '<c r="' + ref + '" s="' + s + '"'
    if (formula)
      return c + (v == null ? ' t="str"' : '') + '><f>' + formula + '</f><v>' + (v ?? '') + '</v></c>'
    if (v == null) return c + '/>'
    return typeof v === 'number'
      ? c + '><v>' + v + '</v></c>'
      : c + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>'
  }
  const line = (r, c, h = 18) => '<row r="' + r + '" ht="' + h + '" customHeight="1">' + c + '</row>'
  const range = 'B5:' + end + last
  return `<worksheet xmlns="${sheetNS}">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="B2:${end}${last}"/>
  <sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="4" ySplit="5" topLeftCell="E6" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="14"/>
  <cols>${[2.5, ...widths].map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('')}</cols>
  <sheetData>
  ${line(2, cell('B2', 1, title), 26)}
  ${line(3, cell('B3', 2, note), 20)}
  ${line(5, cols.map((v, i) => cell(letter(i) + '5', 3, v)).join(''), 24)}
  ${rows
    .map((row, j) => {
      const r = j + 6
      return line(
        r,
        row
          .map((v, i) => {
            const d = i === 1 && /^0\d+$/.test(v) ? digits.indexOf(v.length) : -1
            const s =
              d >= 0
                ? 11 + d * 2 + (j % 2)
                : i === total
                  ? 8
                  : (time.includes(i) ? 6 : text.includes(i) ? 9 : 4) + (j % 2)
            return cell(
              letter(i) + r,
              s,
              v,
              i === total ? 'IF(COUNT(F' + r + ':K' + r + ')=6,SUM(F' + r + ':K' + r + '),"")' : null,
            )
          })
          .join(''),
      )
    })
    .join('')}
  </sheetData>
  <autoFilter ref="${range}"/>
  <mergeCells count="2"><mergeCell ref="B2:${end}2"/><mergeCell ref="B3:${end}3"/></mergeCells>
  <printOptions horizontalCentered="1"/>
  <pageMargins left="0.25" right="0.25" top="0.45" bottom="0.45" header="0.18" footer="0.18"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
  <headerFooter><oddFooter>&amp;LCARLAB 3.1&amp;R&amp;P / &amp;N</oddFooter></headerFooter></worksheet>`
}
const date = (ts) => new Date(ts).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
export function workbook(course, members, history) {
  const list = standing(members, -1)
  const ranks = subjects.map(
    (_, i) => new Map(standing(members, i).map(({ row, rank }) => [row.seat, rank || null])),
  )
  const summary = course.name + '   /   ' + date(Date.now()) + '  北京时间'
  const sheets = [
    {
      name: '班级成绩',
      note:
        summary +
        '   ·   已入班 ' +
        members.length +
        ' 人，六项通过 ' +
        list.filter((x) => x.rank).length +
        ' 人。空白表示未收到有效成绩，单位为秒。',
      cols: ['综合名次', '学号', '姓名', '通过项数', ...subjects, '综合用时', '最后收件时间'],
      widths: [12, 20, 16, 12, 13, 13, 13, 13, 13, 13, 15, 24],
      time: [4, 5, 6, 7, 8, 9],
      text: [1],
      total: 10,
      rows: list.map(({ row: r, score, rank, count }) => [
        rank || null,
        r.no,
        r.name,
        count,
        ...r.times.map(secs),
        secs(score),
        r.last ? date(r.last) : '',
      ]),
    },
    {
      name: '单项排名',
      note: summary + '   ·   按 120 Hz 仿真步数排名。同成绩并列，未提交的项目不排名。',
      cols: ['综合名次', '学号', '姓名', ...subjects],
      widths: [13, 20, 18, 16, 16, 16, 16, 16, 16],
      time: [],
      text: [1],
      rows: list.map(({ row: r, rank }) => [rank || null, r.no, r.name, ...ranks.map((m) => m.get(r.seat))]),
    },
    {
      name: '提交记录',
      note: summary + '   ·   每次有效提交对应一行。多工况按同次挑战累计，收件编号对应主机内的原始报告。',
      cols: [
        '收件编号',
        '学号',
        '姓名',
        '任务',
        '用时（秒）',
        '仿真步数',
        '个人最佳',
        '收件时间',
        '程序 SHA-256',
      ],
      widths: [13, 20, 16, 15, 15, 13, 12, 24, 72],
      time: [4],
      text: [1, 8],
      rows: history.map(({ id, member: r, stage, steps, received, hash }) => [
        id,
        r.no,
        r.name,
        subjects[stage],
        secs(steps),
        steps,
        r.times[stage] === steps ? '是' : '',
        date(received),
        hash,
      ]),
    },
  ]
  const files = {}
  const add = (path, content) => {
    files[path] = strToU8(xml + content)
  }
  const rel = (items) =>
    '<Relationships xmlns="' +
    ns +
    'package/2006/relationships">' +
    items
      .map(
        ([type, target], i) =>
          '<Relationship Id="rId' +
          (i + 1) +
          '" Type="' +
          ns +
          'officeDocument/2006/relationships/' +
          type +
          '" Target="' +
          target +
          '"/>',
      )
      .join('') +
    '</Relationships>'
  add('_rels/.rels', rel([['officeDocument', 'xl/workbook.xml']]))
  add(
    'xl/_rels/workbook.xml.rels',
    rel([
      ...sheets.map((_, i) => ['worksheet', 'worksheets/sheet' + (i + 1) + '.xml']),
      ['styles', 'styles.xml'],
    ]),
  )
  add(
    '[Content_Types].xml',
    '<Types xmlns="' +
      ns +
      'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [
        ['workbook', 'sheet.main'],
        ['styles', 'styles'],
        ...sheets.map((_, i) => ['worksheets/sheet' + (i + 1), 'worksheet']),
      ]
        .map(
          ([path, t]) =>
            '<Override PartName="/xl/' +
            path +
            '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' +
            t +
            '+xml"/>',
        )
        .join('') +
      '</Types>',
  )
  add(
    'xl/workbook.xml',
    `<workbook xmlns="${sheetNS}" xmlns:r="${ns}officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => '<sheet name="' + s.name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('')}</sheets><definedNames>${sheets.map((s, i) => '<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">\'' + s.name + "'!$1:$5</definedName>").join('')}</definedNames><calcPr calcId="191029" calcMode="autoNoTable" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>`,
  )
  const digits = Array.from(new Set(members.filter((m) => /^0\d+$/.test(m.no)).map((m) => m.no.length)))
  add('xl/styles.xml', styles(digits))
  sheets.forEach((s, i) =>
    add(
      'xl/worksheets/sheet' + (i + 1) + '.xml',
      sheet({ ...s, title: 'CARLAB    /    ' + s.name + '     ·     ' + course.name }, digits),
    ),
  )
  return zipSync(files, { level: 5 })
}
