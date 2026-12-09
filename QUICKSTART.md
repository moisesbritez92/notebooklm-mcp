# NotebookLM MCP - Quick Start

## ✅ Estado Actual

- ✅ Repositorio clonado
- ✅ npm install completado
- ✅ Código compilado
- ✅ Registrado en Claude Code

## 📦 Instalación (desde el fork)

Este proyecto se instala desde el fork
https://github.com/moisesbritez92/notebooklm-mcp. El paquete `notebooklm-mcp`
de npm (`npx notebooklm-mcp`) es la versión original sin mantenimiento y no
funciona con la interfaz actual de NotebookLM: no lo uses.

```powershell
git clone https://github.com/moisesbritez92/notebooklm-mcp
cd notebooklm-mcp
npm install
```

`npm install` también compila el servidor en `dist\index.js`.

Registra el servidor en Claude Code (con la ruta absoluta de tu clon):

```powershell
claude mcp add notebooklm -- node C:/Users/moise/Documents/notebooklm-mcp/dist/index.js
```

Para actualizar más adelante: `git pull` y `npm install` dentro de la carpeta.

## ⏳ Próximo Paso: Autenticación (IMPORTANTE)

Necesitas autenticarte con Google UNA SOLA VEZ. Se hace desde Claude Code,
no desde la terminal:

1. Abre Claude Code y pídele: `Ejecuta setup_auth de NotebookLM`
2. Se abrirá Chrome con el login de Google
3. Inicia sesión (tienes hasta 10 minutos)
4. ¡Listo!

**¿Qué pasa después?**
- Tu sesión se guarda en el perfil de Chrome del MCP
- Próximas veces NO necesitarás volver a loguear
- Si cambias de cuenta o falla la autenticación, pídele a Claude `re_auth`

---

## 🎯 Primeras Pruebas

Las herramientas del MCP (`get_health`, `list_notebooks`, etc.) no son
comandos de terminal: se las pides a Claude Code en el chat.

### Test 1: Ver el Estado del Servidor

En Claude Code:
```
Usa get_health de NotebookLM
```

Debería indicar `authenticated: true`.

### Test 2: Listar Notebooks (después de autenticar)

En Claude Code:
```
Lista los notebooks de mi cuenta de NotebookLM
```

Usa `list_account_notebooks` y muestra todos los notebooks de tu cuenta.
`list_notebooks` muestra solo los que agregaste a la librería local
(al principio estará vacía).

### Test 3: En Claude Code

1. Abre Claude Code
2. En cualquier conversación, pregunta:
   ```
   ¿Qué herramientas de NotebookLM tengo disponibles?
   ```
3. Claude debería listar todas las herramientas

---

## 📁 Archivos Importantes

```
C:\Users\moise\Documents\notebooklm-mcp\
├── dist/                      # Código compilado ← Lo que usa Claude Code
├── src/                        # Código fuente TypeScript
├── docs/                       # Documentación oficial
├── package.json                # Dependencias
├── README.md                   # README oficial (muy completo)
│
├── QUICKSTART.md              # Este archivo
├── SETUP_GUIDE.md             # Guía detallada de configuración
├── EJEMPLOS_USO.md            # Ejemplos prácticos
└── COPILOT_CURSOR_CONFIG.md   # Config para Cursor (NO Copilot)
```

---

## 🚀 Casos de Uso Inmediatos

### Caso 1: Chat Simple

En Claude Code:

```
Tengo un notebook sobre Python en NotebookLM.
La URL es: https://notebooklm.google.com/notebook/XXXXX

¿Puedes:
1. Agregarlo a mi librería
2. Preguntarme: "¿Cuáles son los conceptos clave?"
```

### Caso 2: Agregar Fuentes

```
Quiero un notebook sobre "Climate Change".
Agrega estas fuentes:
- https://ejemplo.com/climate-report.pdf
- Un texto que te daré después

Luego hazme un resumen.
```

### Caso 3: Audio Overview

```
Genera un podcast sobre mi notebook.
Luego descárgalo para escuchar.
```

---

## 🔧 Configuración de Perfiles

Estos comandos se ejecutan en la terminal, desde la carpeta del repo.

### Default: Full (todas las herramientas)

Todas disponibles. Buen balance.

```bash
node dist/index.js config set profile full
```

### Ligero: Minimal (5 herramientas)

Si quieres menos opciones:

```bash
node dist/index.js config set profile minimal
```

Herramientas en minimal:
- ask_question
- list_notebooks
- get_notebook
- select_notebook
- get_health

---

## 🐛 Troubleshooting Rápido

| Problema | Fix |
|---|---|
| "Cannot find Chrome" | Instala Chrome o usa `set BROWSER_CHANNEL=chromium` |
| "Auth failed" | Pídele a Claude Code que ejecute `re_auth` |
| "Socket timeout" | Aumenta `set ANSWER_TIMEOUT_MS=1200000` (20 min) |
| "Too many sessions" | Cierra sesiones antiguas en Claude Code |
| "MCP no aparece en Claude Code" | Reinicia Claude Code `Ctrl+Shift+J` |

---

## 📚 Documentación Por Nivel

### Nivel 1: Principiante
- Lee: **Este archivo (QUICKSTART.md)**
- Luego: **SETUP_GUIDE.md**

