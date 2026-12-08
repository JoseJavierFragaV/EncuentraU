const pool = require('../config/database');
const { limpiarDatos } = require('../models/cargaInicialModel');

limpiarDatos(true)
    .then(resultado => console.log(JSON.stringify(resultado)))
    .catch(error => {
        console.error('Error al eliminar registros vencidos:', error.code || error.name);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
