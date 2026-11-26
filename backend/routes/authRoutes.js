
const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { verificarToken } = require('../middleware/authMiddleware');

// Ruta para iniciar sesión
router.post('/login', authController.login);
router.post('/registro', authController.registrar);
router.get('/perfil', verificarToken, authController.obtenerPerfil);
router.patch('/perfil', verificarToken, authController.actualizarPerfil);

module.exports = router;
