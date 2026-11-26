import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import FormularioEstudiante from './FormularioEstudiante';
import './PortalEstudiante.css';

const estados = {
    PUBLICADO: 'Publicado', EN_REVISION: 'En revisión', RECUPERADO: 'Recuperado', CERRADO: 'Cerrado',
    PENDIENTE: 'Pendiente', CONFIRMADA: 'Confirmada'
};
const tipos = { PERDIDO: 'Perdido', ENCONTRADO: 'Encontrado' };
const fechaCorta = new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeZone: 'UTC' });

const fechaVisible = valor => valor ? fechaCorta.format(new Date(valor.slice(0, 10))) : 'Sin fecha';
const textoBusqueda = texto => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const claveCatalogo = (reporte, campo) => reporte[`id_${campo}`] != null
    ? String(reporte[`id_${campo}`]) : `nombre:${reporte[campo]}`;

function opcionesCatalogo(reportes, campo) {
    const opciones = new Map(
        reportes.filter(reporte => reporte[campo]).map(reporte => [claveCatalogo(reporte, campo), reporte[campo]])
    );
    return [...opciones].sort((a, b) => a[1].localeCompare(b[1], 'es'));
}

function useRecurso(ruta, token) {
    const [respuesta, setRespuesta] = useState({});
    const [intento, setIntento] = useState(0);
    const vigente = respuesta.ruta === ruta && respuesta.token === token && respuesta.intento === intento;

    useEffect(() => {
        const solicitud = new AbortController();
        apiRequest(ruta, { signal: solicitud.signal }, token)
            .then(datos => setRespuesta({ ruta, token, intento, datos }))
            .catch(error => {
                if (!solicitud.signal.aborted) setRespuesta({ ruta, token, intento, error: error.message });
            });
        return () => solicitud.abort();
    }, [ruta, token, intento]);

    return {
        datos: vigente ? respuesta.datos : undefined,
        error: vigente ? respuesta.error : undefined,
        reintentar: () => setIntento(actual => actual + 1)
    };
}

function Estado({ valor }) {
    return <span className="estudiante-estado" data-estado={valor}>{estados[valor] || valor}</span>;
}

function Respuesta({ recurso, texto, children }) {
    if (recurso.error) {
        return <div className="estudiante-vacio">
            <p role="alert">{recurso.error}</p>
            <button className="estudiante-secundario" onClick={recurso.reintentar}>Reintentar</button>
        </div>;
    }
    if (recurso.datos === undefined) return <p className="estudiante-vacio" role="status">{texto}</p>;
    return children(recurso.datos);
}

function TarjetaReporte({ reporte, onAbrir }) {
    return (
        <article className="estudiante-tarjeta">
            <div className="estudiante-tarjeta-meta">
                <span className="estudiante-tipo" data-tipo={reporte.tipo}>{tipos[reporte.tipo]}</span>
                <Estado valor={reporte.estado} />
            </div>
            <h3>{reporte.nombre_objeto}</h3>
            <p>{reporte.descripcion}</p>
            <dl className="estudiante-datos">
                <div><dt>Ubicación</dt><dd>{reporte.ubicacion}</dd></div>
                <div><dt>Fecha</dt><dd>{fechaVisible(reporte.fecha_ocurrencia)}</dd></div>
                {reporte.evento && <div><dt>Evento</dt><dd>{reporte.evento}</dd></div>}
            </dl>
            <button className="estudiante-enlace" type="button" onClick={() => onAbrir(reporte.id_reporte)}
                aria-label={`Ver detalles de ${reporte.nombre_objeto}`}>
                Ver detalles <span aria-hidden="true">→</span>
            </button>
        </article>
    );
}

