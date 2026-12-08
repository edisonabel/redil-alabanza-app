# Redil Alabanza

App del ministerio de alabanza: programación y equipos, repertorio con ChordPro, ensayo con
multipistas, director en vivo (LIVE), monitor, impresión de hojas y herramientas como la biblioteca
de acordes. Se usa en vivo en los servicios, así que **main siempre tiene que estar sano**.

- **Astro 7** (SSR) con islas de **React 19** y **Tailwind CSS v4**
- **Supabase**: sesión, base de datos con RLS y funciones
- **Netlify**: hosting y funciones del servidor; publica solo cada cambio en `main`
- **Cloudflare R2** (`stems.alabanzaredilestadio.com`): audio y stems
- PWA con notificaciones push; envoltura iOS con Capacitor (`ios/`)

El mapa detallado del código está en [MAPA_CODEBASE_ALABANZA.md](MAPA_CODEBASE_ALABANZA.md).

## Empezar

1. Node 24 (el mismo que usan las verificaciones de GitHub).
2. `npm ci` (agrega `PUPPETEER_SKIP_DOWNLOAD=true` si no vas a generar PDFs en local).
3. Copia `.env.example` a `.env` y completa los valores. **Nunca subas `.env`.**
   `SUPABASE_SERVICE_ROLE_KEY` es la clave de servicio de la base real: no la uses para pruebas.
4. `npm run dev` y abre la dirección que muestra la terminal.

Para usar una Mac como servidor dentro de la misma red Wi-Fi, mira
[docs/local-mac-server.md](docs/local-mac-server.md).

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compila la app como en Netlify (revisa además que no se cuelen archivos privados) |
| `npm run test:ci` | Todas las pruebas que no necesitan claves, servidor ni navegador |
| `npm run test:<nombre>` | Una prueba suelta; la lista está en `package.json` |
| `npm run check` | Revisión de tipos (hoy tiene errores viejos, todavía no bloquea) |

Las pruebas `*-browser` abren un navegador contra el servidor local y necesitan una sesión iniciada:
se corren a mano. `npm run test:authorization` usa la base real con la clave de servicio: no la
corras sin saber exactamente qué hace.

## Verificaciones automáticas

En cada PR y en cada cambio a `main`, GitHub corre `npm run test:ci` y `npm run build`
([.github/workflows/verificaciones.yml](.github/workflows/verificaciones.yml)). No despliega nada ni
toca Netlify, Supabase o R2. Una prueba nueva `test:*` entra sola; para dejar una fuera hay que
anotarla con su motivo en [scripts/run-ci-tests.mjs](scripts/run-ci-tests.mjs).

## Publicar

1. Trabaja en una rama y abre un PR hacia `main`.
2. Espera las verificaciones en verde y la vista previa de Netlify.
3. Al unir el PR a `main`, Netlify publica la app en unos minutos.

Evita publicar cambios grandes del director en vivo, el ensayo o el audio la semana de un servicio.

## Base de datos

Las migraciones están en [migrations/](migrations/) y se aplican a mano en Supabase. La base es
compartida con la app en vivo: **ninguna migración se aplica sin revisarla y aprobarla antes.**

## Más documentación

- [docs/chordpro-importar.md](docs/chordpro-importar.md) y
  [docs/chordpro-print-invariants.md](docs/chordpro-print-invariants.md): ChordPro e impresión
- [docs/reaper/LEEME.md](docs/reaper/LEEME.md): mapear secciones desde REAPER
