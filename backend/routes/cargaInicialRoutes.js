const express = require('express');
const router = express.Router();

const cargaInicialController = require('../controllers/cargaInicialController');
const { verificarToken, soloAdmin } = require('../middleware/authMiddleware');

// Proteger las rutas de carga de datos
router.use(verificarToken, soloAdmin);

// Cargar datos
router.post('/', cargaInicialController.cargarDatos);

// Limpiar datos
router.delete('/', cargaInicialController.limpiarDatos);

module.exports = router;
