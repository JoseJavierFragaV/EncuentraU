module.exports = function limitarAuth(maximo, ventanaMs) {
    const intentos = new Map();
    const maximoClaves = 10000;
    const limpieza = setInterval(() => {
        const ahora = Date.now();
        for (const [clave, registro] of intentos) {
            if (registro.fin <= ahora) intentos.delete(clave);
        }
    }, 60_000);
    limpieza.unref();

    return (req, res, next) => {
        const clave = req.ip || 'desconocido';
        const ahora = Date.now();
        let registro = intentos.get(clave);
        if (!registro || registro.fin <= ahora) {
            if (!registro && intentos.size >= maximoClaves) {
                return res.set('Retry-After', '60').status(429).json({ mensaje: 'Demasiadas solicitudes. Inténtalo más tarde.' });
            }
            registro = { cantidad: 0, fin: ahora + ventanaMs };
            intentos.set(clave, registro);
        }
        if (++registro.cantidad > maximo) {
            return res.set('Retry-After', String(Math.ceil((registro.fin - ahora) / 1000)))
                .status(429).json({ mensaje: 'Demasiados intentos. Inténtalo más tarde.' });
        }
        return next();
    };
};
