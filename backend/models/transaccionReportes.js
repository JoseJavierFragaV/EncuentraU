const pool = require('../config/database');

module.exports = async function transaccionReportes(operacion) {
    const cliente = await pool.connect();
    try {
        await cliente.query('BEGIN');
        // Serializa publicaciones, recálculos y decisiones que afectan a los mismos reportes.
        await cliente.query('SELECT pg_advisory_xact_lock(826402)');
        const resultado = await operacion(cliente);
        await cliente.query('COMMIT');
        return resultado;
    } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
    } finally {
        cliente.release();
    }
};
