"""Convierte invitados.csv (celular,nombre,cupos) en privado/semilla.sql para pegar en Supabase.
Se puede ejecutar varias veces: actualiza nombre y cupos, y no toca lo que ya respondieron.
Uso:  python herramientas/semilla_sql.py [entrada.csv salida.sql]"""
import csv, io, re, sys
from pathlib import Path

R = Path(__file__).resolve().parent.parent


def texto(s):
    return "'" + s.replace("'", "''") + "'"


def leer(ruta):
    filas, vistos = [], set()
    datos = Path(ruta).read_bytes()
    try:
        contenido = datos.decode("utf-8-sig")
    except UnicodeDecodeError:
        contenido = datos.decode("cp1252", errors="replace")  # Excel en español
    primera = contenido.split("\n", 1)[0]
    lector = csv.DictReader(io.StringIO(contenido, newline=""), strict=True,
                            delimiter=";" if ";" in primera else ",")
    lector.fieldnames = [(c or "").strip().lower() for c in lector.fieldnames or []]
    if not {"celular", "nombre", "cupos"} <= set(lector.fieldnames):
        sys.exit("El CSV debe tener las columnas celular,nombre,cupos")
    try:
        for fila in lector:
            n = lector.line_num
            if None in fila:
                sys.exit(f"Línea {n}: sobran columnas (si el nombre lleva coma, va entre comillas)")
            # Unas comillas sin cerrar se tragarían en silencio a los invitados siguientes
            if any("\n" in (v or "") or "\r" in (v or "") for v in fila.values()):
                sys.exit(f"Línea {n}: hay unas comillas sin cerrar o un salto de línea")
            tel = re.sub(r"[^0-9]", "", fila["celular"] or "")
            nombre = " ".join((fila["nombre"] or "").split())
            cupos = (fila.get("cupos") or "").strip() or "1"
            if not tel and not nombre:
                continue
            if len(tel) == 12 and tel.startswith("57"):
                tel = tel[2:]
            if len(tel) != 10:
                sys.exit(f"Línea {n}: revisa el celular")
            if not 1 <= len(nombre) <= 80 or not nombre.isprintable():
                sys.exit(f"Línea {n}: revisa el nombre")
            if not re.fullmatch(r"[0-9]{1,2}", cupos) or not 1 <= int(cupos) <= 20:
                sys.exit(f"Línea {n}: los cupos van de 1 a 20")
            if tel in vistos:
                sys.exit(f"Línea {n}: celular repetido")
            vistos.add(tel)
            filas.append(f"  ({texto(tel)}, {texto(nombre)}, {int(cupos)})")
    except csv.Error:
        sys.exit(f"Línea {lector.line_num}: revisa las comillas")
    if not filas:
        sys.exit("El CSV no tiene invitados")
    return filas


def main():
    if len(sys.argv) not in (1, 3):
        sys.exit(__doc__)
    entrada, salida = map(Path, sys.argv[1:] or (R / "invitados.csv", R / "privado" / "semilla.sql"))
    # El repo es público: dentro del proyecto solo se escribe en privado/, que git ignora.
    destino = salida.resolve()
    if destino.is_relative_to(R) and not destino.is_relative_to(R / "privado"):
        sys.exit("La salida tiene datos personales: guárdala en privado/")
    filas = leer(entrada)
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_text(
        "-- Datos personales: no subir a GitHub. Ejecutar después de base.sql.\n"
        "insert into privado.invitados (celular, nombre, cupos) values\n" + ",\n".join(filas) +
        "\non conflict (celular) do update set nombre = excluded.nombre, cupos = excluded.cupos;\n",
        encoding="utf-8", newline="\n")
    print(len(filas), "invitados listos en", salida.name)


if __name__ == "__main__":
    main()
