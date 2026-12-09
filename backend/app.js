const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./config/database');
const categoriaRoutes = require('./routes/categoriaRoutes');
const ubicacionRoutes = require('./routes/ubicacionRoutes');
const eventoRoutes = require('./routes/eventoRoutes');
const usuarioRoutes = require('./routes/usuarioRoutes');
const authRoutes = require('./routes/authRoutes');
const reporteRoutes = require('./routes/reporteRoutes');
const cargaInicialRoutes = require('./routes/cargaInicialRoutes');
const recuperacionRoutes = require('./routes/recuperacionRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const { limpiarDatos } = require('./models/cargaInicialModel');

const app = express();
const produccion = process.env.NODE_ENV === 'production';
const saltosProxy = Number(process.env.TRUST_PROXY_HOPS || 0);
const origenes = new Set((process.env.CORS_ORIGINS || '').split(',').map(valor => valor.trim()).filter(Boolean));
if (produccion && (process.env.JWT_SECRET || '').length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción.');
}
if (Number.isInteger(saltosProxy) && saltosProxy > 0) app.set('trust proxy', saltosProxy);
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    next();
});
app.use(cors({
    origin(origen, responder) {
        const local = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(origen);
        if (!origen || origenes.has(origen) || (!produccion && local)) return responder(null, true);
        return responder(Object.assign(new Error('Origen no permitido.'), { status: 403 }));
    }
}));
app.use(express.json());

app.get('/', (req, res) => {
    res.json({
        mensaje: 'API de EncuentraU funcionando correctamente'
    });
});

let ultimaLimpieza = 0;

app.get('/api/mantenimiento/limpieza', (req, res) => {
    if (!ultimaLimpieza || Date.now() - ultimaLimpieza > 120_000) {
        return res.status(503).json({ estado: 'pendiente' });
    }

    return res.json({ estado: 'verificada', ultima_limpieza: new Date(ultimaLimpieza).toISOString() });
});

app.get('/api/prueba-db', async (req, res) => {
    try {
        const resultado = await pool.query('SELECT NOW()');

        res.json({
            mensaje: 'Conexion con PostgreSQL exitosa',
            fecha: resultado.rows[0].now
        });
    } catch (error) {
        console.error('Error PostgreSQL:', error.code || error.name);

        res.status(500).json({
            mensaje: 'Error al conectar con PostgreSQL'
        });
    }
});

app.use('/api/categorias', categoriaRoutes);
app.use('/api/ubicaciones', ubicacionRoutes);
app.use('/api/eventos', eventoRoutes);
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/reportes', reporteRoutes);
app.use('/api/carga-inicial', cargaInicialRoutes);
app.use('/api/coincidencias', recuperacionRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error('Error de API:', error.code || error.name);
    return res.status(status).json({
        mensaje: error.type ? 'La solicitud enviada no es válida.' : status === 500 ? 'Error interno de EncuentraU.' : error.message
    });
});

const PORT = process.env.PORT || 3000;

const retirarDatosVencidos = async () => {
    try {
        await limpiarDatos(true);
        ultimaLimpieza = Date.now();
    } catch (error) {
        console.error('Error al retirar datos temporales vencidos:', error.code || error.name);
    }
};

let limpiezaProgramada;
const servidor = app.listen(PORT, process.env.ENCUENTRAU_HOST || '0.0.0.0', () => {
    console.log(`Servidor EncuentraU activo en el puerto ${servidor.address().port}`);
    retirarDatosVencidos();
    limpiezaProgramada = setInterval(retirarDatosVencidos, 60_000);
    limpiezaProgramada.unref();
});

servidor.on('error', (error) => {
    console.error('Error del servidor:', error.message);
});

servidor.on('close', () => {
    clearInterval(limpiezaProgramada);
    console.log('El servidor se ha cerrado');
});
