
const jwt = require('jsonwebtoken');
const { obtenerSesionActiva } = require('../models/usuarioModel');

// Verificar el token de acceso
const verificarToken = async (req, res, next) => {
    let datosUsuario;
    try {
        const encabezado = req.headers.authorization;

        if (!encabezado || !encabezado.startsWith('Bearer ')) {
            return res.status(401).json({
                mensaje: 'Acceso denegado. Debe iniciar sesión'
            });
        }

        const token = encabezado.split(' ')[1];

        datosUsuario = jwt.verify(
            token,
            process.env.JWT_SECRET,
            { algorithms: ['HS256'] }
        );
        if (!Number.isInteger(datosUsuario?.id_usuario) || datosUsuario.id_usuario < 1) {
            throw new Error('Identificador de sesión inválido');
        }
    } catch (error) {
        return res.status(401).json({
            mensaje: 'Token inválido o expirado'
        });
    }

    try {
        const usuario = await obtenerSesionActiva(datosUsuario.id_usuario);
        if (!usuario) {
            return res.status(401).json({ mensaje: 'La sesión ya no está disponible' });
        }
        req.usuario = usuario;
        next();
    } catch (error) {
        console.error('Error al verificar la sesión:', error.code || error.name);
        return res.status(503).json({ mensaje: 'No se pudo verificar la sesión' });
    }
};

// Permitir acceso únicamente a administradores
const soloAdmin = (req, res, next) => {
    if (req.usuario.rol !== 'ADMIN') {
        return res.status(403).json({
            mensaje: 'No tiene permisos de administrador'
        });
    }

    next();
};

module.exports = {
    verificarToken,
    soloAdmin
};
