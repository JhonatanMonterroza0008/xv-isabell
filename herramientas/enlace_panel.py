"""Crea el link secreto del panel de invitados.
Escribe en privado/ (que git ignora):
  enlace.txt   el link completo, para mandárselo a quien maneja la lista
  acceso.sql   para pegar en Supabase > SQL Editor, después de base.sql
Si ya hay un link lo conserva y solo vuelve a escribir acceso.sql. Con --nuevo crea otro;
el anterior deja de servir cuando se ejecuta acceso.sql. Nunca muestra la clave.
Uso:  python herramientas/enlace_panel.py [--nuevo] [--carpeta OTRA]"""
import argparse, hashlib, re, secrets, sys
from pathlib import Path

R = Path(__file__).resolve().parent.parent
BASE = "https://jhonatanmonterroza0008.github.io/xv-isabell/panel.html"


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--nuevo", action="store_true", help="cambia el link por otro")
    a.add_argument("--carpeta", type=Path, default=R / "privado", help="dónde guardar (por defecto, privado/)")
    o = a.parse_args()
    # El repo es público: dentro del proyecto solo se escribe en privado/, que git ignora.
    destino = o.carpeta.resolve()
    if destino.is_relative_to(R) and not destino.is_relative_to(R / "privado"):
        sys.exit("El link es secreto: guárdalo en privado/")
    enlace, acceso = destino / "enlace.txt", destino / "acceso.sql"

    conservar = enlace.exists() and not o.nuevo
    if conservar:
        m = re.fullmatch(r"\S+#([A-Za-z0-9_-]{43})", enlace.read_text(encoding="utf-8-sig").strip())
        if not m:
            sys.exit("enlace.txt no tiene un link completo. Si quieres crear otro, usa --nuevo")
        clave = m[1]
    else:
        clave = secrets.token_urlsafe(32)  # 32 bytes al azar: 43 caracteres
        destino.mkdir(parents=True, exist_ok=True)
        enlace.write_text(f"{BASE}#{clave}\n", encoding="utf-8", newline="\n")

    huella = hashlib.sha256(clave.encode()).hexdigest()
    acceso.write_text(
        "-- Deja un solo link válido para el panel. Ejecutar después de base.sql.\n"
        "begin;\n"
        "delete from privado.acceso;\n"
        f"insert into privado.acceso (huella, nombre) values ('{huella}', 'panel');\n"
        "commit;\n", encoding="utf-8", newline="\n")
    print("Ya había un link: se conserva." if conservar else "Link nuevo guardado en enlace.txt.")
    print("Ahora ejecuta acceso.sql en Supabase. No compartas el link con nadie más.")


if __name__ == "__main__":
    main()
