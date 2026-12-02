# Herramientas para propuestas de landing

Sirven para montar y revisar una landing de un solo archivo HTML, con las
tipografías y las fotos incrustadas, sin nada que se cargue de fuera.

## `incrustar.py`

```bash
python3 scripts/propuestas/incrustar.py <carpeta>
```

La carpeta lleva:

- `plantilla.html`: la landing, con `/*FUENTES*/` dentro de `<style>` y cada imagen como `{{nombre}}`.
- `fuentes/familias.json`: `{"archivo.woff2": ["Familia", "400 800"]}`, más los `.woff2`.
- `fotos/<nombre>.webp|jpg|png`.

Genera `<carpeta>/propuesta.html`. Falla si falta algo o si pesa más de 3 MB, el límite de la entrega.

## `revisar.mjs`

```bash
npm i --no-save playwright && npx playwright install chromium   # una vez, en la carpeta de trabajo
node scripts/propuestas/revisar.mjs <propuesta.html> <selector del formulario> <carpeta de capturas>
```

Prueba la página en 1440×900, 390×844, 1024×768, 1920×1080 y 360×640. Guarda
`escritorio.jpg` y `movil.jpg` de página entera, de hasta 440 kB cada una, y
termina con código 1 si hay fallos graves:

- La página se sale de lado.
- Hay errores de JavaScript.
- Hace peticiones externas. La página se abre sin red: se bloquean y se apuntan.
- El formulario no se ve entero al abrir en escritorio o en móvil.
- Alguna captura pasa de 440 kB incluso con calidad baja.

Las palabras sueltas al final de un título o párrafo, las animaciones que siguen
en marcha con movimiento reducido y el formulario en pantallas menores solo se
avisan, sin fallar.
