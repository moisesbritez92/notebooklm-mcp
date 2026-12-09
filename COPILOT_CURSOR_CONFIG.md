# Configuración en GitHub Copilot y Cursor

## ⚠️ Importante: GitHub Copilot NO soporta MCP

**GitHub Copilot** (la extensión de VS Code) **NO soporta MCP servers** directamente.

Copilot solo funciona con:
- Modelos de OpenAI
- Modelos de Azure OpenAI
- Gemini en VS Code Insider

### Alternativa para Copilot: Cursor

Si quieres usar un editor con soporte para MCP similar a Copilot, usa **Cursor** en su lugar.

---

## Opción 1: Usar Cursor (Recomendado)

### ¿Qué es Cursor?

Cursor es un editor VS Code "forkeado" mantenido por Anyshere Computing que incluye:
- Soporte nativo para MCP servers
- Soporte para Claude API
- Todas las características de VS Code
- Integración de AI más profunda

### Instalación de Cursor

1. Descarga desde: https://www.cursor.com/
2. Instala normalmente (reemplaza VS Code o se instala junto a él)
3. Abre Cursor

### Configurar NotebookLM MCP en Cursor

#### Paso 1: Abre Cursor Settings

- `Ctrl + Shift + J` → Cursor Settings
- O: Menú → File → Preferences → Cursor Settings

#### Paso 2: Busca "MCP"

En la barra de búsqueda, escribe "mcp" para ver las opciones de MCP.

#### Paso 3: Añade tu MCP Server

Click en "Edit in settings.json" y añade:

```json
{
  "cursor.mcp.servers": {
    "notebooklm": {
      "type": "stdio",
      "command": "node",
      "args": ["C:\\Users\\moise\\Documents\\notebooklm-mcp\\dist\\index.js"],
      "disabled": false
    }
  }
}
```

#### Paso 4: Reinicia Cursor

`Ctrl + Shift + P` → "Reload Window" o reinicia manualmente.

#### Paso 5: Verifica la Conexión

En Cursor, abre el chat (`Ctrl + K`) y pregunta:

```
¿Qué herramientas MCP tengo disponibles?
```

Deberías ver las herramientas de NotebookLM.

---

## Comparación: Claude Code vs Cursor vs GitHub Copilot

| Característica | Claude Code | Cursor | GitHub Copilot |
|---|---|---|---|
| **MCP Support** | ✅ Completo | ✅ Completo | ❌ NO |
| **Claude API** | ✅ Sí | ✅ Sí | ❌ NO (OpenAI only) |
| **Offline** | ⚠️ Requiere internet | ⚠️ Requiere internet | ⚠️ Requiere internet |
| **IDE Independiente** | ❌ Solo CLI | ✅ VS Code completo | ✅ VS Code extension |
| **Costo** | Incluido en Claude Pro | Pago (~$20/mes) | Pago (~$10/mes) |
| **Latencia** | Baja | Media | Media |
| **Markdown Rendering** | ✅ Excelente | ✅ Bueno | ⚠️ Básico |

---

## Opción 2: Alternativas para Copilot

Si INSISTES en usar GitHub Copilot, tus opciones son:

### 2.1: Usar Claude Code + Copilot juntos

```
Workflow:
1. Abre Cursor o Claude Code para tareas con NotebookLM (MCP)
2. Abre VS Code con Copilot para otras tareas
```

### 2.2: Integración HTTP Manual

```
1. Ejecuta NotebookLM MCP en modo HTTP:
   node dist/index.js --transport http --port 3000   (desde la carpeta del repo)

2. Crea una función en VS Code que haga requests a http://localhost:3000/mcp

3. Usa Copilot para generar el código que llama esa función
```

Ejemplo (TypeScript):

```typescript
async function askNotebookLM(question: string): Promise<string> {
  const response = await fetch('http://localhost:3000/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'tools/call',
      params: {
        name: 'ask_question',
        arguments: { question }
      },
      id: 1
    })
  });
  
  const result = await response.json();
  return result.result.content[0].text;
}
```

Luego en VS Code con Copilot:

```
@workspace ¿Cómo integraría el NotebookLM MCP en mi proyecto?
```

Copilot puede ayudarte a escribir el cliente HTTP.

---

## Configuración Recomendada

### Setup Ideal para Máxima Productividad

```
┌─────────────────────────────────────────┐
│         Tu Máquina Windows              │
├─────────────────────────────────────────┤
│  ✅ Claude Code (MCP + CLI)             │
│  ✅ Cursor (MCP + IDE)                  │
│  ✅ VS Code + Copilot (Desarrollo)      │
│  ✅ NotebookLM MCP (en background)      │
└─────────────────────────────────────────┘
```

### Setup Mínimo

Si solo quieres una herramienta:
- **Uso principal: AI Research + Chat** → Claude Code
- **Uso principal: Desarrollo + AI** → Cursor
- **Uso principal: Programación rápida** → VS Code + Copilot

