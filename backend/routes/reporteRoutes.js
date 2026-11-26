const express = require('express');
const router = express.Router();

const reporteController = require('../controllers/reporteController');
const { verificarToken, soloAdmin } = require('../middleware/authMiddleware');

// Consultar todos los reportes
router.get('/', verificarToken, reporteController.obtenerTodos);

// Consultar mis reportes
router.get('/mis-reportes', verificarToken, reporteController.obtenerMisReportes);
router.get('/:id/seguimiento', verificarToken, reporteController.obtenerSeguimiento);

// Consultar un reporte por ID
router.get('/:id', verificarToken, reporteController.obtenerPorId);

// Crear reporte
router.post('/', verificarToken, reporteController.crear);

// Actualizar reporte
router.put('/:id', verificarToken, reporteController.actualizar);

// Cambiar estado
router.patch('/:id/estado', verificarToken, soloAdmin, reporteController.cambiarEstado);

module.exports = router;