### Nivel 2: Usuario Normal
- Lee: **EJEMPLOS_USO.md**
- Consulta: **README.md** (sección Tools)

### Nivel 3: Avanzado
- Revisa: **docs/tools.md** (esquema completo)
- Usa: **docs/configuration.md** (vars de entorno)
- Debugging: **docs/troubleshooting.md**

### Nivel 4: Desarrollador
- Revisa: **src/** (código fuente)
- GitHub: https://github.com/moisesbritez92/notebooklm-mcp

---

## 🎓 Flow de Aprendizaje Sugerido

```
Día 1: Setup
├── Ejecutar autenticación (10 min)
├── Leer SETUP_GUIDE.md (15 min)
└── Test básico en Claude Code (10 min)

Día 2: Operación
├── Leer EJEMPLOS_USO.md (30 min)
├── Probar Ejemplo 1 (Agregar notebook)
├── Probar Ejemplo 2 (Hacer pregunta)
└── Probar Ejemplo 3 (Agregar fuente)

Día 3+: Experimentación
├── Tus propios casos de uso
├── Integración en tus workflows
└── Optimización según necesidad
```

---

## 💡 Tips Pro

### Tip 1: Multi-Notebook Workflow
```
# En Claude Code:
Aquí tengo 3 notebooks. Compáralos:
1. Proyecto A - Reqs (URL)
2. Proyecto A - Tech Design (URL)  
3. Proyecto A - Status (URL)

¿Cuáles son las dependencias entre ellos?
```

### Tip 2: Batch Processing
```
Genera 5 Audio Overviews simultáneamente
para mis 5 notebooks principales.
```

### Tip 3: Citation Chain
```
Dame respuesta con citas.
Luego, investiga más en cada cita.
Finalmente, dame un documento markdown compilado.
```

### Tip 4: Session Reuse
```
Mantén vivo el notebook para múltiples preguntas
sin perder contexto.
```

---

## 🔐 Seguridad

- ✅ Las cookies se guardan **localmente** en: `%APPDATA%\notebooklm-mcp\`
- ✅ **No se envían** a servidores de terceros
- ✅ Solo a Google (autenticación estándar)
- ✅ El MCP es **software libre** (MIT License)
- ✅ Puedes revisar el código: https://github.com/moisesbritez92/notebooklm-mcp

---

## 📊 Comparación Rápida

### Claude Code vs Cursor

| Feature | Claude Code | Cursor |
|---------|------------|--------|
| Setup Time | 5 min | 10 min |
| MCP Support | ✅ 100% | ✅ 100% |
| IDE | Standalone | VS Code based |
| Multi-Herramienta | ✅ MCP + Shell | ✅ MCP + Shell |
| Precio | Incl. Claude Pro | ~$20/mes |
| Recomendación | Chat/Research | Desarrollo |

---

## 🎯 Checklist Pre-Uso

- [ ] Ejecuté autenticación con Google
- [ ] Pasé el health check: pedí `get_health` en Claude Code
- [ ] Probé en Claude Code
- [ ] Leí SETUP_GUIDE.md
- [ ] Leí EJEMPLOS_USO.md
- [ ] Decidí si usar Claude Code o Cursor
- [ ] Estoy listo para usarlo

---

## ⚡ Comandos Rápidos

En la terminal (desde la carpeta del repo):

```powershell
# Actualizar el fork
git pull
npm install

# Cambiar perfil
node dist/index.js config set profile minimal

# Ver configuración
node dist/index.js config get
```

En Claude Code (pídeselo en el chat):

```
setup_auth      → autenticación (abre Chrome)
get_health      → ver estado
list_notebooks  → notebooks de la librería local
re_auth         → resetear autenticación
cleanup_data    → limpiar todo (⚠️ destructivo)
```

---

## 🆘 ¿Problemas?

1. **Revisa:** `docs/troubleshooting.md`
2. **Busca:** https://github.com/moisesbritez92/notebooklm-mcp/issues
3. **Reporta:** Incluye:
   - Versión de Node.js
   - SO (Windows, Mac, Linux)
   - Error message exacto
   - Pasos para reproducir

---

## 🎉 ¡Listo!

Abre Claude Code y pídele:

```
Ejecuta setup_auth de NotebookLM
```

Completa el login en la ventana de Chrome y estarás listo para usar el NotebookLM MCP con Claude Code.

**Tiempo estimado:** 5-10 minutos

---

## Links Finales

| Recurso | URL |
|---------|-----|
| Este Proyecto | https://github.com/moisesbritez92/notebooklm-mcp |
| Proyecto original (archivado) | https://github.com/PleasePrompto/notebooklm-mcp |
| NotebookLM | https://notebook.google.com |
| Claude Code | https://www.anthropic.com/claude-code |
| Cursor | https://www.cursor.com/ |
| MCP Spec | https://modelcontextprotocol.io/ |

---

**¿Necesitas más ayuda?** Ve a `SETUP_GUIDE.md` o `EJEMPLOS_USO.md`

**¿Quieres usar Cursor?** Ve a `COPILOT_CURSOR_CONFIG.md`

**¿Quieres información técnica?** Lee `README.md`
