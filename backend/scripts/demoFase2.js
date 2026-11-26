const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtemp, realpath, rm, writeFile, unlink } = require('node:fs/promises');
const { createServer } = require('node:net');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const { ubicacionesDemo, eventosDemo } = require('./catalogosDemo');

const raiz = path.resolve(__dirname, '../..');
const backend = path.join(raiz, 'backend');
const frontend = path.join(raiz, 'frontend');
const host = '127.0.0.1';
const base = 'encuentrau_demo';
const correoAdmin = 'admin@demo.test';
const correoEstudiante = 'alumno@demo.test';
const claveLocal = 'Demo1234';
const argumentos = process.argv.slice(2);
const demoPortal = argumentos.includes('--portal');
const pgBin = argumentos.find(argumento => argumento !== '--portal') || 'C:/Program Files/PostgreSQL/18/bin';

const reportesDemo = [
    {
        nombre: 'Mochila de referencia', tipo: 'PERDIDO', categoria: 3, ubicacion: 1, color: null,
        descripcion: 'Vi la mochila por última vez en la biblioteca, debajo de la segunda mesa junto a los ventanales de la planta baja. Salí cerca de las 10:30 y, cuando regresé al terminar la clase, la mesa estaba vacía.'
    },
    {
        nombre: 'Calculadora científica', tipo: 'ENCONTRADO', categoria: 1, ubicacion: 1, color: 'Negro',
        evento: eventosDemo[0],
        descripcion: 'Encontré una calculadora en la biblioteca cerca de las 11:15. Estaba sobre la mesa larga que queda frente al mostrador de préstamos, en el extremo más cercano a la entrada.'
    },
    {
        nombre: 'Estuche azul', tipo: 'PERDIDO', categoria: 3, ubicacion: 2, color: 'Azul',
        descripcion: 'Vi el estuche por última vez al terminar una charla en el auditorio, cerca de las 12:45. Creo que quedó en la tercera fila del lado izquierdo, entre el asiento y el pasillo de salida.'
    },
    {
        nombre: 'Botella térmica verde', tipo: 'ENCONTRADO', categoria: 3, ubicacion: 1, color: 'Verde',
        descripcion: 'Encontré la botella cerca de las 14:15 en la sala de lectura de la biblioteca. Estaba en el suelo, al lado del primer sillón junto al ventanal, y la recogí cuando quedó libre el lugar.'
    },
    {
        nombre: 'Audífonos inalámbricos', tipo: 'PERDIDO', categoria: 1, ubicacion: 2, color: 'Blanco',
        descripcion: 'Probablemente dejé los audífonos cerca de las 16:20 en la banca que está a la derecha de la salida del auditorio. Los usé mientras esperaba afuera y me di cuenta de que faltaban al llegar al estacionamiento.'
    }
];

function ejecutar(comando, argumentos, opciones = {}) {
    const proceso = spawn(comando, argumentos, { stdio: 'inherit', windowsHide: true, ...opciones });
    const salida = new Promise((resolve, reject) => {
        proceso.once('error', reject);
        proceso.once('exit', (codigo, senal) => {
            if (codigo === 0) resolve();
            else reject(new Error(`${path.basename(comando)} terminó con ${codigo ?? senal}.`));
        });
    });
    return { proceso, salida };
}

async function puertoLocal() {
    const servidor = createServer();
    try {
        await new Promise((resolve, reject) => {
            servidor.once('error', reject);
            servidor.listen(0, host, resolve);
        });
        return servidor.address().port;
    } finally {
        await new Promise(resolve => servidor.close(resolve));
    }
}

