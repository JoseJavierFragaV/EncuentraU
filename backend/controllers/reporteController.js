const reporteModel = require('../models/reporteModel');

const estadosPermitidos = ['PUBLICADO', 'EN_REVISION', 'CERRADO'];
const tiposPermitidos = ['PERDIDO', 'ENCONTRADO'];

const enteroPositivo = valor =>
    (typeof valor === 'number' || (typeof valor === 'string' && /^\d+$/.test(valor)))
    && Number.isInteger(Number(valor)) && Number(valor) > 0 && Number(valor) <= 2_147_483_647;

const texto = valor => typeof valor === 'string' ? valor.trim() : '';
const estadosBusqueda = [...estadosPermitidos, 'RECUPERADO'];
const fechaValida = fecha => typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    && !fecha.startsWith('0000') && !Number.isNaN(Date.parse(fecha))
    && new Date(fecha).toISOString().slice(0, 10) === fecha;

const validarReporte = (datos = {}) => {
    const { id_categoria, id_ubicacion, id_evento, tipo, fecha_ocurrencia } = datos ?? {};
    const nombre_objeto = texto(datos?.nombre_objeto);
    const descripcion = texto(datos?.descripcion);
    const caracteristicas = texto(datos?.caracteristicas);
    const color = texto(datos?.color);
    const tieneEvento = id_evento !== '' && id_evento != null;

    if (!enteroPositivo(id_categoria) || !enteroPositivo(id_ubicacion)
        || (tieneEvento && !enteroPositivo(id_evento))) {
        return { error: 'Selecciona una categoría, una ubicación y, si corresponde, un evento válidos.' };
    }
    if (!tiposPermitidos.includes(tipo)) {
        return { error: 'El tipo debe ser PERDIDO o ENCONTRADO.' };
    }
    if (!nombre_objeto || nombre_objeto.length > 150 || !descripcion || descripcion.length > 2000) {
        return { error: 'Ingresa un nombre de hasta 150 caracteres y una descripción de hasta 2000.' };
    }
    if (color.length > 50 || caracteristicas.length > 2000) {
        return { error: 'El color admite hasta 50 caracteres y las características hasta 2000.' };
    }
    if (!fechaValida(fecha_ocurrencia)) {
        return { error: 'Ingresa una fecha válida en formato YYYY-MM-DD.' };
    }
    return {
        datos: {
            id_categoria: Number(id_categoria), id_ubicacion: Number(id_ubicacion),
            id_evento: tieneEvento ? Number(id_evento) : null, tipo, fecha_ocurrencia,
            nombre_objeto, descripcion, caracteristicas, color
        }
    };
};

const reporteVisible = (reporte, usuario) => {
    if (usuario.rol === 'ADMIN' || reporte.id_usuario === usuario.id_usuario) return reporte;
    const {
        id_reporte, tipo, nombre_objeto, descripcion, color, id_categoria, categoria, id_ubicacion, ubicacion, id_evento, evento,
        fecha_ocurrencia, estado, es_temporal
    } = reporte;
    return {
        id_reporte, tipo, nombre_objeto, descripcion, color, id_categoria, categoria, id_ubicacion, ubicacion, id_evento, evento,
        fecha_ocurrencia, estado, es_temporal
    };
};

const errorReporte = (res, error, mensaje) => {
    if (error.code === '23503') {
        return res.status(400).json({ mensaje: 'La categoría, ubicación o evento seleccionado no existe.' });
    }
    console.error(mensaje, error.code || error.name);
    return res.status(500).json({ mensaje });
};

const reporteNoEncontrado = res => res.status(404).json({ mensaje: 'Reporte no encontrado' });

const obtenerTodos = async (req, res) => {
    try {
        const { pagina, q, tipo, estado, categoria, ubicacion, evento, desde, hasta } = req.query;
        const usarFiltros = Object.keys(req.query).length > 0;
        if (usarFiltros && (
            !enteroPositivo(pagina ?? '1') || Number(pagina ?? '1') > 10000
            || (q && (typeof q !== 'string' || q.length > 150))
            || (tipo && !tiposPermitidos.includes(tipo)) || (estado && !estadosBusqueda.includes(estado))
            || (categoria && !enteroPositivo(categoria)) || (ubicacion && !enteroPositivo(ubicacion))
            || (evento && evento !== 'sin-evento' && !enteroPositivo(evento))
            || (desde && !fechaValida(desde)) || (hasta && !fechaValida(hasta)) || (desde && hasta && desde > hasta)
        )) return res.status(400).json({ mensaje: 'Los filtros de búsqueda no son válidos.' });
        const filtros = usarFiltros ? {
            pagina: Number(pagina ?? 1), texto: texto(q).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase(),
            tipo, estado, categoria, ubicacion, evento, desde, hasta
        } : null;
        const reportes = await reporteModel.obtenerTodos(req.usuario.rol === 'ADMIN', filtros);
        const visibles = reportes.map(reporte => reporteVisible(reporte, req.usuario));
        return res.json(filtros ? { reportes: visibles.slice(0, 12), hayMas: visibles.length > 12 } : visibles);
    } catch (error) {
        return errorReporte(res, error, 'Error al consultar los reportes');
    }
};