---

## Instrucciones Paso a Paso para Cursor

### Paso 1: Instalación

```bash
# Descarga Cursor de https://www.cursor.com/
# O instala vía chocolatey en Windows:
choco install cursor
```

### Paso 2: Primer Inicio

1. Abre Cursor
2. Acepta los términos
3. Conecta con Claude API (en Settings → Cursor Settings → API Key)
4. Paste tu API key de Anthropic

### Paso 3: Configurar el MCP

Abre `.cursor/settings.json` (o equivalente):

```json
{
  "cursor.mcp.servers": {
    "notebooklm": {
      "type": "stdio",
      "command": "node",
      "args": [
        "C:\\Users\\moise\\Documents\\notebooklm-mcp\\dist\\index.js"
      ],
      "disabled": false,
      "env": {
        "NOTEBOOKLM_PROFILE": "full"
      }
    }
  }
}
```

### Paso 4: Usa NotebookLM en Cursor

En el chat (`Ctrl + K`):

```
@notebooklm list_notebooks
```

O más natural:

```
¿Cuáles son mis notebooks? Usa el MCP de NotebookLM.
```

---

## Troubleshooting para Cursor

| Problema | Solución |
|---|---|
| "MCP server no conecta" | Verifica que el comando node funciona: `node --version` |
| "Socket timeout" | Aumenta `BROWSER_TIMEOUT` en variables de entorno |
| "No veo las herramientas" | Recarga Cursor: `Ctrl + Shift + P` → "Reload Window" |
| "Error de autenticación" | Pídele al cliente que ejecute la herramienta `re_auth` |
| "Path incorrecto" | Usa rutas con \\ no / en settings.json en Windows |

---

## Variables de Entorno en Cursor

Si necesitas configurar variables de entorno, en `.cursor/settings.json`:

```json
{
  "cursor.mcp.servers": {
    "notebooklm": {
      "type": "stdio",
      "command": "node",
      "args": ["C:\\Users\\moise\\Documents\\notebooklm-mcp\\dist\\index.js"],
      "env": {
        "HEADLESS": "true",
        "ANSWER_TIMEOUT_MS": "600000",
        "MAX_SESSIONS": "10",
        "NOTEBOOKLM_PROFILE": "full",
        "NOTEBOOKLM_AI_MARKER": "false"
      }
    }
  }
}
```

---

## Integration Diagram

```
┌─────────────────────────────────────────────────────┐
│              Tu Código                              │
├─────────────────────────────────────────────────────┤
│  Python / TypeScript / Go / etc                     │
└──────────────┬──────────────────────────────────────┘
               │
         ┌─────┴─────┐
         ▼           ▼
    ┌────────────┐  ┌──────────────┐
    │ Cursor     │  │ Claude Code  │
    │ (MCP)      │  │ (MCP + CLI)  │
    └────────────┘  └──────────────┘
         │                │
         └────────┬───────┘
                  ▼
        ┌──────────────────────┐
        │  NotebookLM MCP      │
        │  Server (dist)       │
        └──────────────────────┘
                  │
                  ▼
        ┌──────────────────────┐
        │  Chrome/Chromium     │
        │  (Controlled by      │
        │   Patchright)        │
        └──────────────────────┘
                  │
                  ▼
        ┌──────────────────────┐
        │  NotebookLM Web App  │
        │  (Google)            │
        └──────────────────────┘
```

---

## Resumen Rápido

### Para Usar con Claude Code ✅
```
Ya está configurado en ~/.claude.json
Solo falta: ejecutar autenticación una vez
```

### Para Usar con Cursor ✅
```
1. Instala Cursor (https://www.cursor.com/)
2. Abre .cursor/settings.json
3. Añade la configuración MCP (ver arriba)
4. Reinicia Cursor
```

### Para Usar con GitHub Copilot ❌
```
NO está soportado directamente
Alternativas:
- Usa Cursor en su lugar (recomendado)
- O usa NotebookLM MCP en modo HTTP + cliente manual
```

---

## Links Útiles

- **Cursor Documentation:** https://docs.cursor.com/
- **MCP in Cursor:** https://docs.cursor.com/context/mcp
- **Claude API Docs:** https://docs.anthropic.com/
- **NotebookLM:** https://notebook.google.com
- **Este proyecto (fork):** https://github.com/moisesbritez92/notebooklm-mcp

---

## Contacto y Soporte

Si tienes problemas:
1. Revisa `docs/troubleshooting.md` en este proyecto
2. Ve a GitHub Issues del proyecto: https://github.com/moisesbritez92/notebooklm-mcp/issues
3. Documenta:
   - Tu sistema operativo
   - Versión de Node.js (`node --version`)
   - Mensajes de error específicos
   - Pasos para reproducir