async function prepararDatos(config, contrasena) {
    const pool = new Pool(config);
    try {
        const hash = await bcrypt.hash(contrasena, 10);
        const { rows: [admin] } = await pool.query(`
            INSERT INTO usuario (nombre, apellido, correo, contrasena, rol)
            VALUES ('Valentina', 'Demostración', $1, $2, 'ADMIN')
            RETURNING id_usuario
        `, [correoAdmin, hash]);
        if (demoPortal) {
            await pool.query(`
                INSERT INTO usuario (nombre, apellido, correo, contrasena, rol)
                VALUES ('Camila', 'Demostración', $1, $2, 'USUARIO')
            `, [correoEstudiante, hash]);
        }
        await pool.query(`
            INSERT INTO categoria (nombre)
            VALUES ('Tecnología'), ('Documentos'), ('Accesorios'), ('Prendas de vestir'), ('Otros');
        `);
        await pool.query(
            'INSERT INTO ubicacion (nombre) SELECT nombre FROM unnest($1::text[]) AS nombres(nombre)',
            [ubicacionesDemo]
        );
        await pool.query(`
            INSERT INTO evento (nombre, fecha_evento)
            SELECT nombre, fecha_evento FROM jsonb_to_recordset($1::jsonb) AS eventos(nombre text, fecha_evento date)
        `, [JSON.stringify(eventosDemo)]);
        const ejemplos = demoPortal ? reportesDemo : reportesDemo.slice(0, 1);
        for (const reporte of ejemplos) {
            await pool.query(`
                INSERT INTO reporte (id_usuario, id_categoria, id_ubicacion, tipo,
                    nombre_objeto, descripcion, color, id_evento, fecha_ocurrencia)
                VALUES ($1, $2, $3, $4, $5, $6, $7,
                    (SELECT id_evento FROM evento WHERE nombre = $8), COALESCE($9::date, CURRENT_DATE))
            `, [admin.id_usuario, reporte.categoria, reporte.ubicacion, reporte.tipo,
                reporte.nombre, reporte.descripcion, reporte.color, reporte.evento?.nombre ?? null,
                reporte.evento?.fecha_evento ?? null]);
        }
    } finally {
        await pool.end();
    }
}

async function prepararCruce(api, contrasena) {
    const solicitar = async (ruta, opciones = {}) => {
        const respuesta = await fetch(api + ruta, opciones);
        if (!respuesta.ok) throw new Error(`No se pudo preparar el cruce de demostración (${ruta}).`);
        return respuesta.json();
    };
    const cabecera = { 'Content-Type': 'application/json' };
    const sesion = await solicitar('/auth/login', {
        method: 'POST', headers: cabecera, body: JSON.stringify({ correo: correoEstudiante, contrasena })
    });
    const ejemplo = reportesDemo.find(reporte => reporte.evento);
    const eventos = await solicitar('/eventos');
    const evento = eventos.find(item => item.nombre === ejemplo.evento.nombre);
    await solicitar('/reportes', {
        method: 'POST', headers: { ...cabecera, Authorization: `Bearer ${sesion.token}` },
        body: JSON.stringify({
            tipo: 'PERDIDO', nombre_objeto: ejemplo.nombre, color: ejemplo.color,
            descripcion: 'Dejé mi calculadora sobre la mesa larga frente al mostrador de préstamos de la biblioteca. La usé durante la feria y al regresar cerca de las 11:30 ya no estaba allí.',
            id_categoria: ejemplo.categoria, id_ubicacion: ejemplo.ubicacion,
            id_evento: evento.id_evento, fecha_ocurrencia: ejemplo.evento.fecha_evento
        })
    });
}

async function esperarRespuesta(url) {
    const limite = Date.now() + 15_000;
    while (Date.now() < limite) {
        try {
            const respuesta = await fetch(url, { signal: AbortSignal.timeout(1000) });
            if (respuesta.ok) return;
        } catch {
            // El servicio todavía está iniciando.
        }
        await esperar(200);
    }
    throw new Error(`El servicio no respondió en ${url}.`);
}