const obtenerPorId = async (req, res) => {
    if (!enteroPositivo(req.params.id)) return reporteNoEncontrado(res);
    try {
        const reporte = await reporteModel.obtenerPorId(req.params.id, req.usuario.rol === 'ADMIN');
        if (!reporte) return reporteNoEncontrado(res);
        return res.json(reporteVisible(reporte, req.usuario));
    } catch (error) {
        return errorReporte(res, error, 'Error al consultar el reporte');
    }
};

const obtenerMisReportes = async (req, res) => {
    try {
        return res.json(await reporteModel.obtenerPorUsuario(req.usuario.id_usuario));
    } catch (error) {
        return errorReporte(res, error, 'Error al consultar sus reportes');
    }
};

const obtenerSeguimiento = async (req, res) => {
    if (!enteroPositivo(req.params.id)) return reporteNoEncontrado(res);
    try {
        const seguimiento = await reporteModel.obtenerSeguimiento(req.params.id, req.usuario.id_usuario);
        if (!seguimiento) return reporteNoEncontrado(res);
        return res.json(seguimiento);
    } catch (error) {
        return errorReporte(res, error, 'Error al consultar el seguimiento');
    }
};

const crear = async (req, res) => {
    const { datos, error } = validarReporte(req.body);
    if (error) return res.status(400).json({ mensaje: error });
    try {
        const reporte = await reporteModel.crear({ ...datos, id_usuario: req.usuario.id_usuario });
        return res.status(201).json({ mensaje: 'Reporte creado correctamente', reporte });
    } catch (error) {
        return errorReporte(res, error, 'Error al crear el reporte');
    }
};

const actualizar = async (req, res) => {
    const { id } = req.params;
    if (!enteroPositivo(id)) return reporteNoEncontrado(res);
    try {
        const esAdmin = req.usuario.rol === 'ADMIN';
        const reporte = await reporteModel.obtenerPorId(id, esAdmin);
        if (!reporte) return reporteNoEncontrado(res);
        if (reporte.id_usuario !== req.usuario.id_usuario && !esAdmin) {
            return res.status(403).json({ mensaje: 'No tiene permisos para modificar este reporte' });
        }
        if (['RECUPERADO', 'CERRADO'].includes(reporte.estado)) {
            return res.status(400).json({ mensaje: 'No se puede modificar un reporte recuperado o cerrado' });
        }
        const { datos, error } = validarReporte(req.body);
        if (error) return res.status(400).json({ mensaje: error });

        const reporteActualizado = await reporteModel.actualizar(id, datos);
        if (!reporteActualizado) {
            return res.status(409).json({ mensaje: 'El reporte ya no se puede editar. Actualiza el listado.' });
        }
        return res.json({ mensaje: 'Reporte actualizado correctamente', reporte: reporteActualizado });
    } catch (error) {
        return errorReporte(res, error, 'Error al actualizar el reporte');
    }
};

const cambiarEstado = async (req, res) => {
    const { estado } = req.body ?? {};
    if (!enteroPositivo(req.params.id)) return reporteNoEncontrado(res);
    if (!estadosPermitidos.includes(estado)) return res.status(400).json({ mensaje: 'Estado no válido' });
    try {
        const reporte = await reporteModel.cambiarEstado(req.params.id, estado, req.usuario.id_usuario);
        if (!reporte) {
            if (await reporteModel.obtenerPorId(req.params.id, true)) {
                return res.status(409).json({ mensaje: 'El estado está bloqueado por la recuperación o el cierre del reporte.' });
            }
            return reporteNoEncontrado(res);
        }
        return res.json({ mensaje: 'Estado actualizado correctamente', reporte });
    } catch (error) {
        return errorReporte(res, error, 'Error al cambiar el estado');
    }
};

module.exports = { obtenerTodos, obtenerPorId, obtenerMisReportes, obtenerSeguimiento, crear, actualizar, cambiarEstado };
