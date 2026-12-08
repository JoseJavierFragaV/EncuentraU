const cargaInicialModel = require('../models/cargaInicialModel');

// Cargar datos
const cargarDatos = async (req, res) => {
    try {
        const resultado = await cargaInicialModel.cargarDatos(req.usuario.id_usuario);

        return res.status(200).json(resultado);

    } catch (error) {
        if (error.cause === 'catalogos') {
            return res.status(409).json({ mensaje: error.message });
        }
        console.error('Error al cargar datos:', error.message);

        return res.status(500).json({
            mensaje: 'No se pudieron cargar los datos'
        });
    }
};

// Limpiar datos
const limpiarDatos = async (req, res) => {
    try {
        const resultado = await cargaInicialModel.limpiarDatos();

        return res.status(200).json(resultado);

    } catch (error) {
        console.error('Error al limpiar datos:', error.message);

        return res.status(500).json({
            mensaje: 'No se pudieron limpiar los datos'
        });
    }
};

module.exports = {
    cargarDatos,
    limpiarDatos
};
