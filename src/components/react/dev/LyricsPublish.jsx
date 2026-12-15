// Only the explicit confirmation below can send anything to Supabase.
import React, { useState, useRef } from 'react';
import { supabase } from '../../../lib/supabase';
import { prepareSync } from '../../../utils/mp3Lyrics';

async function readApproval(song) {
  const response = await fetch(`http://127.0.0.1:8765/lab/${song.id}`, {cache: 'no-store'});
  if (!response.ok) throw Error('No se pudo leer la aprobación local');
  const saved = await response.json();
  return { song, snapshot: JSON.stringify(saved), sync: await prepareSync(song, saved) };
}

export default function LyricsPublish({ approved, selected, disabled, pause }) {
  const dialog = useRef(null);
  const [ready, setReady] = useState([]);
  const [issues, setIssues] = useState([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function prepare(rows, preview = false) {
    pause();
    setBusy(true);
    setStatus('Comprobando letra y tiempos…');
    try {
      if (preview) {
        const { song, sync } = await readApproval(rows[0]);
        if (!window.__REDIL_PRO_PLAYER__) throw Error('Reproductor no disponible');
        await window.__REDIL_PRO_PLAYER__.open({
          url: song.mp3, title: song.titulo, artist: song.cantante, chordpro: song.chordpro,
          sectionMarkers: song.section_markers, previewSync: sync, autoPlay: false, expand: true,
        });
        setStatus('Vista previa local');
        return;
      }
      const ok = [], excluded = [];
      for (const row of rows) {
        try { ok.push(await readApproval(row)); }
        catch (e) { excluded.push(row.titulo + ' · ' + e.message); }
      }
      setReady(ok);
      setIssues(excluded);
      setStatus('');
      dialog.current.showModal();
    } catch (e) { setStatus(e.message); }
    finally { setBusy(false); }
  }

  async function publish() {
    if (busy || !ready.length) return;
    setBusy(true);
    let count = 0;
    try {
      const {data, error} = await supabase.rpc('is_current_user_admin');
      if (error || data !== true) throw Error('Inicia sesión con una cuenta de administración');
      for (const entry of ready) {
        const { song, snapshot, sync } = entry;
        setStatus(`Publicando ${count+1} de ${ready.length} · ${song.titulo}`);
        const latest = await readApproval(song);
        if (latest.snapshot !== snapshot) throw Error(`Cambió la revisión de ${song.titulo}. Vuelve a preparar el lote.`);
        const result = await supabase.rpc('publish_mp3_lyrics', { p_id: song.id, p_sync: sync });
        if (result.error) throw Error(result.error.code === 'PGRST202'
          ? 'Falta instalar la migración del karaoke en Supabase' : result.error.message);
        count++;
      }
      setStatus(`Publicadas en Supabase · ${count}`);
      dialog.current.close();
    } catch (e) {
      setStatus(`Publicaciones confirmadas · ${count}. ${e.message}`);
    } finally {
      setReady(rows => rows.slice(count));
      setBusy(false);
    }
  }

  const button = 'rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold disabled:opacity-40';
  return <div className="space-y-2 text-xs">
    {selected && <div className="flex gap-2">
      <button className={button} disabled={disabled || busy} onClick={() => prepare([selected], true)}>Probar karaoke</button>
      <button className={button} disabled={disabled || busy} onClick={() => prepare([selected])}>Publicar esta</button>
    </div>}
    <button className="w-full rounded-lg bg-emerald-300 px-3 py-2 font-bold text-zinc-950 disabled:opacity-40"
      disabled={!approved.length || disabled || busy} onClick={() => prepare(approved)}>
      Revisar para publicar ({approved.length})
    </button>
    <p role="status" className="text-emerald-200">{status}</p>
    <dialog ref={dialog} onCancel={e => { if (busy) e.preventDefault(); }}
      aria-label="Confirmar publicación" className="m-auto w-[min(92vw,36rem)] rounded-2xl border border-white/20 bg-zinc-900 p-6 text-zinc-100 backdrop:bg-black/75">
      <h2 className="text-lg font-bold">Publicar karaoke en Supabase</h2>
      <p className="my-2 text-sm">Solo se actualizarán los tiempos de karaoke de estas {ready.length} canciones. Se conservarán los marcadores de sección.</p>
      <div className="max-h-[48vh] overflow-auto text-sm">
        <ol className="list-inside list-decimal">{ready.map(({song,sync}) => <li key={song.id} className="border-b border-white/10 py-2">{song.titulo} · {song.cantante} · {sync.lines.length} líneas</li>)}</ol>
        {!!issues.length && <div className="mt-4 text-amber-200"><b>Quedan fuera ({issues.length})</b>
          {issues.map((msg,i) => <p key={i} className="py-1">{msg}</p>)}</div>}
      </div>
      <p role="status" className="my-2 text-amber-100">{status}</p>
      <div className="flex justify-end gap-3">
        <button className={button} disabled={busy} onClick={() => dialog.current.close()}>Cerrar</button>
        <button className="rounded-lg bg-emerald-300 px-4 py-2 font-bold text-zinc-950 disabled:opacity-40" disabled={!ready.length || busy || disabled} onClick={publish}>Confirmar y publicar ({ready.length})</button>
      </div>
    </dialog>
  </div>;
}
