import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

from app.http_client import close_http_clients, get_http_client, http_client_scope
from app.parse import runner
from app.parse.documents import (
    extract_document_text,
    extract_docx_text,
    extract_pdf_text,
    extract_xlsx_text,
)


class HttpPoolTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        await close_http_clients()

    async def asyncTearDown(self):
        await close_http_clients()

    async def test_reuses_clients_by_configuration_and_closes_them(self):
        direct = get_http_client(timeout=20.0, trust_env=False, headers={"X-Test": "1"})
        same = get_http_client(timeout=20.0, trust_env=False, headers={"X-Test": "1"})
        other = get_http_client(timeout=20.0, trust_env=True, headers={"X-Test": "1"})
        self.assertIs(direct, same)
        self.assertIsNot(direct, other)

        async with http_client_scope(
            timeout=20.0, trust_env=False, headers={"X-Test": "1"}
        ) as scoped:
            self.assertIs(scoped, direct)
        self.assertFalse(direct.is_closed)

        await close_http_clients()
        self.assertTrue(direct.is_closed)
        self.assertTrue(other.is_closed)


class DocumentExtractorTests(unittest.IsolatedAsyncioTestCase):
    def _docx(self, root: Path) -> Path:
        path = root / "demo.docx"
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body><w:p><w:r><w:t>Hello Phase1</w:t></w:r></w:p>"
            "<w:p><w:r><w:t>DOCX contract</w:t></w:r></w:p></w:body></w:document>"
        )
        with zipfile.ZipFile(path, "w") as zf:
            zf.writestr("word/document.xml", xml)
        return path

    def _xlsx(self, root: Path) -> Path:
        path = root / "demo.xlsx"
        shared = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            "<si><t>Name</t></si><si><t>Phase1</t></si></sst>"
        )
        sheet = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c>'
            '<c r="B1" t="s"><v>1</v></c></row>'
            '<row r="2"><c r="A2"><v>42</v></c></row></sheetData></worksheet>'
        )
        workbook = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<sheets><sheet name="ContractSheet" sheetId="1"/></sheets></workbook>'
        )
        with zipfile.ZipFile(path, "w") as zf:
            zf.writestr("xl/sharedStrings.xml", shared)
            zf.writestr("xl/worksheets/sheet1.xml", sheet)
            zf.writestr("xl/workbook.xml", workbook)
        return path

    def _pdf(self, root: Path) -> Path:
        path = root / "demo.pdf"
        body = b"BT /F1 12 Tf 72 720 Td (Hello Phase1 PDF) Tj ET"
        path.write_bytes(
            b"%PDF-1.4\n1 0 obj\n<< /Length "
            + str(len(body)).encode("ascii")
            + b" >>\nstream\n"
            + body
            + b"\nendstream\nendobj\n%%EOF\n"
        )
        return path

    def test_extracts_docx_xlsx_and_pdf_text(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            docx = self._docx(root)
            xlsx = self._xlsx(root)
            pdf = self._pdf(root)
            self.assertEqual(extract_docx_text(docx), "Hello Phase1\nDOCX contract")
            self.assertIn("Name\tPhase1", extract_xlsx_text(xlsx))
            self.assertIn("42", extract_xlsx_text(xlsx))
            self.assertIn("Hello Phase1 PDF", extract_pdf_text(pdf))
            self.assertEqual(extract_document_text(docx)[0], "docx")
            self.assertEqual(extract_document_text(xlsx)[0], "xlsx")
            self.assertEqual(extract_document_text(pdf)[0], "pdf")

    async def test_parse_document_produces_markdown(self):
        with tempfile.TemporaryDirectory() as td:
            docx = self._docx(Path(td))
            parsed = await runner._parse_document(
                docx, "", {"type": "vault_file", "vaultPath": str(docx)}, {"ocr": False}
            )
            self.assertIn("Hello Phase1", parsed["markdown"])
            self.assertEqual(parsed["sourceType"], "docx")
            self.assertEqual(parsed["extra"]["document"]["format"], "docx")

    def test_classifies_new_document_formats(self):
        self.assertEqual(runner._classify_content("file", "application/pdf", Path("a.pdf")), "pdf")
        self.assertEqual(runner._classify_content("file", "", Path("a.docx")), "docx")
        self.assertEqual(runner._classify_content("file", "", Path("a.xlsx")), "xlsx")
        with self.assertRaises(runner.ParseJobError):
            runner._classify_content("file", "", Path("a.doc"))


if __name__ == "__main__":
    unittest.main()
