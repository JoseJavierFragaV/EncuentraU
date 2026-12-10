import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { DesgloseCoincidencia, NivelCoincidencia } from './NivelCoincidencia';
import './Gestion.css';

const etiquetas = { PENDIENTE: 'Pendiente', CONFIRMADA: 'Confirmada', RECHAZADA: 'Rechazada' };

function Revision({ caso, token, actualizar }) {
    const [guardando, setGuardando] = useState(false);
    const [mensaje, setMensaje] = useState('');
    async function guardar(e) {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        const decision = e.nativeEvent.submitter?.value;
        if (!decision) return;
        const entrega = decision === 'ENTREGA';
        setGuardando(true);
        setMensaje('');
        try {
            const resultado = await apiRequest(`/coincidencias/${caso.id_coincidencia}/${entrega ? 'entrega' : 'revision'}`, {
                method: entrega ? 'POST' : 'PATCH',
                body: JSON.stringify(entrega
                    ? { nota: datos.get('nota'), entrega_realizada: datos.has('entrega_realizada') }
                    : { nota: datos.get('nota'), decision })
            }, token);
            actualizar(resultado.mensaje);
        } catch (error) {
            setMensaje(error.message);
        } finally {
            setGuardando(false);
        }
    }

    return <article className="gestion-panel">
        <div className="gestion-cabecera">
            <h3>{caso.perdido === caso.encontrado ? caso.perdido : `${caso.perdido} / ${caso.encontrado}`}</h3>
            <span className="gestion-insignia">{caso.es_temporal && 'Temporal · '}{caso.fecha_entrega ? 'Entregada' : etiquetas[caso.estado]} · <NivelCoincidencia nivel={caso.nivel} /></span>
        </div>
        <DesgloseCoincidencia datos={caso.criterios} />
        <details>
            <summary>Comparar reportes y datos de propiedad</summary>
            <div className="gestion-dos-columnas">
                <div><h4>Perdido #{caso.id_reporte_perdido}</h4><p>{caso.descripcion_perdido}</p><p>{caso.caracteristicas_perdido}</p></div>
                <div><h4>Encontrado #{caso.id_reporte_encontrado}</h4><p>{caso.descripcion_encontrado}</p><p>{caso.caracteristicas_encontrado}</p></div>
            </div>
            <p><b>Información del propietario</b></p>
            <p>{caso.nombre_propietario}{!caso.es_temporal && ` · ${caso.correo_propietario}`}</p>
            {!caso.es_temporal && <p>{caso.evidencia || 'Todavía no se ha enviado una solicitud de recuperación.'}</p>}
            {caso.nota_revision && <p><b>Nota de revisión:</b> {caso.nota_revision}</p>}
        </details>
        {!caso.es_temporal && caso.estado !== 'RECHAZADA' && !caso.fecha_entrega && <form className="gestion-form" onSubmit={guardar}>
            <label>{caso.estado === 'PENDIENTE' ? 'Motivo y comprobación de la decisión' : 'Constancia de entrega'}
                <textarea name="nota" rows="2" minLength={8} maxLength={1000} required />
            </label>
            {caso.estado === 'CONFIRMADA' ? <>
                <label className="gestion-checkbox"><input type="checkbox" name="entrega_realizada" required /> Ya se entregó el objeto físicamente.</label>
                <button className="gestion-primario" value="ENTREGA" disabled={guardando || !caso.evidencia || !caso.revisado_por}>Registrar entrega</button>
            </> : <div className="gestion-acciones">
                <button className="gestion-primario" value="CONFIRMADA" disabled={guardando || !caso.evidencia}>Validar y confirmar</button>
                <button className="gestion-secundario" value="RECHAZADA" disabled={guardando}>Rechazar coincidencia</button>
            </div>}
            {mensaje && <p role="alert">{mensaje}</p>}
        </form>}
    </article>;
}

export default function Coincidencias({ token }) {
    const [filtro, setFiltro] = useState('');
    const [alcance, setAlcance] = useState('todos');
    const [pagina, setPagina] = useState(1);
    const [revision, setRevision] = useState(0);
    const [respuesta, setRespuesta] = useState(null);
    const [mensaje, setMensaje] = useState('');
    const clave = `${filtro}:${alcance}:${pagina}:${revision}`;
    useEffect(() => {
        const solicitud = new AbortController();
        const consulta = new URLSearchParams({ pagina, alcance });
        if (filtro) consulta.set('estado', filtro);
        apiRequest(`/coincidencias?${consulta}`, { signal: solicitud.signal }, token)
            .then(datos => { if (!solicitud.signal.aborted) setRespuesta({ clave, datos }); })
            .catch(error => { if (!solicitud.signal.aborted) setRespuesta({ clave, error: error.message }); });
        return () => solicitud.abort();
    }, [token, filtro, alcance, pagina, clave]);

    const actual = respuesta?.clave === clave ? respuesta : null;
    function actualizar(texto) {
        setMensaje(texto);
        setPagina(1);
        setRevision(valor => valor + 1);
    }

    return <section className="gestion">
        <header className="gestion-cabecera">
            <div><h2>Revisión de coincidencias</h2><p>Compara los reportes, verifica la propiedad y documenta la entrega.</p></div>
            <div className="gestion-acciones">
                <label>Estado<select value={filtro} onChange={e => { setFiltro(e.target.value); setPagina(1); setMensaje(''); }}>
                    <option value="">Todos</option>
                    {Object.entries(etiquetas).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
                </select></label>
                <label>Origen<select value={alcance} onChange={e => { setAlcance(e.target.value); setPagina(1); setMensaje(''); }}>
                    <option value="todos">Todos</option>
                    <option value="originales">Originales</option>
                    <option value="temporales">Temporales</option>
                </select></label>
            </div>
        </header>
        {mensaje && <p role="status" className="gestion-aviso">{mensaje}</p>}
        {!actual && <p role="status">Cargando coincidencias…</p>}
        {actual?.error && <p role="alert">{actual.error} <button className="gestion-secundario" onClick={() => actualizar('')}>Reintentar</button></p>}
        {actual?.datos && <>
            {actual.datos.casos.length ? actual.datos.casos.map(caso =>
                <Revision key={caso.id_coincidencia} caso={caso} token={token} actualizar={actualizar} />
            ) : <p className="gestion-panel">No hay coincidencias para este filtro.</p>}
            {(pagina > 1 || actual.datos.hayMas) && <nav className="gestion-acciones" aria-label="Páginas de coincidencias">
                <button disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
                <span>Página {pagina}</span>
                <button disabled={!actual.datos.hayMas} onClick={() => setPagina(pagina + 1)}>Siguiente</button>
            </nav>}
        </>}
    </section>;
}
