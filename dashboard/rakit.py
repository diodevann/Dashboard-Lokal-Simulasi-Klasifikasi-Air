"""Sisipkan data demo ke template -> index.html.  Jalankan: python dashboard/rakit.py [sesi]"""
import os, sys
d = os.path.dirname(os.path.abspath(__file__)); sesi = sys.argv[1] if len(sys.argv) > 1 else "08"
t = open(os.path.join(d, "template.html"), encoding="utf-8").read()
j = open(os.path.join(d, f"demo_sesi_{sesi}.json"), encoding="utf-8").read()
open(os.path.join(d, "index.html"), "w", encoding="utf-8").write(t.replace("__DATA_DEMO__", j))
print("index.html dibuat dengan data demo sesi", sesi)
