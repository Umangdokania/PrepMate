import io
import sys
import zipfile
import xml.etree.ElementTree as ET

with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read(2097153))) as archive:
    info = archive.getinfo("word/document.xml")
    if info.file_size > 2097152:
        raise ValueError("Document exceeds the extraction limit")
    xml = archive.read(info)
    if b"<!doctype" in xml.lower() or b"<!entity" in xml.lower():
        raise ValueError("External declarations are unsupported")
    root = ET.fromstring(xml)
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    for paragraph in root.iter(ns + "p"):
        print("".join(text.text or "" for text in paragraph.iter(ns + "t")))

