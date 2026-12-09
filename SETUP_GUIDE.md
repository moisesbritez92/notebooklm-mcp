# NotebookLM MCP - Guía de Configuración

## Status

✅ **Instalación completada**
- Repositorio clonado en: `C:\Users\moise\Documents\notebooklm-mcp`
- Dependencias instaladas
- Proyecto compilado
- MCP registrado en Claude Code

---

## Paso 1: Autenticación con Google (Requerido)

### Opción A: Línea de Comandos Interactiva

```bash
cd C:\Users\moise\Documents\notebooklm-mcp
npx notebooklm-mcp@latest --show-browser=true
```

O desde dentro del directorio:
```bash
node dist/index.js --show-browser=true
```

**¿Qué pasa?**
1. Se abrirá una ventana de Chrome
2. Verás la página de login de Google
3. Inicia sesión con tu cuenta de Google que tiene acceso a NotebookLM
4. Se guardará el perfil de Chrome persistentemente en:
   - `%APPDATA%\notebooklm-mcp\chrome_profile\`

### Opción B: Desde Claude Code

En Claude Code, cuando uses herramientas del MCP NotebookLM por primera vez, se te pedirá que hagas login.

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
| `add_source` | Agregar fuentes (URLs o texto) a un notebook |
| `generate_audio` | Generar Audio Overview |
| `download_audio` | Descargar Audio Overview |

---

## Paso 5: Configuración HTTP (Opcional)

Si quieres acceder al MCP mediante HTTP (útil para integraciones externas):

```bash
npx notebooklm-mcp@latest --transport http --port 3000
```

Luego puedes enviar requests a `http://localhost:3000/mcp`

---

## Configuración del Perfil

El MCP viene con 3 perfiles de herramientas:

### minimal (5 herramientas)
```bash
npx notebooklm-mcp config set profile minimal
```

### standard (9 herramientas)
```bash
npx notebooklm-mcp config set profile standard
```

### full (20 herramientas - por defecto)
```bash
npx notebooklm-mcp config set profile full
```

---

## Localización de Archivos Importantes

| Archivo | Ubicación |
|---|---|
| Chrome Profile | `%APPDATA%\notebooklm-mcp\chrome_profile\` |
| Librería | `%APPDATA%\notebooklm-mcp\Data\library.json` |
| Configuración | `%APPDATA%\notebooklm-mcp\Config\settings.json` |
| Compilado (dist) | `C:\Users\moise\Documents\notebooklm-mcp\dist\` |

---

## Solución de Problemas

### "No puedo ver el navegador de login"
- El servidor está en modo headless por defecto
- Usa `--show-browser=true` para ver la ventana
- O desde Claude: pasa `show_browser: true` en los argumentos de la herramienta

### "Error de autenticación"
```bash
# Para resetear la autenticación:
npx notebooklm-mcp re_auth
```

### "¿Necesito volverme a loguear cada vez?"
- NO, el perfil de Chrome se guarda persistentemente
- La próxima vez que ejecutes el servidor, se reutilizará la autenticación

### Ver estado de salud del servidor
```bash
npx notebooklm-mcp get_health
```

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
3. ⏳ **TODO:** Ejecutar autenticación interactiva con Google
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

- **GitHub:** https://github.com/PleasePrompto/notebooklm-mcp
- **NotebookLM:** https://notebooklm.google.com
- **MCP Spec:** https://modelcontextprotocol.io/

---

## Información del Sistema

- **Node.js:** v25.8.1
- **Plataforma:** Windows 11
- **MCP Version:** 2.0.0
- **Puerto HTTP (si aplica):** 3000
