
const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const { verificarToken } = require('../middleware/authMiddleware');
const limitarAuth = require('../middleware/limitarAuth');

// Ruta para iniciar sesión
router.post('/login', limitarAuth(30, 15 * 60_000), authController.login);
router.post('/registro', limitarAuth(10, 60 * 60_000), authController.registrar);
router.get('/perfil', verificarToken, authController.obtenerPerfil);
router.patch('/perfil', verificarToken, authController.actualizarPerfil);

module.exports = router;
