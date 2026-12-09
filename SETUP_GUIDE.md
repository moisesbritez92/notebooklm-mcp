# NotebookLM MCP - Guía de Configuración

## Status

✅ **Instalación completada**
- Repositorio clonado en: `C:\Users\moise\Documents\notebooklm-mcp`
- Dependencias instaladas
- Proyecto compilado
- MCP registrado en Claude Code

---

## Paso 0: Instalación desde el fork

Se instala desde el fork https://github.com/moisesbritez92/notebooklm-mcp.
El paquete `notebooklm-mcp` de npm (`npx notebooklm-mcp`) es la versión
original sin mantenimiento y no funciona con la interfaz actual de NotebookLM.

```bash
git clone https://github.com/moisesbritez92/notebooklm-mcp
cd notebooklm-mcp
npm install
```

`npm install` también compila el servidor en `dist/index.js`. Para actualizar:
`git pull` y `npm install` dentro de la carpeta.

---

## Paso 1: Autenticación con Google (Requerido)

La autenticación se hace desde el cliente MCP (Claude Code o Cursor), con la
herramienta `setup_auth`; no hay un comando de terminal para esto.

1. Registra el servidor en Claude Code (Paso 2)
2. Pídele a Claude: `Ejecuta setup_auth de NotebookLM`
3. Se abrirá una ventana de Chrome con el login de Google
4. Inicia sesión con tu cuenta de Google que tiene acceso a NotebookLM (tienes hasta 10 minutos)
5. Se guardará el perfil de Chrome persistentemente en:
   - `%LOCALAPPDATA%\notebooklm-mcp\Data\chrome_profile\`

---

## Paso 2: Configuración en Claude Code

La configuración ya está completa en `~/.claude.json`:

```json
{
  "mcpServers": {
    "notebooklm": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/Users/moise/Documents/notebooklm-mcp/dist/index.js"]
    }
  }
}
```

### Para verificar que está funcionando:
1. Abre Claude Code
2. En una conversación, pregunta por las herramientas disponibles
3. Deberías ver las herramientas del NotebookLM MCP

---

## Paso 3: Configuración en Cursor (Alternativa a Copilot)

GitHub Copilot NO soporta MCP servers como lo hace Claude Code. Sin embargo, **Cursor** (un editor basado en VS Code) sí lo soporta.

### Configurar NotebookLM MCP en Cursor:

1. Abre Cursor
2. Ve a `Settings` → `Cursor Settings`
3. Busca `MCP Servers`
4. Añade la siguiente configuración:

```json
{
  "mcpServers": {
    "notebooklm": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/Users/moise/Documents/notebooklm-mcp/dist/index.js"]
    }
  }
}
```

5. Reinicia Cursor

---

## Paso 4: Primeros Pasos (Ejemplo de Uso)

### En Claude Code:

```
Tengo un notebook en NotebookLM con el URL: [tu-url-del-notebook]
¿Puedes añadirlo a mi librería y hacer una pregunta sobre su contenido?
```

### Herramientas disponibles:

| Herramienta | Descripción |
|---|---|
| `ask_question` | Hacer preguntas a un notebook |
| `add_notebook` | Agregar un notebook a la librería |
| `list_notebooks` | Ver todos los notebooks |
| `select_notebook` | Establecer un notebook por defecto |
| `list_account_notebooks` | Ver todos los notebooks de tu cuenta de NotebookLM |
| `create_notebook` | Crear un notebook nuevo |
| `add_source` | Agregar fuentes (URL, YouTube, texto o archivo local) |
| `list_sources` / `remove_source` | Ver o borrar fuentes de un notebook |
| `generate_studio_output` | Generar audio, video, presentación, infografía, cómic, mapa mental, informe, tarjetas o cuestionario |
| `list_studio_outputs` / `get_studio_output` | Ver el estado y descargar o leer lo generado |

La lista completa está en `README.md` (sección Tools).

---

## Paso 5: Configuración HTTP (Opcional)

Si quieres acceder al MCP mediante HTTP (útil para integraciones externas):

```bash
node dist/index.js --transport http --port 3000
```

Luego puedes enviar requests a `http://localhost:3000/mcp`

