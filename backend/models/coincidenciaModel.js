const transaccionReportes = require('./transaccionReportes');
const { nivelExacto } = require('./nivelCoincidencia');

const palabrasComunes = new Set([
    'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'objeto', 'o', 'para', 'por', 'se', 'un', 'una', 'y'
]);
const estadosActivos = new Set(['PUBLICADO', 'EN_REVISION']);
const umbralAnterior = Number(process.env.COINCIDENCIA_UMBRAL ?? 65);
const umbralConfigurado = Number(process.env.COINCIDENCIA_NIVEL_MINIMO ?? nivelExacto(umbralAnterior));
const umbral = umbralConfigurado >= 1 && umbralConfigurado <= 5 ? umbralConfigurado : 3.6;

const palabras = texto => new Set((texto || '')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(palabra => palabra && !palabrasComunes.has(palabra)));

function similitud(a, b) {
    const comunes = [...a].filter(palabra => b.has(palabra)).length;
    return comunes ? comunes / (a.size + b.size - comunes) : 0;
}

function puntuar(reporte, candidato) {
    const nombre = similitud(palabras(reporte.nombre_objeto), palabras(candidato.nombre_objeto));
    const dias = Math.abs(Date.parse(reporte.fecha) - Date.parse(candidato.fecha)) / 86_400_000;
    if (nombre < 1 / 3 || dias > 7) return null;

    const color = similitud(palabras(reporte.color), palabras(candidato.color));
    const detalles = similitud(
        palabras([reporte.descripcion, reporte.caracteristicas].join(' ')),
        palabras([candidato.descripcion, candidato.caracteristicas].join(' '))
    );
    const caracteristicas = Math.round(25 * nombre + 4 * color + 3 * detalles)
        + (reporte.id_categoria === candidato.id_categoria ? 8 : 0);
    const fecha = dias === 0 ? 20 : dias <= 2 ? 15 : 8;
    const ubicacion = reporte.id_ubicacion === candidato.id_ubicacion ? 20 : 0;
    const evento = reporte.id_evento && reporte.id_evento === candidato.id_evento ? 20 : 0;
    const total = caracteristicas + fecha + ubicacion + evento;
    if (nivelExacto(total) < umbral) return null;

    const perdido = reporte.tipo === 'PERDIDO' ? reporte : candidato;
    const encontrado = reporte.tipo === 'ENCONTRADO' ? reporte : candidato;
    return {
        perdido: perdido.id_reporte, encontrado: encontrado.id_reporte,
        caracteristicas, fecha, ubicacion, evento, total
    };
}

async function recalcular(cliente, guardado) {
    if (guardado.es_temporal) return;
    let coincidencias = [];
    if (estadosActivos.has(guardado.estado)) {
        const { rows: [reporte] } = await cliente.query(
            'SELECT *, fecha_ocurrencia::text AS fecha FROM reporte WHERE id_reporte = $1',
            [guardado.id_reporte]
        );
        const { rows: candidatos } = await cliente.query(`
            SELECT *, fecha_ocurrencia::text AS fecha FROM reporte
            WHERE tipo = $1 AND NOT es_temporal AND estado IN ('PUBLICADO', 'EN_REVISION')
                AND fecha_ocurrencia BETWEEN $2::date - 7 AND $2::date + 7
        `, [reporte.tipo === 'PERDIDO' ? 'ENCONTRADO' : 'PERDIDO', reporte.fecha]);
        coincidencias = candidatos.map(candidato => puntuar(reporte, candidato)).filter(Boolean);
    }

    const relacionados = coincidencias.map(c => c.perdido === guardado.id_reporte ? c.encontrado : c.perdido);
    await cliente.query(`
        WITH descartadas AS (
            SELECT c.id_coincidencia FROM coincidencia c
            WHERE $1 IN (c.id_reporte_perdido, c.id_reporte_encontrado) AND c.estado = 'PENDIENTE'
                AND NOT EXISTS (SELECT 1 FROM entrega e WHERE e.id_coincidencia = c.id_coincidencia)
                AND NOT (
                    ($3 = 'PERDIDO' AND c.id_reporte_perdido = $1 AND c.id_reporte_encontrado = ANY($2::integer[]))
                    OR ($3 = 'ENCONTRADO' AND c.id_reporte_encontrado = $1 AND c.id_reporte_perdido = ANY($2::integer[]))
                )
        ), conservar AS (
            UPDATE coincidencia c SET estado = 'RECHAZADA', fecha_revision = now(),
                nota_revision = 'La coincidencia dejó de cumplir los criterios después de actualizar el reporte.'
            FROM descartadas d JOIN reclamo r USING (id_coincidencia)
            WHERE c.id_coincidencia = d.id_coincidencia
        )
        DELETE FROM coincidencia c USING descartadas d
        WHERE c.id_coincidencia = d.id_coincidencia
            AND NOT EXISTS (SELECT 1 FROM reclamo r WHERE r.id_coincidencia = c.id_coincidencia)
    `, [guardado.id_reporte, relacionados, guardado.tipo]);

    if (!coincidencias.length) return;
    await cliente.query(`
        INSERT INTO coincidencia (
            id_reporte_perdido, id_reporte_encontrado, puntaje_caracteristicas, puntaje_fecha,
            puntaje_ubicacion, puntaje_evento, puntaje_total
        )
        SELECT perdido, encontrado, caracteristicas, fecha, ubicacion, evento, total
        FROM jsonb_to_recordset($1::jsonb) AS calculos(
            perdido integer, encontrado integer, caracteristicas integer, fecha integer,
            ubicacion integer, evento integer, total integer
        )
        ON CONFLICT (id_reporte_perdido, id_reporte_encontrado) DO UPDATE SET
            puntaje_caracteristicas = EXCLUDED.puntaje_caracteristicas,
            puntaje_fecha = EXCLUDED.puntaje_fecha,
            puntaje_ubicacion = EXCLUDED.puntaje_ubicacion,
            puntaje_evento = EXCLUDED.puntaje_evento,
            puntaje_total = EXCLUDED.puntaje_total
        WHERE coincidencia.estado = 'PENDIENTE'
            AND NOT EXISTS (SELECT 1 FROM entrega e WHERE e.id_coincidencia = coincidencia.id_coincidencia)
    `, [JSON.stringify(coincidencias)]);
}

async function guardarYRecalcular(consulta, parametros) {
    return transaccionReportes(async cliente => {
        const resultado = await cliente.query(consulta, parametros);
        if (resultado.rows[0]) await recalcular(cliente, resultado.rows[0]);
        return resultado;
    });
}

module.exports = { guardarYRecalcular };
