from pathlib import Path
from io import BytesIO
from zipfile import ZipFile

import pymupdf
from docx import Document

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_TEXT_LENGTH = 1_000_000


def extract_sections(filename, data):
    extension = Path(filename).suffix.lower()

    if not data or len(data) > MAX_FILE_SIZE:
        raise ValueError("File must be between 1 byte and 10 MB")

    sections = []
    total = 0

    def add_section(location, text):
        nonlocal total
        text = text.strip()

        if text:
            total += len(text)

            if total > MAX_TEXT_LENGTH:
                raise ValueError("Document text exceeds limit")

            sections.append({
                "location": location,
                "text": text
            })

    if extension == ".pdf":
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            if pdf.needs_pass or len(pdf) > 200:
                raise ValueError("Encrypted or oversized PDF")

            for index, page in enumerate(pdf, 1):
                add_section(f"Page {index}", page.get_text())

    elif extension == ".docx":
        with ZipFile(BytesIO(data)) as archive:
            if sum(f.file_size for f in archive.infolist()) > 50 * 1024 * 1024:
                raise ValueError("DOCX expanded size exceeds limit")

        document = Document(BytesIO(data))

        for index, paragraph in enumerate(document.paragraphs, 1):
            add_section(f"Paragraph {index}", paragraph.text)

        for index, table in enumerate(document.tables, 1):
            for row_number, row in enumerate(table.rows, 1):
                text = " | ".join(cell.text for cell in row.cells)
                add_section(f"Table {index}, Row {row_number}", text)

    elif extension == ".txt":
        add_section("Document", data.decode("utf-8-sig"))

    else:
        raise ValueError("Unsupported file format")

    if not sections:
        raise ValueError("No readable text found")

    return sections