
const pool = require('../config/database');
const { guardarYRecalcular } = require('./coincidenciaModel');

// Consultar todos los reportes
const obtenerTodos = async (esAdmin = false) => {
    const resultado = await pool.query(
        `SELECT
            r.id_reporte,
            r.id_usuario,
            u.nombre || ' ' || u.apellido AS usuario,
            r.id_categoria,
            c.nombre AS categoria,
            r.id_ubicacion,
            ub.nombre AS ubicacion,
            r.id_evento,
            e.nombre AS evento,
            r.tipo,
            r.nombre_objeto,
            r.descripcion,
            r.caracteristicas,
            r.color,
            r.fecha_ocurrencia::text AS fecha_ocurrencia,
            r.fecha_reporte,
            r.estado,
            r.es_temporal,
            ci.fecha_expiracion
         FROM reporte r
         INNER JOIN usuario u ON r.id_usuario = u.id_usuario
         INNER JOIN categoria c ON r.id_categoria = c.id_categoria
         INNER JOIN ubicacion ub ON r.id_ubicacion = ub.id_ubicacion
         LEFT JOIN evento e ON r.id_evento = e.id_evento
         LEFT JOIN carga_inicial ci ON ci.entidad = 'reporte' AND ci.id_registro = r.id_reporte
         WHERE NOT r.es_temporal
            OR ($1::boolean AND ci.fecha_expiracion > statement_timestamp())
         ORDER BY r.id_reporte DESC`,
        [esAdmin]
    );

    return resultado.rows;
};

// Consultar un reporte por ID
const obtenerPorId = async (id, esAdmin = false) => {
    const resultado = await pool.query(
        `SELECT r.*, r.fecha_ocurrencia::text AS fecha_ocurrencia, ci.fecha_expiracion,
                c.nombre AS categoria, u.nombre AS ubicacion, e.nombre AS evento
         FROM reporte r
         JOIN categoria c ON c.id_categoria = r.id_categoria
         JOIN ubicacion u ON u.id_ubicacion = r.id_ubicacion
         LEFT JOIN evento e ON e.id_evento = r.id_evento
         LEFT JOIN carga_inicial ci ON ci.entidad = 'reporte' AND ci.id_registro = r.id_reporte
         WHERE r.id_reporte = $1 AND (
             NOT r.es_temporal OR ($2::boolean AND ci.fecha_expiracion > statement_timestamp())
         )`,
        [id, esAdmin]
    );

    return resultado.rows[0];
};

// Consultar reportes de un usuario
const obtenerPorUsuario = async (idUsuario) => {
    const resultado = await pool.query(
        `SELECT r.*, r.fecha_ocurrencia::text AS fecha_ocurrencia,
                c.nombre AS categoria, u.nombre AS ubicacion, e.nombre AS evento
         FROM reporte r
         JOIN categoria c ON c.id_categoria = r.id_categoria
         JOIN ubicacion u ON u.id_ubicacion = r.id_ubicacion
         LEFT JOIN evento e ON e.id_evento = r.id_evento
         WHERE r.id_usuario = $1 AND NOT r.es_temporal
         ORDER BY r.id_reporte DESC`,
        [idUsuario]
    );

    return resultado.rows;
};

const obtenerSeguimiento = async (id, idUsuario) => {
    const { rows } = await pool.query(
        `SELECT propio.estado,
                ARRAY(
                    SELECT json_build_object(
                        'estado_anterior', h.estado_anterior, 'estado_nuevo', h.estado_nuevo,
                        'fecha_cambio', h.fecha_cambio
                    )
                    FROM historial_estado h
                    WHERE h.id_reporte = propio.id_reporte
                    ORDER BY h.fecha_cambio DESC, h.id_historial DESC
                ) AS historial,
                ARRAY(
                    SELECT json_build_object(
                        'id_coincidencia', c.id_coincidencia, 'id_reporte', otro.id_reporte,
                        'nombre_objeto', otro.nombre_objeto, 'estado', c.estado,
                        'puntaje', c.puntaje_total, 'fecha_entrega', e.fecha_entrega,
                        'puntajes', json_build_object(
                            'caracteristicas', c.puntaje_caracteristicas, 'fecha', c.puntaje_fecha,
                            'ubicacion', c.puntaje_ubicacion, 'evento', c.puntaje_evento
                        )
                    )
                    FROM coincidencia c
                    JOIN reporte otro ON otro.id_reporte = CASE
                        WHEN c.id_reporte_perdido = propio.id_reporte THEN c.id_reporte_encontrado
                        ELSE c.id_reporte_perdido
                    END
                    LEFT JOIN entrega e ON e.id_coincidencia = c.id_coincidencia AND c.estado = 'CONFIRMADA'
                    WHERE propio.id_reporte IN (c.id_reporte_perdido, c.id_reporte_encontrado)
                      AND NOT otro.es_temporal AND c.estado IN ('PENDIENTE', 'CONFIRMADA')
                    ORDER BY c.puntaje_total DESC, c.id_coincidencia DESC
                ) AS coincidencias
         FROM reporte propio
         WHERE propio.id_reporte = $1 AND propio.id_usuario = $2 AND NOT propio.es_temporal`,
        [id, idUsuario]
    );
    return rows[0];
};

