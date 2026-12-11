const express = require('express');
const pool = require('../config/database');
const { verificarToken, soloAdmin } = require('../middleware/authMiddleware');

const router = express.Router();
const fechaValida = valor => typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)
    && !valor.startsWith('0000') && !Number.isNaN(Date.parse(valor))
    && new Date(valor).toISOString().slice(0, 10) === valor;

router.get('/', verificarToken, soloAdmin, async (req, res) => {
    const { desde, hasta, alcance = 'originales' } = req.query;
    if (!['originales', 'temporales', 'todos'].includes(alcance)
        || (desde && !fechaValida(desde)) || (hasta && !fechaValida(hasta)) || (desde && hasta && desde > hasta)) {
        return res.status(400).json({ mensaje: 'El período o el alcance no es válido.' });
    }
    const { rows: [datos] } = await pool.query(`
        WITH visibles AS (
            SELECT r.* FROM reporte r
            LEFT JOIN carga_inicial ci ON ci.entidad = 'reporte' AND ci.id_registro = r.id_reporte
            WHERE ((NOT r.es_temporal AND $3 <> 'temporales')
                OR (r.es_temporal AND $3 <> 'originales' AND ci.fecha_expiracion > statement_timestamp()))
        ), reportes AS (
            SELECT * FROM visibles WHERE ($1::date IS NULL OR fecha_reporte >= $1::date)
                AND ($2::date IS NULL OR fecha_reporte < $2::date + 1)
        ), cruces AS (
            SELECT c.*, p.fecha_reporte AS fecha_perdido
            FROM coincidencia c JOIN visibles p ON p.id_reporte = c.id_reporte_perdido
                JOIN visibles e ON e.id_reporte = c.id_reporte_encontrado
        ), cruces_periodo AS (
            SELECT * FROM cruces WHERE ($1::date IS NULL OR fecha_creacion >= $1::date)
                AND ($2::date IS NULL OR fecha_creacion < $2::date + 1)
        ), entregas AS (
            SELECT e.fecha_entrega, c.fecha_perdido, c.id_reporte_perdido
            FROM entrega e JOIN cruces c USING (id_coincidencia)
            WHERE ($1::date IS NULL OR e.fecha_entrega >= $1::date)
                AND ($2::date IS NULL OR e.fecha_entrega < $2::date + 1)
        ), cohorte AS (
            SELECT count(*) FILTER (WHERE tipo = 'PERDIDO') AS perdidos,
                count(*) FILTER (WHERE tipo = 'PERDIDO' AND (estado = 'RECUPERADO' OR EXISTS (
                    SELECT 1 FROM cruces c JOIN entrega e USING (id_coincidencia) WHERE c.id_reporte_perdido = r.id_reporte
                ))) AS recuperados
            FROM reportes r
        )
        SELECT json_build_object(
            'reportes', (SELECT count(*) FROM reportes),
            'perdidos', cohorte.perdidos,
            'encontrados', (SELECT count(*) FROM reportes WHERE tipo = 'ENCONTRADO'),
            'publicados', (SELECT count(*) FROM reportes WHERE estado = 'PUBLICADO'),
            'revision', (SELECT count(*) FROM reportes WHERE estado = 'EN_REVISION'),
            'pendientes', (SELECT count(*) FROM cruces_periodo WHERE estado = 'PENDIENTE'),
            'confirmadas', (SELECT count(*) FROM cruces_periodo WHERE estado = 'CONFIRMADA'),
            'recuperados', cohorte.recuperados,
            'entregas', (SELECT count(*) FROM entregas),
            'tasa', coalesce(round(100.0 * cohorte.recuperados / nullif(cohorte.perdidos, 0), 1), 0),
            'horas', (SELECT round(avg(greatest(0, extract(epoch FROM (fecha_entrega - fecha_perdido)))) / 3600, 1) FROM entregas)
        ) AS indicadores,
        ARRAY(SELECT json_build_object('nombre', c.nombre, 'total', count(*))
            FROM reportes r JOIN categoria c USING (id_categoria) GROUP BY c.id_categoria ORDER BY count(*) DESC, c.nombre LIMIT 8
        ) AS categorias,
        ARRAY(SELECT json_build_object('nombre', u.nombre, 'total', count(*))
            FROM reportes r JOIN ubicacion u USING (id_ubicacion) GROUP BY u.id_ubicacion ORDER BY count(*) DESC, u.nombre LIMIT 8
        ) AS ubicaciones,
       ARRAY(
            SELECT json_build_object(
            'nombre', e.nombre,
            'perdidos', count(*) FILTER (WHERE r.tipo = 'PERDIDO'),
            'encontrados', count(*) FILTER (WHERE r.tipo = 'ENCONTRADO'),
            'total', count(*)
            )
            FROM reportes r
            JOIN evento e USING (id_evento)
            GROUP BY e.id_evento
            ORDER BY count(*) DESC
) AS eventos,

        ARRAY(SELECT json_build_object('nombre', estado, 'total', count(*))
            FROM reportes GROUP BY estado ORDER BY count(*) DESC, estado
        ) AS estados,
        ARRAY(SELECT json_build_object('nombre', mes, 'reportes', sum(r), 'entregas', sum(e))
            FROM (
                SELECT to_char(fecha_reporte, 'YYYY-MM') AS mes, 1 AS r, 0 AS e FROM reportes
                UNION ALL
                SELECT to_char(fecha_entrega, 'YYYY-MM'), 0, 1 FROM entregas
            ) meses WHERE mes IS NOT NULL
            GROUP BY mes ORDER BY mes DESC LIMIT 12
        ) AS meses
        FROM cohorte
    `, [desde || null, hasta || null, alcance]);
    return res.json(datos);
});

module.exports = router;