function ListadoReportes({ token, propios, onAbrir, onReportar }) {
    const recurso = useRecurso(propios ? '/reportes/mis-reportes' : '/reportes', token);
    const [busqueda, setBusqueda] = useState('');
    const [tipo, setTipo] = useState('');
    const [ubicacion, setUbicacion] = useState('');
    const [evento, setEvento] = useState('');
    const ubicaciones = opcionesCatalogo(recurso.datos ?? [], 'ubicacion');
    const eventos = opcionesCatalogo(recurso.datos ?? [], 'evento');

    return (
        <section aria-labelledby="estudiante-listado">
            <div className="estudiante-encabezado">
                <h1 id="estudiante-listado">{propios ? 'Mis reportes' : 'Buscar objetos'}</h1>
                {propios && <button className="estudiante-primario" onClick={onReportar}>Nuevo reporte</button>}
            </div>
            {!propios && <div className="estudiante-filtros">
                <label>Nombre del objeto<input type="search" value={busqueda}
                    onChange={evento => setBusqueda(evento.target.value)} placeholder="Ej. calculadora" /></label>
                <label>Tipo de reporte<select value={tipo} onChange={evento => setTipo(evento.target.value)}>
                    <option value="">Todos</option>
                    <option value="PERDIDO">Perdidos</option>
                    <option value="ENCONTRADO">Encontrados</option>
                </select></label>
                <label>Ubicación<select value={ubicacion} onChange={e => setUbicacion(e.target.value)}>
                    <option value="">Todas</option>
                    {ubicaciones.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
                </select></label>
                <label>Evento<select value={evento} onChange={e => setEvento(e.target.value)}>
                    <option value="">Todos</option>
                    <option value="sin-evento">Sin evento</option>
                    {eventos.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
                </select></label>
            </div>}
            <Respuesta recurso={recurso} texto="Cargando reportes…">{reportes => {
                const consulta = textoBusqueda(busqueda.trim());
                const resultados = reportes.filter(reporte => {
                    const mismoEvento = evento === 'sin-evento' ? !reporte.evento : claveCatalogo(reporte, 'evento') === evento;
                    return (!tipo || reporte.tipo === tipo)
                        && (!ubicacion || claveCatalogo(reporte, 'ubicacion') === ubicacion)
                        && (!evento || mismoEvento)
                        && textoBusqueda(reporte.nombre_objeto).includes(consulta);
                });
                if (!resultados.length) return <div className="estudiante-vacio">
                    <p>{propios ? 'Todavía no tienes reportes.' : 'No hay reportes que coincidan con la búsqueda.'}</p>
                    {propios && <button className="estudiante-secundario" onClick={onReportar}>Crear mi primer reporte</button>}
                </div>;
                return <div className="estudiante-grid">
                    {resultados.map(reporte => <TarjetaReporte key={reporte.id_reporte} reporte={reporte} onAbrir={onAbrir} />)}
                </div>;
            }}</Respuesta>
        </section>
    );
}

function Seguimiento({ id, token, onAbrir }) {
    const recurso = useRecurso(`/reportes/${id}/seguimiento`, token);
    return (
        <section className="estudiante-panel" aria-labelledby="estudiante-seguimiento">
            <h2 id="estudiante-seguimiento">Seguimiento</h2>
            <Respuesta recurso={recurso} texto="Consultando el seguimiento…">{seguimiento => (
                <div className="estudiante-seguimiento">
                    <div>
                        <h3>Historial</h3>
                        {seguimiento.historial.length ? <ul>{seguimiento.historial.map((cambio, indice) =>
                            <li key={indice}><Estado valor={cambio.estado_nuevo} /> {fechaVisible(cambio.fecha_cambio)}</li>
                        )}</ul> : <p>Aún no hay cambios de estado.</p>}
                    </div>
                    <div>
                        <h3>Posibles coincidencias</h3>
                        {seguimiento.coincidencias.length ? <ul>{seguimiento.coincidencias.map(coincidencia =>
                            <li key={coincidencia.id_coincidencia}>
                                <button className="estudiante-enlace" onClick={() => onAbrir(coincidencia.id_reporte)}>
                                    {coincidencia.nombre_objeto}
                                </button>
                                <span>{Number(coincidencia.puntaje)} de 100 · </span><Estado valor={coincidencia.estado} />
                                {coincidencia.puntajes && <details>
                                    <summary>Ver desglose</summary>
                                    <dl className="estudiante-datos">
                                        <div><dt>Características</dt><dd>{coincidencia.puntajes.caracteristicas} / 40</dd></div>
                                        <div><dt>Fecha</dt><dd>{coincidencia.puntajes.fecha} / 20</dd></div>
                                        <div><dt>Ubicación</dt><dd>{coincidencia.puntajes.ubicacion} / 20</dd></div>
                                        <div><dt>Evento</dt><dd>{coincidencia.puntajes.evento} / 20</dd></div>
                                    </dl>
                                </details>}
                                {coincidencia.fecha_entrega && <p>Entregado el {fechaVisible(coincidencia.fecha_entrega)}.</p>}
                            </li>
                        )}</ul> : <p>Aún no hay coincidencias registradas para este reporte.</p>}
                    </div>
                </div>
            )}</Respuesta>
        </section>
    );
}

function DetalleReporte({ id, usuario, token, onAbrir, onEditar }) {
    const recurso = useRecurso(`/reportes/${id}`, token);
    return <Respuesta recurso={recurso} texto="Cargando el reporte…">{reporte => {
        const propio = reporte.id_usuario === usuario.id_usuario;
        return <>
            <section className="estudiante-panel">
                <div className="estudiante-tarjeta-meta">
                    <span className="estudiante-tipo" data-tipo={reporte.tipo}>{tipos[reporte.tipo]}</span>
                    <Estado valor={reporte.estado} />
                </div>
                <div className="estudiante-encabezado">
                    <h1>{reporte.nombre_objeto}</h1>
                    {propio && !['RECUPERADO', 'CERRADO'].includes(reporte.estado)
                        && <button className="estudiante-secundario" onClick={() => onEditar(reporte)}>Editar reporte</button>}
                </div>
                <p>{reporte.descripcion}</p>
                <dl className="estudiante-datos">
                    <div><dt>Categoría</dt><dd>{reporte.categoria}</dd></div>
                    <div><dt>Ubicación</dt><dd>{reporte.ubicacion}</dd></div>
                    <div><dt>Fecha</dt><dd>{fechaVisible(reporte.fecha_ocurrencia)}</dd></div>
                    {reporte.color && <div><dt>Color</dt><dd>{reporte.color}</dd></div>}
                    {reporte.evento && <div><dt>Evento</dt><dd>{reporte.evento}</dd></div>}
                    {reporte.caracteristicas && <div><dt>Características privadas</dt><dd>{reporte.caracteristicas}</dd></div>}
                </dl>
            </section>
            {propio && <Seguimiento id={id} token={token} onAbrir={onAbrir} />}
        </>;
    }}</Respuesta>;
}

function PerfilEstudiante({ token, onActualizar }) {
    const recurso = useRecurso('/auth/perfil', token);
    const [guardando, setGuardando] = useState(false);
    const [aviso, setAviso] = useState(null);

    const guardar = async evento => {
        evento.preventDefault();
        setGuardando(true);
        setAviso(null);
        const { nombre, apellido } = Object.fromEntries(new FormData(evento.currentTarget));
        try {
            const perfil = await apiRequest('/auth/perfil', { method: 'PATCH', body: JSON.stringify({ nombre, apellido }) }, token);
            onActualizar(perfil);
            setAviso({ texto: 'Perfil actualizado.' });
        } catch (error) {
            setAviso({ error: true, texto: error.message });
        } finally {
            setGuardando(false);
        }
    };

    return <section className="estudiante-panel">
        <h1>Mi perfil</h1>
        <Respuesta recurso={recurso} texto="Cargando el perfil…">{perfil => (
            <form className="estudiante-formulario" onSubmit={guardar}>
                <label>Nombre<input name="nombre" autoComplete="given-name" defaultValue={perfil.nombre} maxLength={100} required /></label>
                <label>Apellido<input name="apellido" autoComplete="family-name" defaultValue={perfil.apellido} maxLength={100} required /></label>
                <label>Correo electrónico<input type="email" value={perfil.correo} readOnly /></label>
                <div className="estudiante-campo-ancho">
                    <button className="estudiante-primario" type="submit" disabled={guardando}>Guardar cambios</button>
                    {aviso && <p className={aviso.error ? 'estudiante-error' : ''} role={aviso.error ? 'alert' : 'status'}>{aviso.texto}</p>}
                </div>
            </form>
        )}</Respuesta>
    </section>;
}

export default function PortalEstudiante({ token, usuario, onCerrarSesion, onActualizarPerfil }) {
    const [vista, setVista] = useState({ seccion: 'Inicio' });
    const [aviso, setAviso] = useState('');
    const secciones = ['Inicio', 'Buscar objetos', 'Mis reportes', 'Mi perfil'];

    const navegar = (seccion, datos = {}) => {
        setAviso('');
        setVista({ seccion, ...datos });
        window.scrollTo(0, 0);
    };
    const abrir = (id, volver = vista.volver || vista.seccion) => navegar('Detalle', { id, volver });
    const reportar = tipo => navegar('Formulario', { tipo, volver: 'Mis reportes' });
    const guardado = (id, mensaje) => {
        navegar('Detalle', { id, volver: 'Mis reportes' });
        setAviso(mensaje);
    };

    return <div className="portal-estudiante">
        <header className="estudiante-cabecera">
            <div className="estudiante-cabecera-interior">
                <button className="estudiante-marca" onClick={() => navegar('Inicio')}>EncuentraU</button>
                <nav aria-label="Portal estudiantil">
                    {secciones.map(seccion => <button key={seccion} type="button"
                        aria-current={vista.seccion === seccion || vista.volver === seccion ? 'page' : undefined}
                        onClick={() => navegar(seccion)}>{seccion}</button>)}
                </nav>
                <button className="estudiante-salir" onClick={onCerrarSesion}>Cerrar sesión</button>
            </div>
        </header>
        <main className="estudiante-contenido">
            {vista.seccion === 'Inicio' && (
                <>
                    <section className="estudiante-portada">
                        <h1>Encuentra lo que perdiste.</h1>
                        <p>Hola, {usuario.nombre}. Busca un objeto en el campus o publica un reporte.</p>
                        <button className="estudiante-primario" onClick={() => navegar('Buscar objetos')}>Buscar objetos</button>
                    </section>
                    <div className="estudiante-acciones-inicio">
                        <article className="estudiante-tarjeta">
                            <span className="estudiante-tipo" data-tipo="PERDIDO">Perdido</span>
                            <h2>Perdí un objeto</h2>
                            <button className="estudiante-enlace" onClick={() => reportar('PERDIDO')}>Reportar pérdida →</button>
                        </article>
                        <article className="estudiante-tarjeta">
                            <span className="estudiante-tipo" data-tipo="ENCONTRADO">Encontrado</span>
                            <h2>Encontré un objeto</h2>
                            <button className="estudiante-enlace" onClick={() => reportar('ENCONTRADO')}>Reportar hallazgo →</button>
                        </article>
                    </div>
                </>
            )}
            {['Buscar objetos', 'Mis reportes'].includes(vista.seccion) && (
                <ListadoReportes key={vista.seccion} token={token} propios={vista.seccion === 'Mis reportes'}
                    onAbrir={abrir} onReportar={() => reportar('PERDIDO')} />
            )}
            {vista.seccion === 'Mi perfil' && <PerfilEstudiante token={token} onActualizar={onActualizarPerfil} />}
            {vista.seccion === 'Detalle' && <>
                <button className="estudiante-enlace estudiante-volver" onClick={() => navegar(vista.volver)}>← Volver a {vista.volver.toLowerCase()}</button>
                {aviso && <p className="estudiante-aviso" role="status">{aviso}</p>}
                <DetalleReporte key={vista.id} id={vista.id} token={token} usuario={usuario} onAbrir={abrir}
                    onEditar={reporte => navegar('Formulario', { reporte, volver: vista.volver })} />
            </>}
            {vista.seccion === 'Formulario' && <>
                <button className="estudiante-enlace estudiante-volver"
                    onClick={() => vista.reporte ? abrir(vista.reporte.id_reporte) : navegar(vista.volver)}>← Volver</button>
                <FormularioEstudiante token={token} tipoInicial={vista.tipo} reporte={vista.reporte} onGuardar={guardado} />
            </>}
        </main>
    </div>;
}
