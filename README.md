# Invitación de quince

- `datos.js`: fecha, lugar, textos, música y `base` (url del proyecto Supabase y clave publicable; nunca la `service_role`).
- Entrada y confirmación: la página consulta la base. El invitado responde ahí mismo y puede cambiar su respuesta.
- `panel.html`: lista de invitados. Solo abre con el link secreto que crea `herramientas/enlace_panel.py`.
- `herramientas/base.sql`: tablas, permisos y funciones. Los nombres, celulares y fotos viven solo en la base.
- `privado/` e `invitados.csv` se quedan en el PC.
- `img/`: rosa, pétalos, sobres y telas hechos en 3D con `herramientas/rosa3d.py` (Blender, `pip install bpy`).
