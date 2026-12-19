import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { ChevronRight, ListMusic, Loader2 } from 'lucide-react';

export default function PanelGestionRepertorio({ libraryScope = 'general' }) {
  const isSinFiltros = libraryScope === 'sin_filtros';
  const headingId = `repertoire-management-${isSinFiltros ? 'sin-filtros' : 'general'}-title`;
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleAccess = async () => {
    try {
      setLoading(true);
      setErrorMessage('');
      const { data: { session }, error } = await supabase.auth.getSession();

      if (error || !session) {
        window.location.href = '/login';
        return;
      }

      window.location.href = isSinFiltros ? '/admin/sin-filtros' : '/admin';
    } catch (err) {
      console.error('Error verificando sesión:', err);
      setErrorMessage('No se pudo verificar tu sesión. Intenta de nuevo.');
      setLoading(false);
    }
  };

  return (
    <section aria-labelledby={headingId}>
      <button
        type="button"
        onClick={handleAccess}
        disabled={loading}
        aria-busy={loading}
        className="ui-no-press flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.03] disabled:opacity-70 dark:hover:bg-white/[0.04]"
      >
        <span className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] text-white ${isSinFiltros ? 'bg-[#AF52DE]' : 'bg-action'}`}>
          <ListMusic className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span id={headingId} className="block text-[16px] font-semibold leading-snug text-content">{isSinFiltros ? 'Repertorio de Sin Filtros' : 'Repertorio general'}</span>
          <span className="mt-0.5 block text-[13px] !font-normal leading-snug text-content-muted">
            {isSinFiltros ? 'Canciones solo para los servicios de Sin Filtros.' : 'Canciones, tonos y recursos de la iglesia.'}
          </span>
          {errorMessage && (
            <span className="mt-1 block text-[13px] font-semibold text-danger" role="alert">{errorMessage}</span>
          )}
        </span>
        {loading
          ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-content-muted" aria-hidden="true" />
          : <ChevronRight className="h-5 w-5 shrink-0 text-[#C4C4C7] dark:text-white/30" aria-hidden="true" />}
      </button>
    </section>
  );
}
