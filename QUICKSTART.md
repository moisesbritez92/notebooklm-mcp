# NotebookLM MCP - Quick Start

## ✅ Estado Actual

- ✅ Repositorio clonado
- ✅ npm install completado
- ✅ Código compilado
- ✅ Registrado en Claude Code

## ⏳ Próximo Paso: Autenticación (IMPORTANTE)

Necesitas autenticarte con Google UNA SOLA VEZ.

### Opción A: Desde Línea de Comandos

```powershell
cd C:\Users\moise\Documents\notebooklm-mcp
npx notebooklm-mcp@latest --show-browser=true
```

**¿Qué verás?**
1. Se abrirá Chrome
2. Verás login de Google
3. Inicia sesión
4. El servidor mostrará "Ready to receive requests!"
5. Presiona `Ctrl+C` para cerrar

**¿Qué pasa después?**
- Tu autenticación se guarda
- Próximas veces NO necesitarás volver a loguear
- Claude Code puede usar el MCP inmediatamente

### Opción B: Desde Claude Code

Simplemente usa Claude Code y cuando intentes usar una herramienta del MCP:
1. Claude Code intentará iniciar el servidor
2. Si no hay autenticación, se abrirá una ventana
3. Completa el login
4. ¡Listo!

---

## 🎯 Primeras Pruebas

### Test 1: Ver el Estado del Servidor

```powershell
cd C:\Users\moise\Documents\notebooklm-mcp
npx notebooklm-mcp get_health
```

Debería mostrar:
```
✅ Server healthy
Auth state: authenticated
Sessions: 0
Profile: full
Tools: 20 active
```

### Test 2: Listar Notebooks (después de autenticar)

```powershell
npx notebooklm-mcp list_notebooks
```

Debería mostrar: `[]` (vacío, o tus notebooks si ya tienes)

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

### Default: Full (20 herramientas)

Todas disponibles. Buen balance.

```bash
npx notebooklm-mcp config set profile full
```

### Ligero: Minimal (5 herramientas)

Si quieres menos opciones:

```bash
npx notebooklm-mcp config set profile minimal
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
| "Auth failed" | Ejecuta `npx notebooklm-mcp re_auth` |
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
- GitHub: https://github.com/PleasePrompto/notebooklm-mcp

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
- ✅ Puedes revisar el código: https://github.com/PleasePrompto/notebooklm-mcp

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
- [ ] Pasé el health check: `npx notebooklm-mcp get_health`
- [ ] Probé en Claude Code
- [ ] Leí SETUP_GUIDE.md
- [ ] Leí EJEMPLOS_USO.md
- [ ] Decidí si usar Claude Code o Cursor
- [ ] Estoy listo para usarlo

---

## ⚡ Comandos Rápidos

```powershell
# Autenticación
npx notebooklm-mcp --show-browser=true

# Ver estado
npx notebooklm-mcp get_health

# Listar notebooks
npx notebooklm-mcp list_notebooks

# Resetear autenticación
npx notebooklm-mcp re_auth

# Limpiar todo (⚠️ destructivo)
npx notebooklm-mcp cleanup_data

# Cambiar perfil
npx notebooklm-mcp config set profile minimal
```

---

## 🆘 ¿Problemas?

1. **Revisa:** `docs/troubleshooting.md`
2. **Busca:** https://github.com/PleasePrompto/notebooklm-mcp/issues
3. **Reporta:** Incluye:
   - Versión de Node.js
   - SO (Windows, Mac, Linux)
   - Error message exacto
   - Pasos para reproducir

---

## 🎉 ¡Listo!

Ejecuta esto ahora:

```powershell
cd C:\Users\moise\Documents\notebooklm-mcp
npx notebooklm-mcp@latest --show-browser=true
```

Completa el login y estarás listo para usar el NotebookLM MCP con Claude Code.

**Tiempo estimado:** 5-10 minutos

---

## Links Finales

| Recurso | URL |
|---------|-----|
| Este Proyecto | https://github.com/PleasePrompto/notebooklm-mcp |
| NotebookLM | https://notebooklm.google.com |
| Claude Code | https://www.anthropic.com/claude-code |
| Cursor | https://www.cursor.com/ |
| MCP Spec | https://modelcontextprotocol.io/ |

---

**¿Necesitas más ayuda?** Ve a `SETUP_GUIDE.md` o `EJEMPLOS_USO.md`

**¿Quieres usar Cursor?** Ve a `COPILOT_CURSOR_CONFIG.md`

**¿Quieres información técnica?** Lee `README.md`
