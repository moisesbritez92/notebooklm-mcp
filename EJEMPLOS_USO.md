# Ejemplos de Uso del NotebookLM MCP

## En Claude Code

### Ejemplo 1: Agregar un Notebook y Hacer una Pregunta

En Claude Code, puedes hacer algo como:

```
Tengo un notebook de NotebookLM en esta URL: 
https://notebooklm.google.com/notebook/XXXXX

¿Puedes agregarlo a mi librería como "Mi Research Paper" 
y luego hacer una pregunta: "¿Cuáles son los puntos clave?"
```

Claude usará automáticamente:
1. `add_notebook` - para registrarlo en la librería
2. `select_notebook` - para establecerlo como activo
3. `ask_question` - para hacer la pregunta

---

### Ejemplo 2: Gestionar Notebooks

**Listar todos tus notebooks:**
```
¿Cuáles son mis notebooks guardados?
```

Claude usa `list_notebooks` y te muestra:
- ID único
- Nombre
- Descripción
- Fuentes agregadas
- Cuándo fue creado

**Buscar un notebook:**
```
¿Tengo algún notebook sobre Machine Learning?
```

Claude usa `search_notebooks` para buscar por nombre, descripción o etiquetas.

---

### Ejemplo 3: Agregar Fuentes a un Notebook

**Agregar una URL:**
```
Quiero agregar este artículo a mi notebook de AI:
https://ejemplo.com/articulo-sobre-transformers.pdf

¿Puedes agregarlo?
```

Claude usa `add_source` con `type: url`.

**Agregar texto directo:**
```
Aquí hay un fragmento de texto que quiero guardar:

[Pega tu texto aquí]

¿Puedes agregarlo a mi notebook de Notas?
```

Claude usa `add_source` con `type: text`.

---

### Ejemplo 4: Generar Audio Overview

```
¿Puedes generar un Audio Overview para mi notebook 
sobre Historia Medieval?
```

Claude ejecuta:
1. `generate_audio` - para generar el podcast
2. Espera a que se complete (puede tardar varios minutos)
3. `download_audio` - para descargar el archivo MP3

El archivo se guardará como `.m4a` en tu carpeta de descargas.

---

### Ejemplo 5: Preguntas con Citas

**Con citas en línea:**
```
¿Cuál es la teoría de relatividad? (con citas en línea)
```

Claude usa `ask_question` con `source_format: inline`:

Respuesta:
> La teoría de relatividad (Einstein, 1905 — postula que la velocidad de la luz es constante en todos los marcos de referencia...)

**Con formato footnotes:**
```
¿Cuál es la teoría de relatividad? (con notas al pie)
```

Respuesta:
> La teoría de relatividad postula que la velocidad de la luz es constante en todos los marcos de referencia.

**Fuentes:**
[1] Einstein (1905) — postula que la velocidad de la luz es constante...

**En JSON:**
```
Dame la respuesta en formato JSON con todas las citas
```

Obtienes un array estructurado con `index`, `title`, `excerpt`, `url`.

---

### Ejemplo 6: Cambiar Notebook Activo

```
Quiero cambiar mi notebook activo a "Proyecto X".
Luego hazme una pregunta: ¿Cuál es el estado actual?
```

Claude:
1. Usa `select_notebook` con el notebook "Proyecto X"
2. Usa `ask_question` con el nuevo notebook activo
3. Te responde basándose en ese notebook

---

### Ejemplo 7: Actualizar Metadatos de un Notebook

```
¿Puedes actualizar mi notebook "Old Name"?
- Nuevo nombre: "Research 2024"
- Nueva descripción: "Investigación sobre IA"
- Etiquetas: "AI", "2024", "Research"
```

Claude usa `update_notebook` para cambiar los campos.

---

### Ejemplo 8: Estadísticas de la Librería

```
Dame un resumen de mi librería
```

Claude usa `get_library_stats` y te muestra:
- Total de notebooks
- Notebooks activos
- Fuentes totales
- Última actividad

---

### Ejemplo 9: Gestionar Sesiones de Chat

**Ver sesiones activas:**
```
¿Cuántas sesiones de chat tengo abiertas?
```

Claude usa `list_sessions` y muestra:
- ID de cada sesión
- Cuándo se creó
- Cuántos mensajes ha procesado

**Cerrar una sesión:**
```
Cierra la sesión de chat que abrimos hace una hora
```

Claude usa `close_session` para terminarla.

**Limpiar chat:**
```
Borra el historial de chat del notebook "Proyecto X"
manteniendo el notebook
```

Claude usa `reset_session` para limpiar solo la historia de chat.

---

### Ejemplo 10: Flujo Completo de Investigación

```
Hazme investigación sobre "Machine Learning en Medicina":

1. Busca si tengo un notebook sobre este tema
2. Si no existe, crea uno nuevo en NotebookLM
3. Agrega estas fuentes:
   - https://journal.example.com/ml-medicine
   - https://research.example.com/healthcare-ai
4. Espera a que se procesen
5. Hazme una pregunta: "¿Cuáles son las aplicaciones prácticas?"
6. Dame la respuesta con citas
7. Genera un Audio Overview
8. Descarga el audio a Desktop
```

