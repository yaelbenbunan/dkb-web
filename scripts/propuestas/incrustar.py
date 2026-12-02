"""Monta una propuesta de landing en un solo HTML, sin nada externo.

Uso: python3 scripts/propuestas/incrustar.py <carpeta>

En <carpeta>:
- plantilla.html: la landing. Donde vayan las tipografías, `/*FUENTES*/`
  (dentro de <style>); cada imagen, como `{{nombre}}` (sin extensión).
- fuentes/familias.json: {"archivo.woff2": ["Familia", "400 800"], ...}
- fuentes/*.woff2 y fotos/<nombre>.webp|jpg|png

Escribe <carpeta>/propuesta.html. Falla si queda algún `{{`, si falta un
archivo o si el resultado pasa de 3 MB (el límite de la entrega).
"""

import base64
import json
import re
import sys
from pathlib import Path

MAX_BYTES = 3_000_000
TIPOS = {".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml"}


def b64(ruta: Path) -> str:
    return base64.b64encode(ruta.read_bytes()).decode()


def montar(carpeta: Path) -> Path:
    html = (carpeta / "plantilla.html").read_text(encoding="utf-8")
    familias = json.loads((carpeta / "fuentes" / "familias.json").read_text(encoding="utf-8"))
    for archivo in familias:
        if not (carpeta / "fuentes" / archivo).exists():
            sys.exit(f"No existe la tipografía «{archivo}» en {carpeta / 'fuentes'}.")
    css = "".join(
        f'@font-face{{font-family:"{familia}";font-weight:{pesos};font-display:swap;'
        f'src:url(data:font/woff2;base64,{b64(carpeta / "fuentes" / archivo)}) format("woff2")}}\n'
        for archivo, (familia, pesos) in familias.items()
    )
    if "/*FUENTES*/" not in html:
        sys.exit("Falta /*FUENTES*/ en la plantilla.")
    html = html.replace("/*FUENTES*/", css)

    def foto(m: re.Match) -> str:
        nombre = m.group(1)
        for ext, tipo in TIPOS.items():
            ruta = carpeta / "fotos" / f"{nombre}{ext}"
            if ruta.exists():
                return f"data:{tipo};base64,{b64(ruta)}"
        sys.exit(f"No existe la foto «{nombre}» en {carpeta / 'fotos'}.")

    html = re.sub(r"\{\{([a-z0-9-]+)\}\}", foto, html)
    if "{{" in html:
        sys.exit("Quedan marcadores {{…}} sin sustituir.")
    salida = carpeta / "propuesta.html"
    salida.write_text(html, encoding="utf-8")
    peso = salida.stat().st_size
    if peso > MAX_BYTES:
        sys.exit(f"La propuesta pesa {peso // 1024} KB (máximo {MAX_BYTES // 1024} KB): reduce las fotos.")
    print(f"{salida} · {peso // 1024} KB")
    return salida


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    montar(Path(sys.argv[1]))
