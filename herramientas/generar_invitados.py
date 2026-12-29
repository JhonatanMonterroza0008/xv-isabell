"""Convierte invitados.csv (celular,nombre,cupos) en invitados.js cifrado.
Uso:  python herramientas/generar_invitados.py"""
import csv, hashlib, hmac, json, os, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
VUELTAS = 600_000
sal, lista = os.urandom(16), {}
with open(R / "invitados.csv", encoding="utf-8-sig", newline="") as f:
    for n, fila in enumerate(csv.DictReader(f), 2):
        tel = re.sub(r"\D", "", fila["celular"])
        if len(tel) == 12 and tel.startswith("57"): tel = tel[2:]
        if len(tel) != 10 or not fila["nombre"].strip(): sys.exit(f"Línea {n}: revisa el celular o el nombre")
        k = hashlib.pbkdf2_hmac("sha256", tel.encode(), sal, VUELTAS)
        mac = lambda m: hmac.new(k, m.encode(), "sha256").digest()
        d = json.dumps({"n": fila["nombre"].strip(), "c": int(fila.get("cupos") or 0)}, ensure_ascii=False).encode()
        flujo = b"".join(mac(f"k{i}") for i in range(len(d) // 32 + 1))
        i = mac("id").hex()
        if i in lista: sys.exit(f"Línea {n}: celular repetido")
        lista[i] = bytes(a ^ b for a, b in zip(d, flujo)).hex()
(R / "invitados.js").write_text("window.INVITADOS=" + json.dumps({"sal": sal.hex(), "vueltas": VUELTAS, "lista": lista}) + ";\n", encoding="utf-8")
print(len(lista), "invitados listos")
