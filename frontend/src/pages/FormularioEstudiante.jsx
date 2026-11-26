import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';

function SeleccionCatalogo({ nombre, etiqueta, opciones, valor, requerido = false }) {
    return (
        <label>{etiqueta}
            <select name={nombre} defaultValue={valor || ''} required={requerido}>
                <option value="">{requerido ? 'Selecciona una opción' : 'Sin evento'}</option>
                {opciones.filter(item => item.estado || item[nombre] === valor)
                    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
                    .map(item => (
                        <option key={item[nombre]} value={item[nombre]}>
                            {item.nombre}{item.fecha_evento ? ` (${item.fecha_evento.slice(0, 10).split('-').reverse().join('/')})` : ''}
                        </option>
                    ))}
            </select>
        </label>
    );
}

export default function FormularioEstudiante({ token, tipoInicial = 'PERDIDO', reporte, onGuardar }) {
    const [catalogos, setCatalogos] = useState(null);
    const [intento, setIntento] = useState(0);
    const [errorCatalogos, setErrorCatalogos] = useState('');
    const [errorGuardar, setErrorGuardar] = useState('');
    const [guardando, setGuardando] = useState(false);

    useEffect(() => {
        const solicitud = new AbortController();
        const opciones = { signal: solicitud.signal };
        Promise.all([
            apiRequest('/categorias', opciones),
            apiRequest('/ubicaciones', opciones),
            apiRequest('/eventos', opciones)
        ]).then(([categorias, ubicaciones, eventos]) => setCatalogos({ categorias, ubicaciones, eventos }))
            .catch(error => {
                if (!solicitud.signal.aborted) setErrorCatalogos(error.message);
            });
        return () => solicitud.abort();
    }, [intento]);

    const guardar = async evento => {
        evento.preventDefault();
        const datos = Object.fromEntries(new FormData(evento.currentTarget));
        setErrorGuardar('');
        setGuardando(true);
        try {
            const resultado = await apiRequest(reporte ? `/reportes/${reporte.id_reporte}` : '/reportes', {
                method: reporte ? 'PUT' : 'POST', body: JSON.stringify(datos)
            }, token);
            onGuardar(resultado.reporte.id_reporte, resultado.mensaje);
        } catch (error) {
            setErrorGuardar(error.message);
        } finally {
            setGuardando(false);
        }
    };

    const sinCatalogos = catalogos && (
        !catalogos.categorias.some(item => item.estado || item.id_categoria === reporte?.id_categoria)
        || !catalogos.ubicaciones.some(item => item.estado || item.id_ubicacion === reporte?.id_ubicacion)
    );

    return (
        <section className="estudiante-panel">
            <h1>{reporte ? 'Editar reporte' : 'Reportar un objeto'}</h1>
            {errorCatalogos && <div className="estudiante-vacio">
                <p role="alert">{errorCatalogos}</p>
                <button className="estudiante-secundario" onClick={() => {
                    setErrorCatalogos('');
                    setIntento(actual => actual + 1);
                }}>Reintentar</button>
            </div>}
            {!catalogos && !errorCatalogos && <p role="status">Cargando categorías y ubicaciones…</p>}
            {sinCatalogos && <p role="alert">Contacta con administración para habilitar una categoría y una ubicación.</p>}
            {catalogos && !sinCatalogos && (
                <form className="estudiante-formulario" onSubmit={guardar}>
                    <label>Tipo de reporte
                        <select name="tipo" defaultValue={reporte?.tipo || tipoInicial}>
                            <option value="PERDIDO">Perdido</option>
                            <option value="ENCONTRADO">Encontrado</option>
                        </select>
                    </label>
                    <label>Nombre del objeto<input name="nombre_objeto" required maxLength={150} defaultValue={reporte?.nombre_objeto} /></label>
                    <SeleccionCatalogo nombre="id_categoria" etiqueta="Categoría" opciones={catalogos.categorias}
                        valor={reporte?.id_categoria} requerido />
                    <SeleccionCatalogo nombre="id_ubicacion" etiqueta="Ubicación" opciones={catalogos.ubicaciones}
                        valor={reporte?.id_ubicacion} requerido />
                    <label>Fecha del incidente<input name="fecha_ocurrencia" type="date" required
                        defaultValue={reporte?.fecha_ocurrencia?.slice(0, 10)} /></label>
                    <div className="estudiante-con-ayuda">
                        <SeleccionCatalogo nombre="id_evento" etiqueta="Evento (opcional)" opciones={catalogos.eventos}
                            valor={reporte?.id_evento} />
                        <small>Elige el evento solo si está relacionado con la pérdida o el hallazgo.</small>
                    </div>
                    <label>Color (opcional)<input name="color" maxLength={50} defaultValue={reporte?.color ?? ''} /></label>
                    <div className="estudiante-campo-ancho estudiante-con-ayuda">
                        <label htmlFor="estudiante-descripcion">Descripción pública</label>
                        <textarea id="estudiante-descripcion" name="descripcion" required maxLength={2000} rows={3}
                            defaultValue={reporte?.descripcion}
                            placeholder="Ej. Lo vi por última vez en la biblioteca, junto a las mesas de la entrada, cerca de las 10:30."
                            aria-describedby="estudiante-ayuda-descripcion" />
                        <small id="estudiante-ayuda-descripcion">
                            Indica el lugar exacto, una referencia cercana y la hora aproximada, si la recuerdas. Evita incluir datos personales.
                        </small>
                    </div>
                    <div className="estudiante-campo-ancho estudiante-con-ayuda">
                        <label htmlFor="estudiante-caracteristicas">Características privadas (opcional)</label>
                        <textarea id="estudiante-caracteristicas" name="caracteristicas" maxLength={2000} rows={3}
                            defaultValue={reporte?.caracteristicas ?? ''}
                            aria-describedby="estudiante-ayuda-caracteristicas" />
                        <small id="estudiante-ayuda-caracteristicas">Describe marcas, detalles únicos o números de serie que solo deben ver tú y administración.</small>
                    </div>
                    <div className="estudiante-campo-ancho">
                        {errorGuardar && <p className="estudiante-error" role="alert">{errorGuardar}</p>}
                        <button className="estudiante-primario" type="submit" disabled={guardando}>
                            {guardando ? 'Guardando…' : reporte ? 'Guardar cambios' : 'Publicar reporte'}
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
}
