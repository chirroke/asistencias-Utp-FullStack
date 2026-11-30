import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from './Modal';

type Props = {
  id: string;
  nombre: string | null;
  obtener: (id: string, signal: AbortSignal) => Promise<Blob>;
  cerrar: () => void;
};

export function VistaPreviaSustento({ id, nombre, obtener, cerrar }: Props) {
  const [archivo, setArchivo] = useState<{ url: string; tipo: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    async function cargar() {
      try {
        const blob = await obtener(id, controller.signal);
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setArchivo({ url, tipo: blob.type });
      } catch {
        if (!controller.signal.aborted) setError('No se pudo cargar el sustento. Cierra esta ventana y vuelve a intentarlo.');
      }
    }
    void cargar();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, obtener]);

  return (
    <Modal titleId="titulo-sustento" onClose={cerrar} className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div className="min-w-0">
          <h2 id="titulo-sustento" className="text-lg font-bold">Sustento de la justificación</h2>
          {nombre && <p className="break-all text-sm text-slate-600">{nombre}</p>}
        </div>
        <button type="button" onClick={cerrar} className="rounded-lg border px-4 py-2 text-sm font-semibold">Cerrar</button>
      </div>
      <div className="bg-slate-50 p-4">
        {error && <p role="alert">{error}</p>}
        {!error && !archivo && <p role="status">Cargando archivo…</p>}
        {archivo && (archivo.tipo === 'application/pdf' ? (
          <object data={archivo.url} type="application/pdf" aria-label="Vista previa del PDF" className="h-[55dvh] w-full">
            <p>Tu navegador no puede mostrar este PDF. Puedes descargarlo para abrirlo.</p>
          </object>
        ) : archivo.tipo === 'image/jpeg' || archivo.tipo === 'image/png' ? (
          <img src={archivo.url} alt={nombre || 'Sustento adjunto'} className="mx-auto max-h-[55dvh] max-w-full object-contain" />
        ) : <p>Puedes descargar este archivo para abrirlo.</p>)}
      </div>
      {archivo && <footer className="border-t p-4">
        <a href={archivo.url} download={nombre || 'sustento'} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
          <Download size={16} aria-hidden="true" /> Descargar archivo
        </a>
      </footer>}
    </Modal>
  );
}
