"""Office/PDF 标准库基础文本提取器（不依赖第三方解析包）。

支持：
- DOCX: zip + word/document.xml 的 w:t 文本；
- XLSX: zip + sharedStrings/worksheet 单元格；
- PDF: 基础 text operator（Tj/TJ/引号）与 FlateDecode stream。

复杂版式、扫描件、加密文档、字体 CMap/CID 映射不在本模块能力内；
调用方应如实报告空文本/警告，不生成伪解析结果。
"""

from __future__ import annotations

import re
import zipfile
import zlib
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, List, Optional, Tuple

_LITERAL_RE = re.compile(rb"\((?:\\\\.|[^\\\\()])*\)", re.S)
_PDF_TEXT_OP_RE = re.compile(
    rb"(\((?:\\.|[^\\()])*\))\s*(?:Tj|')|\[(.*?)\]\s*TJ",
    re.S,
)
_PDF_STREAM_RE = re.compile(rb"stream\r?\n(.*?)\r?\nendstream", re.S)


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def extract_docx_text(path: Path) -> str:
    with zipfile.ZipFile(path) as zf:
        if "word/document.xml" not in zf.namelist():
            raise ValueError("DOCX 缺少 word/document.xml")
        root = ET.fromstring(zf.read("word/document.xml"))
    paragraphs: List[str] = []
    for node in root.iter():
        if _local_name(node.tag) != "p":
            continue
        parts = [
            child.text or ""
            for child in node.iter()
            if _local_name(child.tag) == "t"
        ]
        if parts:
            paragraphs.append("".join(parts))
    return "\n".join(paragraphs)


def _sheet_sort_key(name: str) -> int:
    match = re.search(r"(\d+)", Path(name).stem)
    return int(match.group(1)) if match else 0


def _column_index(cell_ref: str) -> int:
    letters = re.sub(r"[^A-Za-z]", "", cell_ref or "").upper()
    index = 0
    for letter in letters:
        index = index * 26 + (ord(letter) - ord("A") + 1)
    return max(0, index - 1)


def extract_xlsx_text(path: Path) -> str:
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        shared: List[str] = []
        if "xl/sharedStrings.xml" in names:
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.iter():
                if _local_name(si.tag) != "si":
                    continue
                shared.append(
                    "".join(
                        child.text or ""
                        for child in si.iter()
                        if _local_name(child.tag) == "t"
                    )
                )

        sheet_titles: List[str] = []
        if "xl/workbook.xml" in names:
            root = ET.fromstring(zf.read("xl/workbook.xml"))
            for node in root.iter():
                if _local_name(node.tag) == "sheet":
                    sheet_titles.append(str(node.attrib.get("name") or ""))

        sheet_files = sorted(
            (
                name
                for name in names
                if name.startswith("xl/worksheets/") and name.endswith(".xml")
            ),
            key=_sheet_sort_key,
        )
        sections: List[str] = []
        for idx, sheet_name in enumerate(sheet_files):
            root = ET.fromstring(zf.read(sheet_name))
            lines: List[str] = []
            for row in root.iter():
                if _local_name(row.tag) != "row":
                    continue
                cells: Dict[int, str] = {}
                for cell in list(row):
                    if _local_name(cell.tag) != "c":
                        continue
                    col = _column_index(str(cell.attrib.get("r") or ""))
                    cell_type = str(cell.attrib.get("t") or "")
                    value = ""
                    if cell_type == "inlineStr":
                        value = "".join(
                            node.text or ""
                            for node in cell.iter()
                            if _local_name(node.tag) == "t"
                        )
                    else:
                        raw_value: Optional[str] = None
                        for node in cell:
                            if _local_name(node.tag) == "v":
                                raw_value = node.text or ""
                                break
                        if cell_type == "s" and raw_value and raw_value.strip().isdigit():
                            shared_index = int(raw_value.strip())
                            value = shared[shared_index] if shared_index < len(shared) else ""
                        elif cell_type == "b" and raw_value is not None:
                            value = "TRUE" if raw_value.strip() == "1" else "FALSE"
                        else:
                            value = raw_value or ""
                    cells[col] = value
                if cells:
                    max_col = max(cells.keys())
                    lines.append(
                        "\t".join(cells.get(col, "") for col in range(max_col + 1))
                    )
            title = sheet_titles[idx] if idx < len(sheet_titles) else Path(sheet_name).stem
            sections.append(f"## Sheet: {title or Path(sheet_name).stem}\n" + "\n".join(lines))
        return "\n\n".join(sections)


def _decode_pdf_literal(raw: bytes) -> str:
    text = raw.decode("latin-1", errors="replace")
    escaped = {
        "n": "\n",
        "r": "\r",
        "t": "\t",
        "b": "\b",
        "f": "\f",
        "(": "(",
        ")": ")",
        "\\": "\\",
    }
    out: List[str] = []
    index = 0
    while index < len(text):
        char = text[index]
        if char != "\\":
            out.append(char)
            index += 1
            continue
        index += 1
        if index >= len(text):
            break
        next_char = text[index]
        if next_char in escaped:
            out.append(escaped[next_char])
            index += 1
        elif next_char in "01234567":
            digits = []
            while index < len(text) and len(digits) < 3 and text[index] in "01234567":
                digits.append(text[index])
                index += 1
            out.append(chr(int("".join(digits), 8)))
        elif next_char in "\r\n":
            if next_char == "\r" and index + 1 < len(text) and text[index + 1] == "\n":
                index += 1
            index += 1
        else:
            out.append(next_char)
            index += 1
    return "".join(out)


def _pdf_text_from_content(content: bytes) -> str:
    pieces: List[str] = []
    for match in _PDF_TEXT_OP_RE.finditer(content):
        if match.group(1):
            pieces.append(_decode_pdf_literal(match.group(1)[1:-1]))
        elif match.group(2):
            for literal in _LITERAL_RE.findall(match.group(2)):
                pieces.append(_decode_pdf_literal(literal[1:-1]))
    return "\n".join(piece for piece in pieces if piece.strip())


def extract_pdf_text(path: Path) -> str:
    data = path.read_bytes()
    texts: List[str] = []
    for stream in _PDF_STREAM_RE.findall(data):
        candidates = []
        try:
            candidates.append(zlib.decompress(stream))
        except Exception:
            pass
        candidates.append(stream)
        for candidate in candidates:
            text = _pdf_text_from_content(candidate)
            if text.strip():
                texts.append(text)
                break
    return "\n".join(texts)


def extract_document_text(path: Path) -> Tuple[str, str]:
    suffix = path.suffix.lower()
    if suffix == ".docx":
        return "docx", extract_docx_text(path)
    if suffix == ".xlsx":
        return "xlsx", extract_xlsx_text(path)
    if suffix == ".pdf":
        return "pdf", extract_pdf_text(path)
    raise ValueError(f"UNSUPPORTED_DOCUMENT_EXTENSION: {suffix or 'unknown'}")
