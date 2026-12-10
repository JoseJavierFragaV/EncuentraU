
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import './Reportes.css';
import './Gestion.css';

const busquedaNormalizada = texto => (texto || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const porPagina = 15;

function Reportes({ token, onVerCoincidencias }) {
    const [reportes, setReportes] = useState([]);
    const [categorias, setCategorias] = useState([]);
    const [ubicaciones, setUbicaciones] = useState([]);
    const [eventos, setEventos] = useState([]);

    const [idEditar, setIdEditar] = useState(null);
    const [idCategoria, setIdCategoria] = useState('');
    const [idUbicacion, setIdUbicacion] = useState('');
    const [idEvento, setIdEvento] = useState('');
    const [tipo, setTipo] = useState('PERDIDO');
    const [nombreObjeto, setNombreObjeto] = useState('');
    const [descripcion, setDescripcion] = useState('');
    const [caracteristicas, setCaracteristicas] = useState('');
    const [color, setColor] = useState('');
    const [fechaOcurrencia, setFechaOcurrencia] = useState('');

    const [mensaje, setMensaje] = useState('');
    const [error, setError] = useState('');
    const [cargando, setCargando] = useState(false);
    const [procesandoDatos, setProcesandoDatos] = useState(false);
    const [filtros, setFiltros] = useState({});
    const [pagina, setPagina] = useState(1);
    const vencimiento = reportes.find(reporte => reporte.es_temporal)?.fecha_expiracion;
    const termino = busquedaNormalizada(filtros.q?.trim());
    const resultados = reportes.filter(reporte =>
        (!termino || busquedaNormalizada(reporte.nombre_objeto).includes(termino))
        && (!filtros.tipo || reporte.tipo === filtros.tipo)
        && (!filtros.estado || reporte.estado === filtros.estado)
        && (!filtros.categoria || String(reporte.id_categoria) === filtros.categoria)
        && (!filtros.ubicacion || String(reporte.id_ubicacion) === filtros.ubicacion)
        && (!filtros.evento || (filtros.evento === 'sin-evento' ? !reporte.id_evento : String(reporte.id_evento) === filtros.evento))
        && (!filtros.desde || reporte.fecha_ocurrencia >= filtros.desde)
        && (!filtros.hasta || reporte.fecha_ocurrencia <= filtros.hasta));
    const paginas = Math.max(1, Math.ceil(resultados.length / porPagina));
    const paginaActual = Math.min(pagina, paginas);

    const cargarDatos = useCallback(async () => {
        try {
            const [datosReportes, datosCategorias, datosUbicaciones, datosEventos] =
                await Promise.all([
                    apiRequest('/reportes', {}, token),
                    apiRequest('/categorias'),
                    apiRequest('/ubicaciones'),
                    apiRequest('/eventos')
                ]);

            setReportes(datosReportes);
            setCategorias(datosCategorias.filter(item => item.estado));
            setUbicaciones(datosUbicaciones.filter(item => item.estado));
            setEventos(datosEventos.filter(item => item.estado));
        } catch (error) {
            setError(error.message);
        }
    }, [token]);

    useEffect(() => {
        cargarDatos();
    }, [cargarDatos]);

    useEffect(() => {
        if (!vencimiento) return;
        const espera = Math.max(0, Date.parse(vencimiento) - Date.now()) + 1000;
        const recarga = window.setTimeout(cargarDatos, espera);
        return () => window.clearTimeout(recarga);
    }, [cargarDatos, vencimiento]);

    const limpiarFormulario = () => {
        setIdEditar(null);
        setIdCategoria('');
        setIdUbicacion('');
        setIdEvento('');
        setTipo('PERDIDO');
        setNombreObjeto('');
        setDescripcion('');
        setCaracteristicas('');
        setColor('');
        setFechaOcurrencia('');
    };

    const guardarReporte = async (e) => {
        e.preventDefault();
        setMensaje('');
        setError('');
        setCargando(true);

        try {
            const datos = {
                id_categoria: Number(idCategoria),
                id_ubicacion: Number(idUbicacion),
                id_evento: idEvento ? Number(idEvento) : null,
                tipo,
                nombre_objeto: nombreObjeto,
                descripcion,
                caracteristicas,
                color,
                fecha_ocurrencia: fechaOcurrencia
            };

            if (idEditar) {
                await apiRequest(
                    `/reportes/${idEditar}`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(datos)
                    },
                    token
                );
                setMensaje('Reporte actualizado correctamente.');
            } else {
                await apiRequest(
                    '/reportes',
                    {
                        method: 'POST',
                        body: JSON.stringify(datos)
                    },
                    token
                );
                setMensaje('Reporte creado correctamente.');
            }

            limpiarFormulario();
            await cargarDatos();
        } catch (error) {
            setError(error.message);
        } finally {
            setCargando(false);
        }
    };

    const prepararEdicion = async (reporte) => {
        try {
            const datos = await apiRequest(
                `/reportes/${reporte.id_reporte}`, {}, token
            );

            if (
                datos.estado === 'RECUPERADO' ||
                datos.estado === 'CERRADO'
            ) {
                setError('No se puede editar un reporte recuperado o cerrado.');
                return;
            }

            setIdEditar(datos.id_reporte);
            setIdCategoria(String(datos.id_categoria));
            setIdUbicacion(String(datos.id_ubicacion));
            setIdEvento(datos.id_evento ? String(datos.id_evento) : '');
            setTipo(datos.tipo);
            setNombreObjeto(datos.nombre_objeto);
            setDescripcion(datos.descripcion);
            setCaracteristicas(datos.caracteristicas || '');
            setColor(datos.color || '');
            setFechaOcurrencia(
                datos.fecha_ocurrencia?.substring(0, 10) || ''
            );

            setMensaje('');
            setError('');
        } catch (error) {
            setError(error.message);
        }
    };

    const gestionarDatosTemporales = async (metodo) => {
        if (procesandoDatos || cargando) return;

        const confirmacion = metodo === 'POST'
            ? '¿Deseas cargar los datos temporales?'
            : '¿Deseas eliminar los datos temporales? Los registros originales se conservarán.';

        if (!window.confirm(confirmacion)) return;

        setMensaje('');
        setError('');
        setProcesandoDatos(true);

        try {
            const resultado = await apiRequest(
                '/carga-inicial',
                { method: metodo },
                token
            );

            if (metodo === 'DELETE') {
                limpiarFormulario();
            }

            setMensaje(resultado.coincidencias
                ? `${resultado.reportes} reportes y ${resultado.coincidencias} coincidencias cargados.`
                : resultado.mensaje);
            await cargarDatos();

        } catch (error) {
            setError(error.message);
        } finally {
            setProcesandoDatos(false);
        }
    };

    const cambiarEstado = async (id, estado) => {
        if (!window.confirm(`¿Deseas cambiar el estado a ${estado.replace('_', ' ')}?`)) {
            return;
        }

        setMensaje('');
        setError('');

        try {
            await apiRequest(
                `/reportes/${id}/estado`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ estado })
                },
                token
            );

            setMensaje('Estado del reporte actualizado correctamente.');
            await cargarDatos();
        } catch (error) {
            setError(error.message);
        }
    };

    return (
        <div className="reportes-container">
            <div className="reportes-titulo">
                <div>
                    <h2>Gestión de reportes</h2>
                    <p>Administra los objetos perdidos y encontrados.</p>
                </div>
                <span>{reportes.length} {reportes.length === 1 ? 'registro' : 'registros'}</span>
            </div>

            <div className="datos-temporales-botones">
                <button
                    type="button"
                    className="btn-cargar-datos"
                    disabled={procesandoDatos || cargando}
                    onClick={() => gestionarDatosTemporales('POST')}
                >
                    Cargar datos
                </button>

                <button
                    type="button"
                    className="btn-limpiar-datos"
                    disabled={procesandoDatos || cargando}
                    onClick={() => gestionarDatosTemporales('DELETE')}
                >
                    Limpiar datos
                </button>
                {vencimiento && <button type="button" className="btn-cargar-datos" onClick={onVerCoincidencias}>
                    Ver coincidencias
                </button>}
            </div>
            <p>Los reportes de esta carga solo se muestran al personal administrador.</p>
            {(procesandoDatos || vencimiento) && (
                <p aria-live="polite">
                    {procesandoDatos ? 'Procesando datos temporales…' : (
                        <>Los datos ficticios vencen el{' '}
                            <time dateTime={vencimiento}>
                                {new Date(vencimiento).toLocaleString('es-EC', { hour12: false })}
                            </time>.
                        </>
                    )}
                </p>
            )}

            <div className="reporte-formulario">
                <h3>{idEditar ? 'Editar reporte' : 'Registrar reporte'}</h3>

                <form onSubmit={guardarReporte}>
                    <div className="reporte-campos">
                        <div>
                            <label>Tipo de reporte</label>
                            <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                                <option value="PERDIDO">Objeto perdido</option>
                                <option value="ENCONTRADO">Objeto encontrado</option>
                            </select>
                        </div>

                        <div>
                            <label>Nombre del objeto</label>
                            <input
                                value={nombreObjeto}
                                onChange={(e) => setNombreObjeto(e.target.value)}
                                maxLength="150"
                                required
                                placeholder="Ej. Mochila negra"
                            />
                        </div>

                        <div>
                            <label>Categoría</label>
                            <select
                                value={idCategoria}
                                onChange={(e) => setIdCategoria(e.target.value)}
                                required
                            >
                                <option value="">Seleccionar categoría</option>
                                {categorias.map(item => (
                                    <option key={item.id_categoria} value={item.id_categoria}>
                                        {corregirTexto(item.nombre)}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label>Ubicación</label>
                            <select
                                value={idUbicacion}
                                onChange={(e) => setIdUbicacion(e.target.value)}
                                required
                            >
                                <option value="">Seleccionar ubicación</option>
                                {ubicaciones.map(item => (
                                    <option key={item.id_ubicacion} value={item.id_ubicacion}>
                                        {corregirTexto(item.nombre)}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label>Evento (opcional)</label>
                            <select value={idEvento} onChange={(e) => setIdEvento(e.target.value)}>
                                <option value="">Sin evento</option>
                                {eventos.map(item => (
                                    <option key={item.id_evento} value={item.id_evento}>
                                        {item.nombre}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label>Fecha de ocurrencia</label>
                            <input
                                type="date"
                                value={fechaOcurrencia}
                                onChange={(e) => setFechaOcurrencia(e.target.value)}
                                required
                            />
                        </div>

                        <div>
                            <label>Color</label>
                            <input
                                value={color}
                                onChange={(e) => setColor(e.target.value)}
                                placeholder="Ej. Negro"
                            />
                        </div>

                        <div>
                            <label>Características</label>
                            <input
                                value={caracteristicas}
                                onChange={(e) => setCaracteristicas(e.target.value)}
                                placeholder="Características adicionales"
                            />
                        </div>

                        <div className="reporte-descripcion">
                            <label>Descripción</label>
                            <textarea
                                value={descripcion}
                                onChange={(e) => setDescripcion(e.target.value)}
                                placeholder="Ej. Junto a las mesas de la entrada de la biblioteca, cerca de las 10:30."
                                required
                            />
                        </div>
                    </div>

                    <div className="reporte-botones">
                        <button type="submit" disabled={cargando}>
                            {cargando ? 'Guardando...' : idEditar ? 'Actualizar reporte' : 'Guardar reporte'}
                        </button>

                        {idEditar && (
                            <button
                                type="button"
                                className="btn-cancelar-reporte"
                                onClick={limpiarFormulario}
                            >
                                Cancelar
                            </button>
                        )}
                    </div>
                </form>
            </div>

            {mensaje && <div className="reporte-mensaje">{mensaje}</div>}
            {error && <div className="reporte-error">{error}</div>}

            <div className="reporte-tabla">
                <h3>Listado de reportes</h3>
                <div className="gestion">
                    <form className="gestion-filtros" onSubmit={e => {
                        e.preventDefault();
                        setFiltros(Object.fromEntries(new FormData(e.currentTarget)));
                        setPagina(1);
                    }} onReset={() => { setFiltros({}); setPagina(1); }}>
                        <label>Objeto<input name="q" type="search" maxLength={150} /></label>
                        <label>Tipo<select name="tipo"><option value="">Todos</option><option value="PERDIDO">Perdido</option><option value="ENCONTRADO">Encontrado</option></select></label>
                        <label>Estado<select name="estado"><option value="">Todos</option>
                            {['PUBLICADO', 'EN_REVISION', 'RECUPERADO', 'CERRADO'].map(valor =>
                                <option key={valor} value={valor}>{valor.replace('_', ' ')}</option>)}
                        </select></label>
                        <label>Categoría<select name="categoria"><option value="">Todas</option>
                            {categorias.map(c => <option key={c.id_categoria} value={c.id_categoria}>{c.nombre}</option>)}
                        </select></label>
                        <label>Ubicación<select name="ubicacion"><option value="">Todas</option>
                            {ubicaciones.map(u => <option key={u.id_ubicacion} value={u.id_ubicacion}>{u.nombre}</option>)}
                        </select></label>
                        <label>Evento<select name="evento"><option value="">Todos</option><option value="sin-evento">Sin evento</option>
                            {eventos.map(e => <option key={e.id_evento} value={e.id_evento}>{e.nombre}</option>)}
                        </select></label>
                        <label>Desde<input type="date" name="desde" /></label>
                        <label>Hasta<input type="date" name="hasta" /></label>
                        <button className="gestion-primario">Aplicar filtros</button>
                        <button type="reset">Restablecer</button>
                    </form>
                </div>

                <div className="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Objeto</th>
                                <th>Tipo</th>
                                <th>Usuario</th>
                                <th>Categoría</th>
                                <th>Ubicación</th>
                                <th>Evento</th>
                                <th>Fecha</th>
                                <th>Estado</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>

                        <tbody>
                            {resultados.slice((paginaActual - 1) * porPagina, paginaActual * porPagina).map(reporte => (
                                <tr key={reporte.id_reporte}>
                                    <td>{reporte.id_reporte}</td>
                                    <td>
                                        {reporte.nombre_objeto}
                                        {reporte.es_temporal && <><br /><small>Dato temporal</small></>}
                                    </td>
                                    <td>{reporte.tipo}</td>
                                    <td>{reporte.usuario}</td>
                                    <td>{reporte.categoria}</td>
                                    <td>{corregirTexto(reporte.ubicacion)}</td>
                                    <td>{reporte.evento || 'Sin evento'}</td>
                                    <td>{reporte.fecha_ocurrencia?.substring(0, 10)}</td>
                                    <td>
                                        <span className={`reporte-estado estado-${reporte.estado?.toLowerCase()}`}>
                                            {reporte.estado?.replace('_', ' ')}
                                        </span>
                                    </td>
                                    <td>
                                        <div className="acciones-reporte">
                                            <button
                                                className="btn-editar-reporte"
                                                onClick={() => prepararEdicion(reporte)}
                                                disabled={['RECUPERADO', 'CERRADO'].includes(reporte.estado)}
                                            >
                                                Editar
                                            </button>

                                            <select
                                                className="select-estado-reporte"
                                                value={reporte.estado}
                                                onChange={(e) => cambiarEstado(reporte.id_reporte, e.target.value)}
                                            >
                                                <option value="PUBLICADO">Publicado</option>
                                                <option value="EN_REVISION">En revisión</option>
                                                {reporte.estado === 'RECUPERADO' && <option value="RECUPERADO" disabled>Recuperado</option>}
                                                <option value="CERRADO">Cerrado</option>
                                            </select>
                                        </div>
                                    </td>
                                </tr>
                            ))}

                            {resultados.length === 0 && (
                                <tr>
                                    <td colSpan="10">No hay reportes para los filtros seleccionados.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {paginas > 1 && <nav className="gestion gestion-acciones" aria-label="Páginas de reportes">
                    <button onClick={() => setPagina(paginaActual - 1)} disabled={paginaActual === 1}>Anterior</button>
                    <span>Página {paginaActual} de {paginas}</span>
                    <button onClick={() => setPagina(paginaActual + 1)} disabled={paginaActual >= paginas}>Siguiente</button>
                </nav>}
            </div>
        </div>
    );
}

export default Reportes;

const corregirTexto = (texto) => {
    if (!texto) return '';

    return texto
        .replaceAll('µ', 'Á')
        .replaceAll('¢', 'ó')
        .replaceAll('¡', 'í')
        .replaceAll('¤', 'ñ')
        .replaceAll('±', 'Ñ');
};
