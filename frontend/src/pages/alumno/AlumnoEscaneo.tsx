import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrowserQRCodeReader } from '@zxing/browser';
import { ArrowLeft, Camera, CheckCircle2, QrCode, RotateCcw, ScanFace, X } from 'lucide-react';
import { escanearQrAlumno } from '../../services/api';
import { analizarRostro, prepararAnalisisFacial } from '../../services/biometria';

type Comprobante = { curso: string; seccion: string; estado: 'presente' | 'tardanza'; registrado_en: string; minutos_tardanza: number };

export function AlumnoEscaneo() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const procesando = useRef(false);
  const selfieStream = useRef<MediaStream | null>(null);
  const [activo, setActivo] = useState(false);
  const [qrParaSelfie, setQrParaSelfie] = useState('');
  const [intentoSelfie, setIntentoSelfie] = useState(0);
  const [selfieLista, setSelfieLista] = useState(false);
  const [consentimiento, setConsentimiento] = useState(false);
  const [manual, setManual] = useState('');
  const [comprobante, setComprobante] = useState<Comprobante | null>(null);
  const [error, setError] = useState('');
  const [fase, setFase] = useState<'lista' | 'analizando' | 'guardando'>('lista');
  const capturaEnCurso = useRef(false);
  const guardando = fase !== 'lista';
  const prepararModelos = activo || Boolean(qrParaSelfie);
  useEffect(() => {
    if (prepararModelos) {
      void prepararAnalisisFacial();
    }
  }, [prepararModelos]);

  useEffect(() => {
    if (!activo || !videoRef.current) return;
    let cancelado = false;
    let controles: { stop: () => void } | undefined;
    const lector = new BrowserQRCodeReader();
    lector.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, videoRef.current, (result, _error, controlsCallback) => {
      if (cancelado || !result || procesando.current) return;
      procesando.current = true;
      controlsCallback.stop();
      setActivo(false);
      setError('');
      setQrParaSelfie(result.getText());
    }).then((createdControls) => {
      controles = createdControls;
      if (cancelado) controles.stop();
    }).catch((cameraError: unknown) => {
      if (cancelado) return;
      setActivo(false);
      setError(cameraError instanceof Error ? cameraError.message : 'No se pudo abrir la cámara. Revisa los permisos del navegador.');
    });
    return () => { cancelado = true; controles?.stop(); };
  }, [activo]);

  useEffect(() => {
    if (!qrParaSelfie || !videoRef.current) return;
    let cancelado = false;
    setSelfieLista(false);
    setConsentimiento(false);
    const iniciarCamaraSelfie = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('La cámara requiere abrir esta página por HTTPS. Abre el enlace seguro y vuelve a intentarlo.');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (cancelado) { stream.getTracks().forEach((track) => track.stop()); return; }
        selfieStream.current = stream;
        videoRef.current!.srcObject = stream;
        await videoRef.current!.play();
        if (cancelado) return;
        setSelfieLista(true);
        setError('');
      } catch (cameraError) {
        if (cancelado) return;
        setError(cameraError instanceof Error ? cameraError.message : 'Permite el acceso a la cámara frontal para tomar la selfie.');
      }
    };
    void iniciarCamaraSelfie();
    return () => {
      cancelado = true;
      selfieStream.current?.getTracks().forEach((track) => track.stop());
      selfieStream.current = null;
    };
  }, [qrParaSelfie, intentoSelfie]);

  const capturarSelfie = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) { setError('Espera a que la cámara frontal esté lista.'); return; }
    if (!consentimiento || capturaEnCurso.current) return;
    capturaEnCurso.current = true;
    setFase('analizando');
    setError('');
    try {
      const { embedding, foto } = await analizarRostro(video);
      if (videoRef.current !== video || !video.isConnected) return;
      setFase('guardando');
      const respuesta = await escanearQrAlumno(qrParaSelfie, foto, embedding) as Comprobante;
      setComprobante(respuesta);
      setQrParaSelfie('');
      setManual('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la marcación.');
    } finally {
      setFase('lista');
      capturaEnCurso.current = false;
      procesando.current = false;
    }
  };

  const enviarManual = (event: React.FormEvent) => {
    event.preventDefault();
    if (manual.trim()) { setActivo(false); setError(''); setQrParaSelfie(manual.trim()); }
  };

  const cancelarSelfie = () => { setQrParaSelfie(''); setSelfieLista(false); setConsentimiento(false); setError(''); procesando.current = false; };

  if (comprobante) return <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
    <section aria-labelledby="titulo-comprobante" className="mx-auto max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <header role="status" className="bg-[#002238] px-6 py-6 text-white">
        <CheckCircle2 aria-hidden="true" className="mb-3 text-emerald-300" size={36}/>
        <h1 id="titulo-comprobante" className="text-2xl font-bold">Asistencia registrada</h1>
        <p className="mt-2 text-sm text-slate-200">{comprobante.curso} · {comprobante.seccion}</p>
      </header>
      <div className="space-y-5 p-6">
        <dl className="divide-y divide-slate-200 text-sm">
          <div className="flex items-center justify-between gap-3 pb-3">
            <dt>Estado</dt>
            <dd className={`rounded-full px-3 py-1 font-bold ${comprobante.estado === 'tardanza' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>
              {comprobante.estado === 'tardanza' ? `Tardanza · ${comprobante.minutos_tardanza} min` : 'Presente'}
            </dd>
          </div>
          <div className="pt-3"><dt className="text-slate-600">Fecha y hora de Lima</dt><dd className="mt-1 font-semibold">{new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(comprobante.registrado_en))}</dd></div>
        </dl>
        <button onClick={() => navigate('/alumno/dashboard')} className="w-full rounded-xl bg-[#c8102e] p-3 font-semibold text-white">Volver al inicio</button>
      </div>
    </section>
  </main>;

  return <main className="min-h-screen bg-slate-50 p-4 text-slate-800 md:p-8">
    <div className="mx-auto max-w-2xl">
      <button onClick={() => navigate('/alumno/dashboard')} className="mb-5 flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-[#c8102e]"><ArrowLeft size={16}/> Regresar al panel</button>
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg">
        <header className="bg-[#002238] p-6 text-white"><div className="flex items-center gap-3"><div className="rounded-xl bg-white/10 p-3"><QrCode size={22}/></div><div><h1 className="text-xl font-bold">Escanear QR de asistencia</h1><p className="mt-1 text-xs text-slate-300">{qrParaSelfie ? 'Paso 2 de 2 · Verifica tu rostro' : 'Paso 1 de 2 · Apunta la cámara al QR de la clase'}</p></div></div></header>
        <div className="space-y-4 p-5 md:p-7">
          <div className="overflow-hidden rounded-2xl bg-slate-950">
            {activo || qrParaSelfie ? <video ref={videoRef} className="aspect-video w-full object-cover" muted playsInline/> : <div className="flex aspect-video flex-col items-center justify-center gap-3 text-slate-300"><Camera size={38} className="text-slate-500"/><p className="text-xs">La cámara se activa cuando pulses “Iniciar cámara”.</p></div>}
          </div>
          {qrParaSelfie ? <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900"><ScanFace size={18} className="mt-0.5 shrink-0"/><p><b>QR leído.</b> Centra tu rostro. La app verificará que coincida con la foto facial que registraste y guardará esta selfie con la asistencia.</p></div>
            <label className="flex items-start gap-2 text-xs leading-5 text-slate-600"><input type="checkbox" disabled={guardando} checked={consentimiento} onChange={(event) => setConsentimiento(event.target.checked)} className="mt-1"/>Acepto tomar y compartir esta foto con el docente para registrar mi asistencia.</label>
            <button disabled={!selfieLista || !consentimiento || guardando} onClick={capturarSelfie} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#c8102e] py-3 text-sm font-bold text-white hover:bg-[#a60d26] disabled:opacity-50"><Camera size={17}/>{fase === 'analizando' ? 'Analizando tu selfie…' : fase === 'guardando' ? 'Guardando asistencia…' : selfieLista ? 'Tomar selfie y marcar asistencia' : 'Activando cámara frontal…'}</button>
            {!selfieLista && !guardando && <button onClick={() => { setError(''); setIntentoSelfie((value) => value + 1); }} className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2 text-xs font-semibold"><RotateCcw size={14}/> Reintentar cámara frontal</button>}
            <button disabled={guardando} onClick={cancelarSelfie} className="flex w-full items-center justify-center gap-2 py-2 text-xs font-semibold text-slate-500"><X size={14}/> Cancelar y volver a escanear</button>
          </div> : <button disabled={guardando || activo} onClick={() => { setError(''); procesando.current = false; setActivo(true); }} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#c8102e] py-3 text-sm font-bold text-white hover:bg-[#a60d26] disabled:opacity-50"><Camera size={17}/>{activo ? 'Buscando código QR…' : 'Iniciar cámara'}</button>}
          {guardando && <p role="status" className="text-center text-xs text-slate-500">{fase === 'analizando' ? 'Foto capturada. Ya puedes dejar de posar.' : 'Esperando la confirmación del servidor…'}</p>}
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}{!qrParaSelfie && <button onClick={() => { setError(''); setActivo(true); }} className="ml-2 inline-flex items-center gap-1 font-bold underline"><RotateCcw size={12}/> Reintentar</button>}</div>}
          {!qrParaSelfie && <details className="rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer text-xs font-bold text-slate-600">¿No puedes usar la cámara? Ingresar contenido del QR</summary><form onSubmit={enviarManual} className="mt-3 flex gap-2"><input value={manual} onChange={(event) => setManual(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs" placeholder="Pega el texto del QR"/><button disabled={!manual.trim() || guardando} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Continuar</button></form></details>}
          <p className="text-center text-[11px] leading-5 text-slate-400">La foto se guarda con esta asistencia y aparece en la lista del docente. Solo se registra una vez por alumno y sesión. Usa una conexión segura HTTPS para habilitar la cámara del celular.</p>
        </div>
      </section>
    </div>
  </main>;
}

export default AlumnoEscaneo;
