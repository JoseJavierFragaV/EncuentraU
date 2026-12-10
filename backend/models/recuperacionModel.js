const pool = require('../config/database');
const transaccionReportes = require('./transaccionReportes');
const { presentarCoincidencia } = require('./nivelCoincidencia');

const activos = new Set(['PUBLICADO', 'EN_REVISION']);
const detalle = `
    SELECT c.*, p.nombre_objeto AS perdido, e.nombre_objeto AS encontrado,
           p.id_usuario AS propietario, p.estado AS estado_perdido, e.estado AS estado_encontrado,
           p.es_temporal,
           u.nombre || ' ' || u.apellido AS nombre_propietario, u.correo AS correo_propietario,
           p.caracteristicas AS caracteristicas_perdido, e.caracteristicas AS caracteristicas_encontrado,
           p.descripcion AS descripcion_perdido, e.descripcion AS descripcion_encontrado,
           r.evidencia, r.fecha_envio, d.fecha_entrega,
           p.id_evento IS NOT NULL AND e.id_evento IS NOT NULL AS ambos_con_evento
    FROM coincidencia c
    JOIN reporte p ON p.id_reporte = c.id_reporte_perdido
    JOIN reporte e ON e.id_reporte = c.id_reporte_encontrado
    JOIN usuario u ON u.id_usuario = p.id_usuario
    LEFT JOIN reclamo r USING (id_coincidencia)
    LEFT JOIN entrega d USING (id_coincidencia)
`;

function exigir(condicion, status, mensaje) {
    if (!condicion) throw Object.assign(new Error(mensaje), { status });
}

async function listar(estado, pagina, alcance = 'todos') {
    const { rows } = await pool.query(
        `${detalle}
         LEFT JOIN carga_inicial cp ON cp.entidad = 'reporte' AND cp.id_registro = p.id_reporte
         LEFT JOIN carga_inicial ce ON ce.entidad = 'reporte' AND ce.id_registro = e.id_reporte
         WHERE ($1::text IS NULL OR c.estado = $1) AND (
             ($3 <> 'temporales' AND NOT p.es_temporal AND NOT e.es_temporal)
             OR ($3 <> 'originales' AND p.es_temporal AND e.es_temporal
                 AND cp.fecha_expiracion > statement_timestamp() AND ce.fecha_expiracion > statement_timestamp())
         )
         ORDER BY (r.evidencia IS NOT NULL AND c.estado = 'PENDIENTE') DESC,
                  c.puntaje_total DESC, c.id_coincidencia DESC LIMIT 21 OFFSET $2`,
        [estado, (pagina - 1) * 20, alcance]
    );
    return { casos: rows.slice(0, 20).map(presentarCoincidencia), hayMas: rows.length > 20 };
}

async function obtenerCaso(cliente, id) {
    const { rows: [caso] } = await cliente.query(
        `${detalle} WHERE NOT p.es_temporal AND NOT e.es_temporal AND c.id_coincidencia = $1`, [id]
    );
    exigir(caso, 404, 'Coincidencia no encontrada.');
    return caso;
}

function exigirActivos(caso) {
    exigir(activos.has(caso.estado_perdido) && activos.has(caso.estado_encontrado),
        409, 'Los dos reportes deben seguir activos.');
}

async function cambiarReportes(cliente, ids, estado, administrador, nota) {
    await cliente.query(`
        WITH anteriores AS (
            SELECT id_reporte, estado FROM reporte
            WHERE id_reporte = ANY($1::integer[]) AND estado <> $2 FOR UPDATE
        ), cambios AS (
            UPDATE reporte r SET estado = $2
            FROM anteriores a WHERE r.id_reporte = a.id_reporte
            RETURNING r.id_reporte, a.estado
        )
        INSERT INTO historial_estado (id_reporte, id_usuario, estado_anterior, estado_nuevo, observacion)
        SELECT id_reporte, $3, estado, $2, $4 FROM cambios
    `, [ids, estado, administrador, nota]);
}

function presentarReclamo(id, usuario, evidencia) {
    return transaccionReportes(async cliente => {
        const caso = await obtenerCaso(cliente, id);
        exigir(caso.propietario === usuario, 404, 'Coincidencia no encontrada.');
        exigir(caso.estado === 'PENDIENTE', 409, 'La solicitud ya fue revisada.');
        exigirActivos(caso);
        await cliente.query(`
            INSERT INTO reclamo (id_coincidencia, id_usuario, evidencia) VALUES ($1, $2, $3)
            ON CONFLICT (id_coincidencia) DO UPDATE SET evidencia = EXCLUDED.evidencia, fecha_envio = now()
        `, [id, usuario, evidencia]);
    });
}

function revisar(id, administrador, decision, nota) {
    return transaccionReportes(async cliente => {
        const caso = await obtenerCaso(cliente, id);
        exigir(caso.estado === 'PENDIENTE' && !caso.fecha_entrega, 409, 'La coincidencia ya fue revisada.');
        const ids = [caso.id_reporte_perdido, caso.id_reporte_encontrado];
        if (decision === 'CONFIRMADA') {
            exigir(caso.evidencia, 409, 'El propietario debe enviar una descripción privada antes de confirmar.');
            exigirActivos(caso);
            const { rowCount } = await cliente.query(`
                SELECT 1 FROM coincidencia
                WHERE estado = 'CONFIRMADA'
                  AND (id_reporte_perdido = ANY($1::integer[]) OR id_reporte_encontrado = ANY($1::integer[]))
                LIMIT 1
            `, [ids]);
            exigir(!rowCount, 409, 'Uno de los reportes ya pertenece a otra coincidencia confirmada.');
            await cambiarReportes(cliente, ids, 'EN_REVISION', administrador, 'Propiedad validada en la coincidencia.');
        }
        await cliente.query(`
            UPDATE coincidencia SET estado = $2, revisado_por = $3, fecha_revision = now(), nota_revision = $4
            WHERE id_coincidencia = $1
        `, [id, decision, administrador, nota]);
    });
}

function entregar(id, administrador, nota) {
    return transaccionReportes(async cliente => {
        const caso = await obtenerCaso(cliente, id);
        exigir(!caso.fecha_entrega, 409, 'La entrega ya quedó registrada.');
        exigir(caso.estado === 'CONFIRMADA' && caso.evidencia && caso.revisado_por,
            409, 'Primero debe validarse la propiedad y confirmarse la coincidencia.');
        exigirActivos(caso);
        await cliente.query(
            'INSERT INTO entrega (id_coincidencia, id_usuario_admin, observaciones) VALUES ($1, $2, $3)',
            [id, administrador, nota]
        );
        const ids = [caso.id_reporte_perdido, caso.id_reporte_encontrado];
        await cambiarReportes(cliente, ids, 'RECUPERADO', administrador, 'Entrega registrada.');
        await cliente.query(`
            UPDATE coincidencia SET estado = 'RECHAZADA', revisado_por = $3, fecha_revision = now(),
                nota_revision = 'El objeto del reporte se entregó en otra coincidencia.'
            WHERE id_coincidencia <> $1 AND estado = 'PENDIENTE'
                AND (id_reporte_perdido = ANY($2::integer[]) OR id_reporte_encontrado = ANY($2::integer[]))
        `, [id, ids, administrador]);
    });
}

module.exports = { listar, presentarReclamo, revisar, entregar };