---

## Casos de Uso Reales

### Case 1: Revisor de Papers Académicos

```
Tengo este paper PDF sobre Quantum Computing.
¿Puedes agregarlo a un notebook y:
- Resumir los hallazgos principales
- Identificar las limitaciones
- Listar las metodologías usadas
- Generar un podcast para escuchar mientras trabajo
```

### Case 2: Asistente de Clientes

```
Quiero crear un notebook con toda la documentación 
del cliente "ACME Corp":
- Agregar su handbook
- Agregar sus políticas
- Agregar FAQ

Luego, cuando me pregunten algo, 
puedo usar el notebook para dar respuestas consistentes.
```

### Case 3: Aprendizaje Continuo

```
Crea un notebook "Daily Learning 2024":
- Agrega artículos del día
- Genera preguntas para autoevaluación
- Crea un podcast para revisar lo aprendido
- Mantén un índice de todos los temas
```

### Case 4: Análisis de Competencia

```
Tengo URLs de competidores. ¿Puedes:
1. Crear un notebook "Competitive Analysis"
2. Agregar páginas web de 3 competidores
3. Compararlos basándose en:
   - Características
   - Precios (si está disponible)
   - Propuesta de valor
4. Generar un informe con citas
```

---

## Flujo de Trabajo Avanzado: Multi-Notebook

Supón que tienes estos notebooks:
- `"Proyecto A - Reqs"` (requisitos)
- `"Proyecto A - Tech Design"` (diseño técnico)
- `"Proyecto A - Status"` (estado)

```
En Claude Code:

1. "Desde el notebook de Reqs, ¿cuál es el alcance?"
   → Claude usa: select_notebook("Proyecto A - Reqs") + ask_question()

2. "Ahora desde el de Design, ¿qué arquitectura se propone?"
   → Claude usa: select_notebook("Proyecto A - Tech Design") + ask_question()

3. "Finalmente, desde el de Status, ¿hay bloqueadores?"
   → Claude usa: select_notebook("Proyecto A - Status") + ask_question()

4. "Resúmeme todo con un único documento"
   → Claude sintetiza las tres respuestas
```

---

## Configuración de Perfiles

### Usar un perfil más ligero

Si quieres menos herramientas (útil si hay límites de tokens):

```bash
# Establece el perfil a "minimal" (solo 5 herramientas)
node dist/index.js config set profile minimal   # desde la carpeta del repo
```

Herramientas en minimal:
- `ask_question`
- `get_health`
- `list_notebooks`
- `select_notebook`
- `get_notebook`

---

## Optimizaciones y Tips

### Tip 1: Reutiliza Notebooks
No crees un notebook nuevo cada vez. Reutiliza notebooks existentes y agrega más fuentes según sea necesario.

### Tip 2: Usa select_notebook
Si trabajas frecuentemente con un notebook, establécelo como el default:
```
¿Puedes establecer "Mi Notebook Favorito" como el default?
```

### Tip 3: Aprovecha los Audio Overviews
Genera audios para:
- Revisar contenido mientras viajas
- Escuchar antes de escribir
- Crear resúmenes podcasts

### Tip 4: Gestiona Sesiones
Cierra sesiones antiguas para mantener el rendimiento:
```
¿Cuáles son mis sesiones abiertas? Cierra las que no estoy usando.
```

### Tip 5: Usa Citas Apropidamente
- `inline` - para reportes fluidos
- `footnotes` - para documentos académicos
- `json` - para procesamiento automatizado

---

## Variables de Entorno Útiles

En PowerShell o Bash:

```powershell
# Timeout más corto para respuestas rápidas
$env:ANSWER_TIMEOUT_MS = "120000"  # 2 minutos

# Más sesiones si haces trabajo heavy
$env:MAX_SESSIONS = "20"

# Desactivar el prefijo "AI-generated"
$env:NOTEBOOKLM_AI_MARKER = "false"

# Usar un perfil diferente
$env:NOTEBOOKLM_PROFILE = "minimal"

# Ver el navegador aunque sea headless
$env:HEADLESS = "false"
```

---

## Links de Referencia

- **Herramientas detalladas:** `./docs/tools.md`
- **Configuración:** `./docs/configuration.md`
- **Troubleshooting:** `./docs/troubleshooting.md`
- **GitHub (fork):** https://github.com/moisesbritez92/notebooklm-mcp

---

## Solución Rápida de Problemas

| Problema | Solución |
|---|---|
| "No puedo iniciar sesión" | Pídele a Claude Code que ejecute `re_auth` |
| "Error de timeout" | Aumenta `ANSWER_TIMEOUT_MS` |
| "Demasiadas sesiones" | Cierra sesiones con `close_session` |
| "No veo las herramientas" | Verifica que Claude Code se reinició después de la configuración |
| "Notebook no se guarda" | Asegúrate de que usas `add_notebook` con confirmación |
