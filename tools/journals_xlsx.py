#!/usr/bin/env python3
"""Собирает docs/journals.xlsx из таблиц в docs/*.md: каждая таблица — отдельный лист.

Источник правды — md-файлы; после правки журналов запустить:  python3 tools/journals_xlsx.py
Только стандартная библиотека. После записи файл читается обратно и сверяется с md.
"""
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / 'docs'
OUT = DOCS / 'journals.xlsx'
SOURCES = ['interviews.md', 'hypotheses.md', 'testing.md', 'meetings.md']
# заголовок над таблицей → имя листа (Excel: до 31 знака)
SHEETS = {
    'Журнал интервью': 'Интервью',
    'Гипотезы и что узнали': 'Гипотезы',
    'Раунд 1 — 13.12.2026': 'Тест — раунд 1',
    'SUS': 'Тест — SUS',
    'Три главные проблемы и исправления': 'Тест — проблемы',
    'Раунд 2 — 14.12.2026': 'Тест — раунд 2',
    'Журнал встреч пилотного класса': 'Встречи',
    'Метрика по дням': 'Метрика по дням',
}
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
STAMP = (2026, 12, 13, 0, 0, 0)  # постоянная дата внутри zip: файл не меняется без изменения журналов


def clean(cell):
    cell = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'\1 (\2)', cell)
    return cell.replace('**', '').replace('`', '').strip()


def md_tables(path):
    lines = path.read_text(encoding='utf-8').split('\n')
    heading, i, found = path.stem, 0, []
    sep = re.compile(r'^\|\s*:?-{3,}')
    while i < len(lines):
        m = re.match(r'^#{1,3}\s+(.+)', lines[i])
        if m:
            heading = m.group(1).strip()
        if lines[i].startswith('|') and i + 1 < len(lines) and sep.match(lines[i + 1]):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                if not sep.match(lines[i]):
                    rows.append([clean(c) for c in lines[i].strip().strip('|').split('|')])
                i += 1
            found.append((heading, rows))
            continue
        i += 1
    return found


def col(j):
    s, n = '', j + 1
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def cell_xml(ref, v, style):
    if re.fullmatch(r'-?\d+(\.\d+)?', v):
        return f'<c r="{ref}" s="{style}"><v>{v}</v></c>'
    return f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{escape(v)}</t></is></c>'


def sheet_xml(rows):
    ncol = max(len(r) for r in rows)
    widths = [min(60, max(8, 1.1 * max((len(r[j]) if j < len(r) else 0) for r in rows) + 2)) for j in range(ncol)]
    cols = ''.join(f'<col min="{j + 1}" max="{j + 1}" width="{w:.1f}" customWidth="1"/>' for j, w in enumerate(widths))
    data = ''.join(
        f'<row r="{i + 1}">' + ''.join(cell_xml(f'{col(j)}{i + 1}', v, 1 if i == 0 else 2) for j, v in enumerate(r) if v) + '</row>'
        for i, r in enumerate(rows))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<worksheet xmlns="{NS}"><sheetViews><sheetView workbookViewId="0">'
            '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            f'<sheetFormatPr defaultRowHeight="15"/><cols>{cols}</cols><sheetData>{data}</sheetData></worksheet>')


STYLES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          f'<styleSheet xmlns="{NS}">'
          '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
          '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
          '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
          '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
          '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>'
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>'
          '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')


def build():
    sheets = []
    for name in SOURCES:
        for heading, rows in md_tables(DOCS / name):
            title = SHEETS.get(heading, heading)
            title = re.sub(r'[\[\]:*?/\\]', ' ', title)[:31]
            if any(t == title for t, _ in sheets):
                sys.exit(f'повтор имени листа: {title}')
            sheets.append((title, rows))
    n = len(sheets)
    files = {
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            + ''.join(f'<Override PartName="/xl/worksheets/sheet{k}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for k in range(1, n + 1))
            + '</Types>',
        '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>',
        'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<workbook xmlns="{NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
            + ''.join(f'<sheet name="{escape(t)}" sheetId="{k}" r:id="rId{k}"/>' for k, (t, _) in enumerate(sheets, 1))
            + '</sheets></workbook>',
        'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + ''.join(f'<Relationship Id="rId{k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{k}.xml"/>' for k in range(1, n + 1))
            + f'<Relationship Id="rId{n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            '</Relationships>',
        'xl/styles.xml': STYLES,
    }
    for k, (_, rows) in enumerate(sheets, 1):
        files[f'xl/worksheets/sheet{k}.xml'] = sheet_xml(rows)
    with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
        for path, body in files.items():
            info = zipfile.ZipInfo(path, STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, body.encode('utf-8'))
    return sheets


def verify(sheets):
    """Читает xlsx обратно: каждый XML разбирается, ячейки листов совпадают с таблицами md."""
    q = lambda tag: f'{{{NS}}}{tag}'
    with zipfile.ZipFile(OUT) as z:
        for part in z.namelist():
            ET.fromstring(z.read(part))
        names = [s.get('name') for s in ET.fromstring(z.read('xl/workbook.xml')).iter(q('sheet'))]
        assert names == [t for t, _ in sheets], names
        for k, (title, rows) in enumerate(sheets, 1):
            got = {}
            for c in ET.fromstring(z.read(f'xl/worksheets/sheet{k}.xml')).iter(q('c')):
                v = c.find(q('v'))
                got[c.get('r')] = v.text if v is not None else ''.join(t.text or '' for t in c.iter(q('t')))
            want = {f'{col(j)}{i + 1}': v for i, r in enumerate(rows) for j, v in enumerate(r) if v}
            assert got == want, f'{title}: ячейки не совпали'
    return sum(len(r) for _, r in sheets)


if __name__ == '__main__':
    sheets = build()
    rows = verify(sheets)
    print(f'{OUT.relative_to(ROOT)}: {len(sheets)} листов, {rows} строк, сверено с md')
