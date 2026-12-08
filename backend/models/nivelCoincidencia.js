const nivelExacto = total => 1 + Number(total) / 25;

function presentarCoincidencia({ puntaje_total, puntaje_caracteristicas, puntaje_fecha,
    puntaje_ubicacion, puntaje_evento, ambos_con_evento, ...datos }) {
    const fecha = Number(puntaje_fecha);
    return {
        ...datos,
        nivel: Number(nivelExacto(puntaje_total).toFixed(1)),
        criterios: {
            caracteristicas: puntaje_caracteristicas >= 32 ? 'Muy similares'
                : puntaje_caracteristicas >= 18 ? 'Similares' : 'Poco similares',
            fecha: fecha === 20 ? 'Mismo día' : fecha === 15 ? 'Hasta dos días de diferencia'
                : fecha === 8 ? 'De tres a siete días de diferencia' : 'Sin coincidencia de fecha',
            ubicacion: puntaje_ubicacion > 0 ? 'Misma ubicación' : 'Ubicaciones distintas',
            evento: puntaje_evento > 0 ? 'Mismo evento' : ambos_con_evento ? 'Eventos distintos' : 'Falta el evento en al menos un reporte'
        }
    };
}

module.exports = { nivelExacto, presentarCoincidencia };