---

## Configuración del Perfil

El MCP viene con 3 perfiles de herramientas (comandos de terminal, desde la carpeta del repo):

### minimal (5 herramientas)
```bash
node dist/index.js config set profile minimal
```

### standard (10 herramientas)
```bash
node dist/index.js config set profile standard
```

### full (todas las herramientas - por defecto)
```bash
node dist/index.js config set profile full
```

---

## Localización de Archivos Importantes

| Archivo | Ubicación |
|---|---|
| Chrome Profile | `%LOCALAPPDATA%\notebooklm-mcp\Data\chrome_profile\` |
| Librería | `%LOCALAPPDATA%\notebooklm-mcp\Data\library.json` |
| Configuración | `%APPDATA%\notebooklm-mcp\Config\settings.json` |
| Compilado (dist) | `C:\Users\moise\Documents\notebooklm-mcp\dist\` |

---

## Solución de Problemas

### "No puedo ver el navegador de login"
- El servidor está en modo headless por defecto; `setup_auth` igual abre una ventana visible
- Para cualquier otra herramienta, pídele a Claude que pase `show_browser: true`

### "Error de autenticación"
Pídele a Claude Code que ejecute `re_auth` (borra la sesión guardada y vuelve a abrir el login).

### "¿Necesito volverme a loguear cada vez?"
- NO, el perfil de Chrome se guarda persistentemente
- La próxima vez que ejecutes el servidor, se reutilizará la autenticación

### Ver estado de salud del servidor
Pídele a Claude Code que ejecute `get_health`.

---

## Variables de Entorno Útiles

```bash
# Ejecutar en headless (sin GUI)
set HEADLESS=true

# Timeout para respuestas (ms)
set ANSWER_TIMEOUT_MS=600000

# Máximo de sesiones simultáneas
set MAX_SESSIONS=10

# Timeout de inactividad de sesión (segundos)
set SESSION_TIMEOUT=900

# Perfil de herramientas
set NOTEBOOKLM_PROFILE=full

# Desactivar el marcador de "IA generada"
set NOTEBOOKLM_AI_MARKER=false
```

---

## Siguientes Pasos

1. ✅ **COMPLETADO:** Clonar el repositorio
2. ✅ **COMPLETADO:** Instalar dependencias
3. ⏳ **TODO:** Ejecutar `setup_auth` desde Claude Code
4. ⏳ **TODO:** Probar en Claude Code
5. ⏳ **TODO:** (Opcional) Configurar en Cursor

---

## Documentación Adicional

- **README oficial:** `C:\Users\moise\Documents\notebooklm-mcp\README.md`
- **Herramientas detalladas:** `C:\Users\moise\Documents\notebooklm-mcp\docs\tools.md`
- **Configuración completa:** `C:\Users\moise\Documents\notebooklm-mcp\docs\configuration.md`
- **Troubleshooting:** `C:\Users\moise\Documents\notebooklm-mcp\docs\troubleshooting.md`
- **Guía de uso:** `C:\Users\moise\Documents\notebooklm-mcp\docs\usage-guide.md`

---

## Links Útiles

- **GitHub (fork):** https://github.com/moisesbritez92/notebooklm-mcp
- **Proyecto original (archivado):** https://github.com/PleasePrompto/notebooklm-mcp
- **NotebookLM:** https://notebook.google.com
- **MCP Spec:** https://modelcontextprotocol.io/

---

## Información del Sistema

- **Node.js:** v25.8.1
- **Plataforma:** Windows 11
- **MCP Version:** 2.0.0
- **Puerto HTTP (si aplica):** 3000