async function iniciarDemo() {
    const temporal = await realpath(tmpdir());
    const carpeta = await mkdtemp(path.join(temporal, 'encuentrau-demo-'));
    const cluster = path.join(carpeta, 'postgres');
    const puertoDB = await puertoLocal();
    const puertoAPI = await puertoLocal();
    const puertoWeb = await puertoLocal();
    const password = randomBytes(24).toString('hex');
    const contrasenaDemo = process.env.ENCUENTRAU_DEMO_PASSWORD || claveLocal;
    const credencial = path.join(carpeta, 'clave-inicial');
    const pg = (programa, args, opciones) => ejecutar(path.join(pgBin, programa + '.exe'), args, opciones).salida;
    const conexion = ['-X', '-w', '-h', host, '-p', String(puertoDB), '-U', 'postgres',
        '-v', 'ON_ERROR_STOP=1', '-P', 'pager=off'];
    const opcionesPsql = { env: { ...process.env, PGPASSWORD: password } };
    const hijos = [];
    let postgresActivo = false;
    let interrumpir;
    const interrupcion = new Promise(resolve => { interrumpir = resolve; });
    process.once('SIGINT', interrumpir);
    process.once('SIGTERM', interrumpir);

    try {
        await writeFile(credencial, password + '\n');
        try {
            await pg('initdb', ['-D', cluster, '-U', 'postgres', '-A', 'scram-sha-256',
                '--encoding=UTF8', '--locale=C', '--pwfile', credencial]);
        } finally {
            await unlink(credencial);
        }
        await pg('pg_ctl', ['-D', cluster, '-l', path.join(carpeta, 'postgres.log'),
            '-o', `-p ${puertoDB} -h ${host}`, '-w', 'start']);
        postgresActivo = true;
        await pg('psql', [...conexion, '-d', 'postgres', '-c', `CREATE DATABASE ${base}`], opcionesPsql);
        await pg('psql', [...conexion, '-q', '-d', base, '-f', path.join(raiz, 'database/schema.sql')], opcionesPsql);
        await prepararDatos({ host, port: puertoDB, database: base, user: 'postgres', password }, contrasenaDemo);

        const env = {
            ...process.env, PORT: String(puertoAPI), ENCUENTRAU_HOST: host,
            DB_HOST: host, DB_PORT: String(puertoDB), DB_USER: 'postgres', DB_NAME: base,
            DB_PASSWORD: password, DB_SSL: 'false', JWT_SECRET: randomBytes(32).toString('hex'),
            JWT_EXPIRES_IN: '4h', VITE_API_URL: `http://${host}:${puertoAPI}/api`
        };
        hijos.push(ejecutar(process.execPath, ['app.js'], { cwd: backend, env }));
        hijos.push(ejecutar(process.execPath, ['node_modules/vite/bin/vite.js',
            '--host', host, '--port', String(puertoWeb), '--strictPort'], { cwd: frontend, env }));
        const servicios = Promise.race(hijos.map(hijo => hijo.salida));
        const url = `http://${host}:${puertoWeb}`;
        await Promise.race([Promise.all([esperarRespuesta(url), esperarRespuesta(env.VITE_API_URL + '/prueba-db')]), servicios]);
        if (demoPortal) await prepararCruce(env.VITE_API_URL, contrasenaDemo);
        console.log(`Demostración lista en ${url}`);
        console.log(`Administrador ficticio: ${correoAdmin}`);
        if (demoPortal) console.log(`Estudiante ficticio: ${correoEstudiante}`);
        if (!process.env.ENCUENTRAU_DEMO_PASSWORD) console.log(`Clave local de esta sesión: ${contrasenaDemo}`);
        console.log('Presiona Ctrl+C para detener la demostración.');
        await Promise.race([interrupcion, servicios]);
    } finally {
        for (const { proceso } of hijos) {
            if (proceso.exitCode === null) proceso.kill();
        }
        if (postgresActivo) {
            await pg('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop']);
        }
        const rutaDemo = await realpath(carpeta);
        if (path.dirname(rutaDemo) === temporal && path.basename(rutaDemo).startsWith('encuentrau-demo-')) {
            await rm(rutaDemo, { recursive: true, force: true, maxRetries: 3 });
        }
        process.removeListener('SIGINT', interrumpir);
        process.removeListener('SIGTERM', interrumpir);
    }
}

if (require.main === module) {
    iniciarDemo().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { correoAdmin, correoEstudiante, claveLocal, reportesDemo };
