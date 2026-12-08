
const usuarioModel = require('../models/usuarioModel');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const datosPublicos = ({ id_usuario, nombre, apellido, correo, rol }) => ({
    id_usuario, nombre, apellido, correo, rol
});

const iniciarSesion = (usuario, res, estado = 200) => {
    const token = jwt.sign(
        { id_usuario: usuario.id_usuario, correo: usuario.correo, rol: usuario.rol },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );

    return res.status(estado).json({
        mensaje: estado === 201 ? 'Cuenta creada correctamente' : 'Inicio de sesión exitoso',
        token,
        usuario: datosPublicos(usuario)
    });
};

const validarNombre = valor => typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= 100;

// Iniciar sesión
const login = async (req, res) => {
    try {
        const { correo, contrasena } = req.body ?? {};

        // Validar campos obligatorios
        if (typeof correo !== 'string' || !correo.trim() || correo.length > 150 || typeof contrasena !== 'string' || !contrasena || contrasena.length > 1024) {
            return res.status(400).json({
                mensaje: 'Ingrese el correo y la contraseña'
            });
        }

        // Buscar usuario por correo
        const usuario = await usuarioModel.obtenerPorCorreo(
            correo.toLowerCase().trim()
        );

        if (!usuario) {
            return res.status(401).json({
                mensaje: 'Correo o contraseña incorrectos'
            });
        }

        // Verificar si el usuario está activo
        if (!usuario.estado) {
            return res.status(403).json({
                mensaje: 'El usuario se encuentra desactivado'
            });
        }

        // Comparar contraseña
        const contrasenaValida = await bcrypt.compare(
            contrasena,
            usuario.contrasena
        );

        if (!contrasenaValida) {
            return res.status(401).json({
                mensaje: 'Correo o contraseña incorrectos'
            });
        }

        return iniciarSesion(usuario, res);

    } catch (error) {
        console.error('Error en el login:', error.code || error.name);

        res.status(500).json({
            mensaje: 'Error interno al iniciar sesión'
        });
    }
};

const registrar = async (req, res) => {
    const { nombre, apellido, correo, contrasena } = req.body ?? {};
    if (!validarNombre(nombre) || !validarNombre(apellido)) {
        return res.status(400).json({ mensaje: 'Ingresa un nombre y apellido de hasta 100 caracteres.' });
    }
    const email = typeof correo === 'string' ? correo.trim().toLowerCase() : '';
    if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ mensaje: 'Ingresa un correo electrónico válido.' });
    }
    if (typeof contrasena !== 'string' || contrasena.length < 8 || Buffer.byteLength(contrasena) > 72) {
        return res.status(400).json({ mensaje: 'Usa al menos 8 caracteres y un máximo de 72 bytes para la contraseña.' });
    }

    try {
        const hash = await bcrypt.hash(contrasena, 10);
        const usuario = await usuarioModel.crear(nombre.trim(), apellido.trim(), email, hash, 'USUARIO');
        return iniciarSesion(usuario, res, 201);
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ mensaje: 'El correo electrónico ya está registrado.' });
        }
        console.error('Error al registrar estudiante:', error.code || error.name);
        return res.status(500).json({ mensaje: 'No se pudo crear la cuenta.' });
    }
};

const obtenerPerfil = async (req, res) => {
    try {
        const usuario = await usuarioModel.obtenerPorId(req.usuario.id_usuario);
        if (!usuario) return res.status(404).json({ mensaje: 'Perfil no encontrado.' });
        return res.json(datosPublicos(usuario));
    } catch (error) {
        console.error('Error al consultar perfil:', error.code || error.name);
        return res.status(500).json({ mensaje: 'No se pudo consultar el perfil.' });
    }
};

const actualizarPerfil = async (req, res) => {
    const { nombre, apellido } = req.body ?? {};
    if (!validarNombre(nombre) || !validarNombre(apellido)) {
        return res.status(400).json({ mensaje: 'Ingresa un nombre y apellido de hasta 100 caracteres.' });
    }

    try {
        const usuario = await usuarioModel.actualizarNombre(req.usuario.id_usuario, nombre.trim(), apellido.trim());
        if (!usuario) return res.status(404).json({ mensaje: 'Perfil no encontrado.' });
        return res.json(datosPublicos(usuario));
    } catch (error) {
        console.error('Error al actualizar perfil:', error.code || error.name);
        return res.status(500).json({ mensaje: 'No se pudo actualizar el perfil.' });
    }
};

module.exports = {
    login,
    registrar,
    obtenerPerfil,
    actualizarPerfil
};
