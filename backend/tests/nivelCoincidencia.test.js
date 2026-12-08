const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nivelExacto, presentarCoincidencia } = require('../models/nivelCoincidencia');

test('La escala conserva el orden y los extremos entre uno y cinco', () => {
    assert.deepEqual([0, 25, 50, 65, 75, 100].map(nivelExacto), [1, 2, 3, 3.6, 4, 5]);
    assert.ok(nivelExacto(64) < 3.6);
});

test('El nivel se redondea al mostrarlo y los criterios no exponen porcentajes', () => {
    const caso = presentarCoincidencia({
        id_coincidencia: 1, puntaje_total: '98.00', puntaje_caracteristicas: '38.00',
        puntaje_fecha: '20.00', puntaje_ubicacion: '20.00', puntaje_evento: '20.00', ambos_con_evento: true
    });
    assert.deepEqual(caso, {
        id_coincidencia: 1, nivel: 4.9, criterios: {
            caracteristicas: 'Muy similares', fecha: 'Mismo día', ubicacion: 'Misma ubicación', evento: 'Mismo evento'
        }
    });
});
