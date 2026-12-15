#!/bin/zsh
# Laboratorio de letras (local): arranca el servidor de la app y el alineador
# stable-ts si no están corriendo, y abre http://localhost:4321/dev/letras.
# Revisión local. Publicar en Supabase requiere confirmación en la pantalla.
# Uso: doble clic en "Laboratorio de Letras.command" del Escritorio.

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$HOME/Library/Logs/redil-lyrics-lab"
APP_URL="http://localhost:4321"
LAB_URL="$APP_URL/dev/letras"
ALIGNER_URL="http://127.0.0.1:8765/health"

mkdir -p "$LOG_DIR"
cd "$PROJECT_DIR" || exit 1

# Node puede venir de nvm (la ventana de Terminal no siempre lo carga).
if ! command -v npm >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  source "$HOME/.nvm/nvm.sh"
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "No encontré npm. Instala Node o abre una terminal donde 'npm' funcione."
  read -k 1 "?Presiona una tecla para cerrar…"
  exit 1
fi
if [ ! -x "$HOME/.local/share/redil-lyrics-align/.venv/bin/python" ]; then
  echo "Falta el alineador (stable-ts) en ~/.local/share/redil-lyrics-align."
  read -k 1 "?Presiona una tecla para cerrar…"
  exit 1
fi

responds() { curl -s -o /dev/null -m 3 "$1"; }

STARTED_PIDS=()
cleanup() {
  if (( ${#STARTED_PIDS[@]} )); then
    echo "\nApagando lo que abrió este acceso directo…"
    for pid in "${STARTED_PIDS[@]}"; do
      pkill -P "$pid" 2>/dev/null
      kill "$pid" 2>/dev/null
    done
  fi
}
trap cleanup EXIT INT TERM

if responds "$ALIGNER_URL"; then
  echo "✓ Alineador ya estaba corriendo."
else
  echo "▶ Arrancando el alineador (stable-ts)…"
  npm run align:server > "$LOG_DIR/alineador.log" 2>&1 &
  STARTED_PIDS+=($!)
fi

if responds "$APP_URL/login"; then
  echo "✓ Servidor de la app ya estaba corriendo."
else
  echo "▶ Arrancando el servidor de la app (puede tardar 1–2 min la primera vez)…"
  npm run dev > "$LOG_DIR/app.log" 2>&1 &
  STARTED_PIDS+=($!)
fi

echo "Esperando a que todo responda…"
for i in {1..120}; do
  if responds "$ALIGNER_URL" && responds "$APP_URL/login"; then
    break
  fi
  sleep 2
done

if ! responds "$APP_URL/login"; then
  echo "✗ La app no respondió. Revisa $LOG_DIR/app.log"
elif ! responds "$ALIGNER_URL"; then
  echo "✗ El alineador no respondió. Revisa $LOG_DIR/alineador.log"
else
  echo "✓ Listo. Abriendo $LAB_URL"
  [ -z "$LYRICS_LAB_NO_OPEN" ] && open "$LAB_URL"
fi

echo "\nDeja esta ventana abierta mientras uses el laboratorio."
echo "Para apagar: Ctrl+C o cierra la ventana."
echo "Registros: $LOG_DIR"
if (( ${#STARTED_PIDS[@]} )); then
  wait
else
  echo "(No arranqué nada nuevo; puedes cerrar esta ventana.)"
  read -k 1 "?Presiona una tecla para cerrar…"
fi
