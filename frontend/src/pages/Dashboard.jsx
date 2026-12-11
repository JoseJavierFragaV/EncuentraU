import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import './Gestion.css';

const formato = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });
const estados = { PUBLICADO: 'Publicado', EN_REVISION: 'En revisión', RECUPERADO: 'Recuperado', CERRADO: 'Cerrado' };

function Barras({ titulo, filas }) {
    const maximo = Math.max(1, ...filas.map(fila => fila.total));
    return <section className="gestion-panel">
        <h3>{titulo}</h3>
        {filas.length ? <ul className="gestion-barras">
            {filas.map(fila => <li key={fila.nombre}>
                <span>{estados[fila.nombre] || fila.nombre}</span>
                <meter aria-label={estados[fila.nombre] || fila.nombre} value={fila.total} max={maximo} />
                <strong>{formato.format(fila.total)}</strong>
            </li>)}
        </ul> : <p>Sin registros en este período.</p>}
    </section>;
}

export default function Dashboard({ token, onSeccion }) {
    const [filtros, setFiltros] = useState({ desde: '', hasta: '', alcance: 'originales' });
    const [solicitud, setSolicitud] = useState(0);
    const [respuesta, setRespuesta] = useState(null);
    const consulta = new URLSearchParams(filtros).toString();
    const clave = `${consulta}:${solicitud}`;
    useEffect(() => {
        const controlador = new AbortController();
        apiRequest(`/dashboard?${consulta}`, { signal: controlador.signal }, token)
            .then(datos => { if (!controlador.signal.aborted) setRespuesta({ datos, clave }); })
            .catch(error => { if (!controlador.signal.aborted) setRespuesta({ error: error.message, clave }); });
        return () => controlador.abort();
    }, [consulta, clave, token]);
    const actual = respuesta?.clave === clave ? respuesta : null;
    const actualizar = e => {
        e.preventDefault();
        setFiltros(Object.fromEntries(new FormData(e.currentTarget)));
        setSolicitud(valor => valor + 1);
    };

    const indicadores = actual?.datos?.indicadores;
    return <section className="gestion">
        <header className="gestion-cabecera">
            <div><h2>Actividad y recuperación</h2><p>Reportes, coincidencias y entregas del campus.</p></div>
            <button className="gestion-primario" onClick={() => onSeccion('Coincidencias')}>Revisar coincidencias</button>
        </header>
        <form className="gestion-filtros" onSubmit={actualizar}>
            <label>Desde<input name="desde" type="date" /></label>
            <label>Hasta<input name="hasta" type="date" /></label>
            <label>Registros<select name="alcance" defaultValue="originales">
                <option value="originales">Originales</option><option value="temporales">Temporales</option><option value="todos">Todos</option>
            </select></label>
            <button className="gestion-primario">Aplicar filtros</button>
        </form>
        {!actual && <p role="status">Cargando indicadores…</p>}
        {actual?.error && <p role="alert">{actual.error} <button onClick={() => setSolicitud(valor => valor + 1)}>Reintentar</button></p>}
        {indicadores && <>
            <div className="gestion-kpis">
                {[
                    ['Reportes', indicadores.reportes], ['Perdidos', indicadores.perdidos], ['Encontrados', indicadores.encontrados],
                    ['Publicados', indicadores.publicados], ['En revisión', indicadores.revision], ['Coincidencias pendientes', indicadores.pendientes],
                    ['Coincidencias confirmadas', indicadores.confirmadas], ['Objetos recuperados', indicadores.recuperados],
                    ['Entregas', indicadores.entregas], ['Tasa de recuperación', `${formato.format(indicadores.tasa)} %`],
                    ['Tiempo medio de entrega', indicadores.horas == null ? 'Sin entregas' : `${formato.format(indicadores.horas)} h`]
                    
                ].map(([etiqueta, valor]) => <article className="gestion-kpi" key={etiqueta}>
                    <span>{etiqueta}</span><strong>{typeof valor === 'number' ? formato.format(valor) : valor}</strong>
                </article>)}
            </div>
            <div className="gestion-dos-columnas">
                <Barras titulo="Reportes por categoría" filas={actual.datos.categorias} />
                <Barras titulo="Reportes por ubicación" filas={actual.datos.ubicaciones} />
                <Barras titulo="Reportes por estado" filas={actual.datos.estados} />
                <section className="gestion-panel">
                
            <h3>Incidencias por evento</h3>
                <table className="gestion-meses"><thead><tr><th>Evento</th><th>Pérdidas</th><th>Hallazgos</th><th>Total</th></tr> </thead>
                    <tbody> {(actual.datos.eventos || []).map(e => (<tr key={e.nombre}><td>{e.nombre}</td><td>{e.perdidos}</td><td>{e.encontrados}</td><td>{e.total}</td></tr>))}</tbody>
                </table>
                </section>
 
                <section className="gestion-panel">
                    <h3>Actividad por mes</h3>
                    {actual.datos.meses.length ? <table className="gestion-meses"><thead><tr><th>Mes</th><th>Reportes</th><th>Entregas</th></tr></thead>
                        <tbody>{actual.datos.meses.map(mes => <tr key={mes.nombre}><th scope="row">{mes.nombre}</th><td>{mes.reportes}</td><td>{mes.entregas}</td></tr>)}</tbody>
                    </table> : <p>Sin actividad registrada.</p>}
                </section>
            </div>
            <p className="gestion-ayuda">La tasa compara objetos perdidos recuperados con los reportados como perdidos en el período. Las entregas se cuentan por su fecha de registro.</p>
        </>}
    </section>;
}
