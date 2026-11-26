const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtemp, realpath, rm, writeFile, unlink } = require('node:fs/promises');
const { createServer } = require('node:net');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: esperar } = require('node:timers/promises');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

const raiz = path.resolve(__dirname, '../..');
const backend = path.join(raiz, 'backend');
const frontend = path.join(raiz, 'frontend');
const host = '127.0.0.1';
const base = 'encuentrau_demo';
const correo = 'admin.demo@example.com';
const argumentos = process.argv.slice(2);
const demoPortal = argumentos.includes('--portal');
const pgBin = argumentos.find(argumento => argumento !== '--portal') || 'C:/Program Files/PostgreSQL/18/bin';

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
        `, [correo, hash]);
        await pool.query(`
            INSERT INTO categoria (nombre)
            VALUES ('Tecnología'), ('Documentos'), ('Accesorios'), ('Prendas de vestir'), ('Otros');
            INSERT INTO ubicacion (nombre) VALUES ('Biblioteca'), ('Auditorio');
        `);
        await pool.query(`
            INSERT INTO reporte (id_usuario, id_categoria, id_ubicacion, tipo,
                nombre_objeto, descripcion, fecha_ocurrencia)
            VALUES ($1, 3, 1, 'PERDIDO', 'Mochila de referencia',
                'Reporte ficticio de referencia que permanece al limpiar el lote.', CURRENT_DATE)
        `, [admin.id_usuario]);
        if (demoPortal) {
            await pool.query(`
                INSERT INTO reporte (id_usuario, id_categoria, id_ubicacion, tipo,
                    nombre_objeto, descripcion, color, fecha_ocurrencia)
                VALUES
                    ($1, 1, 1, 'ENCONTRADO', 'Calculadora científica', 'Encontrada en una mesa de la biblioteca.', 'Negro', CURRENT_DATE),
                    ($1, 3, 2, 'PERDIDO', 'Estuche azul', 'Extraviado cerca de la entrada del auditorio.', 'Azul', CURRENT_DATE),
                    ($1, 3, 1, 'ENCONTRADO', 'Botella térmica verde', 'Encontrada junto a la zona de lectura.', 'Verde', CURRENT_DATE),
                    ($1, 1, 2, 'PERDIDO', 'Audífonos inalámbricos', 'Vistos por última vez al salir del auditorio.', 'Blanco', CURRENT_DATE)
            `, [admin.id_usuario]);
        }
    } finally {
        await pool.end();
    }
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
    const contrasenaDemo = process.env.ENCUENTRAU_DEMO_PASSWORD || randomBytes(12).toString('base64url');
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
        console.log(`Demostración lista en ${url}`);
        console.log(`Usuario ficticio: ${correo}`);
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

iniciarDemo().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