// Crear reporte
const crear = async (datos) => {
    const {
        id_usuario,
        id_categoria,
        id_ubicacion,
        id_evento,
        tipo,
        nombre_objeto,
        descripcion,
        caracteristicas,
        color,
        fecha_ocurrencia
    } = datos;

    const resultado = await guardarYRecalcular(
        `INSERT INTO reporte (
            id_usuario,
            id_categoria,
            id_ubicacion,
            id_evento,
            tipo,
            nombre_objeto,
            descripcion,
            caracteristicas,
            color,
            fecha_ocurrencia
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *`,
        [
            id_usuario,
            id_categoria,
            id_ubicacion,
            id_evento || null,
            tipo,
            nombre_objeto,
            descripcion,
            caracteristicas || null,
            color || null,
            fecha_ocurrencia
        ]
    );

    return resultado.rows[0];
};

// Actualizar reporte
const actualizar = async (id, datos) => {
    const {
        id_categoria,
        id_ubicacion,
        id_evento,
        tipo,
        nombre_objeto,
        descripcion,
        caracteristicas,
        color,
        fecha_ocurrencia
    } = datos;

    const resultado = await guardarYRecalcular(
        `UPDATE reporte
         SET
            id_categoria = $1,
            id_ubicacion = $2,
            id_evento = $3,
            tipo = $4,
            nombre_objeto = $5,
            descripcion = $6,
            caracteristicas = $7,
            color = $8,
            fecha_ocurrencia = $9
         WHERE id_reporte = $10
           AND estado NOT IN ('RECUPERADO', 'CERRADO')
           AND (tipo = $4 OR NOT EXISTS (
               SELECT 1 FROM coincidencia c
               WHERE reporte.id_reporte IN (c.id_reporte_perdido, c.id_reporte_encontrado)
                 AND (c.estado <> 'PENDIENTE' OR EXISTS (
                     SELECT 1 FROM entrega e WHERE e.id_coincidencia = c.id_coincidencia
                 ))
           ))
           AND (NOT es_temporal OR EXISTS (
               SELECT 1 FROM carga_inicial ci
               WHERE ci.entidad = 'reporte' AND ci.id_registro = reporte.id_reporte
                 AND ci.fecha_expiracion > statement_timestamp()
           ))
         RETURNING *`,
        [
            id_categoria,
            id_ubicacion,
            id_evento || null,
            tipo,
            nombre_objeto,
            descripcion,
            caracteristicas || null,
            color || null,
            fecha_ocurrencia,
            id
        ]
    );

    return resultado.rows[0];
};

// Cambiar estado del reporte
const cambiarEstado = async (id, estado, idUsuario) => {
    const resultado = await guardarYRecalcular(
        `WITH anterior AS (
            SELECT r.* FROM reporte r
            WHERE r.id_reporte = $2 AND (NOT r.es_temporal OR EXISTS (
                SELECT 1 FROM carga_inicial ci
                WHERE ci.entidad = 'reporte' AND ci.id_registro = r.id_reporte
                  AND ci.fecha_expiracion > statement_timestamp()
            ))
            FOR UPDATE
        ), cambio AS (
            UPDATE reporte r SET estado = $1
            FROM anterior a
            WHERE r.id_reporte = a.id_reporte AND a.estado <> $1
            RETURNING r.*
        ), historial AS (
            INSERT INTO historial_estado (id_reporte, id_usuario, estado_anterior, estado_nuevo)
            SELECT a.id_reporte, $3, a.estado, c.estado FROM anterior a JOIN cambio c USING (id_reporte)
        )
        SELECT * FROM cambio
        UNION ALL
        SELECT * FROM anterior WHERE NOT EXISTS (SELECT 1 FROM cambio)`,
        [estado, id, idUsuario]
    );

    return resultado.rows[0];
};

module.exports = {
    obtenerTodos,
    obtenerPorId,
    obtenerPorUsuario,
    obtenerSeguimiento,
    crear,
    actualizar,
    cambiarEstado
};
