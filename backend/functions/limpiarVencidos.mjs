import pg from 'pg';

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;
let pool;

export default async function limpiarVencidos(request) {
    if (request.method !== 'POST') {
        return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }

    const invocationId = request.headers.get('x-neon-trigger-invocation-id');
    if (!invocationId) {
        return new Response(null, { status: 401 });
    }

    try {
        if (!pool) {
            const connection = new URL(databaseUrl);
            connection.pathname = '/encuentrau';
            pool = new Pool({ connectionString: connection.href, max: 1, connectionTimeoutMillis: 10_000 });
            pool.on('error', error => console.error('Conexión de limpieza interrumpida', error.code || error.name));
        }

        const { rows: [resultado] } = await pool.query('SELECT * FROM public.limpiar_carga_inicial(true)');
        console.log('Limpieza de cargas temporales vencidas', { invocationId, ...resultado });
        return new Response(null, { status: 204 });
    } catch (error) {
        console.error('Falló la limpieza de cargas temporales', { invocationId, codigo: error.code || error.name });
        return new Response(null, { status: 500 });
    }
}
