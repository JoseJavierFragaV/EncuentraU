const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: esperar } = require('node:timers/promises');
const { test } = require('node:test');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

test('Carga inicial y portal estudiantil en PostgreSQL', { timeout: 60_000 }, async t => {
    const [port, database] = process.argv.slice(2);
    assert.ok(/^encuentrau_fase2_[a-z0-9]+$/.test(database), 'Se requiere una base de pruebas dedicada');
    assert.ok(Number(port) > 1024 && Number(port) !== 5432, 'Se requiere el puerto de PostgreSQL de pruebas');
    const db = new Pool({ host: '127.0.0.1', port: Number(port), database, user: 'postgres', password: '' });
    t.after(() => db.end());
    const estadoInicial = await db.query('SELECT COUNT(*)::int AS total FROM usuario');
    assert.equal(estadoInicial.rows[0].total, 0, 'La base de pruebas debe estar vacía');

    const contrasena = randomBytes(18).toString('hex');
    const hash = await bcrypt.hash(contrasena, 4);
    const { rows: [admin, estudiante] } = await db.query(`
        INSERT INTO usuario (nombre, apellido, correo, contrasena, rol)
        VALUES ('Ana', 'Pruebas', 'admin@example.com', $1, 'ADMIN'),
               ('Luis', 'Pruebas', 'estudiante@example.com', $1, 'USUARIO')
        RETURNING id_usuario, correo
    `, [hash]);
    await db.query(`
        INSERT INTO categoria (nombre)
        VALUES ('Tecnología'), ('Documentos'), ('Accesorios'), ('Prendas de vestir');
        INSERT INTO ubicacion (nombre) VALUES ('Biblioteca');
    `);

    const appEnv = {
        ...process.env,
        PORT: '0',
        DB_HOST: '127.0.0.1',
        DB_PORT: port,
        DB_NAME: database,
        DB_USER: 'postgres',
        DB_PASSWORD: '',
        DB_SSL: 'false',
        JWT_SECRET: randomBytes(32).toString('hex'),
        JWT_EXPIRES_IN: '5m',
        DOTENV_CONFIG_QUIET: 'true'
    };
    let proceso;
    let base;

    const iniciar = async () => {
        proceso = spawn(process.execPath, [path.resolve(__dirname, '../app.js')], {
            cwd: path.resolve(__dirname, '..'),
            env: appEnv,
            stdio: ['ignore', 'pipe', 'inherit']
        });
        const puerto = await new Promise((resolve, reject) => {
            let salida = '';
            proceso.stdout.on('data', fragmento => {
                salida += fragmento;
                const coincidencia = salida.match(/activo en el puerto (\d+)/);
                if (coincidencia) resolve(coincidencia[1]);
            });
            proceso.once('error', reject);
            proceso.once('exit', codigo => reject(new Error(`El servidor terminó con código ${codigo}`)));
        });
        base = `http://127.0.0.1:${puerto}/api`;
    };

    const detener = async () => {
        if (proceso?.exitCode === null && proceso.signalCode === null) {
            const salida = once(proceso, 'exit');
            proceso.kill();
            await salida;
        }
    };
    t.after(detener);
    await iniciar();

    const pedir = async (ruta, estado, { metodo = 'GET', token, body } = {}) => {
        const respuesta = await fetch(base + ruta, {
            method: metodo,
            headers: {
                ...(token && { Authorization: `Bearer ${token}` }),
                ...(body && { 'Content-Type': 'application/json' })
            },
            body: body && JSON.stringify(body)
        });
        assert.equal(respuesta.status, estado, `${metodo} ${ruta}`);
        return respuesta.json();
    };

    const login = async usuario => (await pedir('/auth/login', 200, {
        metodo: 'POST', body: { correo: usuario.correo, contrasena }
    })).token;
    const tokenAdmin = await login(admin);
    const tokenEstudiante = await login(estudiante);
    const comoAdmin = { token: tokenAdmin };
    const comoEstudiante = { token: tokenEstudiante };

    const formulario = {
        id_categoria: 1, id_ubicacion: 1, tipo: 'PERDIDO',
        nombre_objeto: 'Cuaderno original', descripcion: 'Ejemplar original', fecha_ocurrencia: '2026-01-15'
    };
    const { reporte: original } = await pedir('/reportes', 201, {
        ...comoEstudiante, metodo: 'POST', body: formulario
    });
    const { reporte: originalEncontrado } = await pedir('/reportes', 201, {
        ...comoAdmin, metodo: 'POST', body: { ...formulario, tipo: 'ENCONTRADO' }
    });
    const relacionado = async (perdido, encontrado) => {
        const { rows: [fila] } = await db.query(`
            INSERT INTO coincidencia (id_reporte_perdido, id_reporte_encontrado)
            VALUES ($1, $2)
            ON CONFLICT (id_reporte_perdido, id_reporte_encontrado)
            DO UPDATE SET id_reporte_encontrado = EXCLUDED.id_reporte_encontrado
            RETURNING id_coincidencia
        `, [perdido, encontrado]);
        await db.query('INSERT INTO entrega (id_coincidencia, id_usuario_admin) VALUES ($1, $2)',
            [fila.id_coincidencia, admin.id_usuario]);
        await db.query(`
            INSERT INTO historial_estado (id_reporte, id_usuario, estado_nuevo)
            VALUES ($1, $2, 'PUBLICADO')
        `, [perdido, admin.id_usuario]);
    };
    await relacionado(original.id_reporte, originalEncontrado.id_reporte);

    await t.test('Permisos administrativos y rollback con catálogo incompleto', async () => {
        await pedir('/reportes', 401);
        for (const metodo of ['POST', 'DELETE']) {
            await pedir('/carga-inicial', 403, { ...comoEstudiante, metodo });
            await pedir('/carga-inicial', 401, { metodo });
        }
        await pedir('/carga-inicial', 409, { ...comoAdmin, metodo: 'POST' });
        const { rows: [fila] } = await db.query('SELECT COUNT(*)::int AS total FROM carga_inicial');
        assert.equal(fila.total, 0);
        await db.query("INSERT INTO categoria (nombre) VALUES ('Otros')");
    });

    let temporal;
    let encontrado;
    let usuarioTemporal;
    await t.test('Carga concurrente, visibilidad y permisos de ambos roles', async () => {
        const cargas = await Promise.all([1, 2].map(() =>
            pedir('/carga-inicial', 200, { ...comoAdmin, metodo: 'POST' })
        ));
        assert.deepEqual(cargas.map(carga => carga.reportes || 0).sort(), [0, 100]);
        assert.deepEqual(cargas.map(carga => carga.estudiantes || 0).sort(), [0, 50]);
        assert.deepEqual(cargas.map(carga => carga.coincidencias || 0).sort(), [0, 35]);
        assert.equal(cargas[0].fecha_expiracion, cargas[1].fecha_expiracion);
        const horasRestantes = (Date.parse(cargas[0].fecha_expiracion) - Date.now()) / 3_600_000;
        assert.ok(horasRestantes > 23.99 && horasRestantes <= 24);

        const todos = await pedir('/reportes', 200, comoAdmin);
        const temporales = todos.filter(reporte => reporte.es_temporal);
        assert.equal(todos.length, 102);
        assert.equal(temporales.filter(reporte => reporte.tipo === 'PERDIDO').length, 60);
        assert.equal(temporales.filter(reporte => reporte.tipo === 'ENCONTRADO').length, 40);
        assert.ok(temporales.every(reporte => reporte.descripcion.includes(reporte.ubicacion)
            && /\d{1,2}:\d{2}/.test(reporte.descripcion)));
        const paginaUno = await pedir('/reportes?pagina=1', 200, comoAdmin);
        const paginaDos = await pedir('/reportes?pagina=2', 200, comoAdmin);
        assert.equal(paginaUno.reportes.length, 12);
        assert.equal(paginaUno.hayMas, true);
        assert.ok(paginaDos.reportes.every(r => !paginaUno.reportes.some(primero => primero.id_reporte === r.id_reporte)));
        const metricasTemporales = await pedir('/dashboard?alcance=temporales', 200, comoAdmin);
        assert.equal(metricasTemporales.indicadores.reportes, 100);
        assert.equal(metricasTemporales.indicadores.entregas, 15);
        assert.equal(metricasTemporales.indicadores.confirmadas, 21);
        const casosTemporales = '/coincidencias?alcance=temporales';
        const primera = await pedir(casosTemporales, 200, comoAdmin);
        const segunda = await pedir(`${casosTemporales}&pagina=2`, 200, comoAdmin);
        assert.equal(primera.hayMas, true);
        assert.equal(segunda.hayMas, false);
        const casos = [...primera.casos, ...segunda.casos];
        assert.equal(new Set(casos.map(caso => caso.id_coincidencia)).size, 35);
        assert.ok(casos.every(caso => caso.es_temporal && caso.nivel >= 1 && caso.nivel <= 5));
        const confirmadas = await pedir(`${casosTemporales}&estado=CONFIRMADA`, 200, comoAdmin);
        assert.ok(confirmadas.casos.every(caso => caso.estado === 'CONFIRMADA' && caso.es_temporal));
        const { casos: originales } = await pedir('/coincidencias?alcance=originales', 200, comoAdmin);
        assert.ok(originales.every(caso => !caso.es_temporal));
        await pedir(casosTemporales, 403, comoEstudiante);
        await pedir('/coincidencias?alcance=invalido', 400, comoAdmin);
        const pendiente = casos.find(caso => caso.estado === 'PENDIENTE');
        await pedir(`/coincidencias/${pendiente.id_coincidencia}/revision`, 404, {
            ...comoAdmin, metodo: 'PATCH', body: { decision: 'RECHAZADA', nota: 'Revisión de caso temporal' }
        });
        const { rows: [historial] } = await db.query(`
            SELECT count(*)::int AS total FROM historial_estado h JOIN reporte r USING (id_reporte) WHERE r.es_temporal
        `);
        assert.equal(historial.total, 100);
        temporal = temporales.find(reporte => reporte.tipo === 'PERDIDO');
        encontrado = temporales.find(reporte => reporte.tipo === 'ENCONTRADO');

        const usuarios = await pedir('/usuarios', 200, comoAdmin);
        assert.equal(usuarios.filter(usuario => usuario.es_temporal).length, 50);
        usuarioTemporal = usuarios.find(usuario => usuario.es_temporal);
        assert.match(usuarioTemporal.correo, /^[a-z]+\.[a-z]+@example\.com$/);
        assert.equal(usuarioTemporal.estado, false);
        await pedir('/auth/login', 401, {
            metodo: 'POST', body: { correo: usuarioTemporal.correo, contrasena }
        });

        const listado = await pedir('/reportes', 200, comoEstudiante);
        assert.equal(listado.length, 2);
        assert.ok(listado.every(reporte => !reporte.es_temporal));
        const propios = await pedir('/reportes/mis-reportes', 200, comoEstudiante);
        assert.deepEqual(propios.map(reporte => reporte.id_reporte), [original.id_reporte]);
        await pedir(`/reportes/${temporal.id_reporte}`, 404, comoEstudiante);
        await pedir(`/reportes/${temporal.id_reporte}`, 404, {
            ...comoEstudiante, metodo: 'PUT', body: formulario
        });
        await pedir(`/reportes/${temporal.id_reporte}/estado`, 403, {
            ...comoEstudiante, metodo: 'PATCH', body: { estado: 'EN_REVISION' }
        });
        await pedir(`/reportes/${temporal.id_reporte}`, 200, comoAdmin);
        await pedir('/usuarios', 403, comoEstudiante);
        await pedir(`/usuarios/${usuarioTemporal.id_usuario}`, 403, comoEstudiante);
        await pedir(`/usuarios/${usuarioTemporal.id_usuario}`, 200, comoAdmin);
        await pedir(`/usuarios/${usuarioTemporal.id_usuario}/activar`, 404, { ...comoAdmin, metodo: 'PATCH' });
        await pedir(`/usuarios/${usuarioTemporal.id_usuario}/contrasena`, 404, {
            ...comoAdmin, metodo: 'PATCH', body: { contrasena }
        });
        await pedir(`/usuarios/${usuarioTemporal.id_usuario}`, 404, {
            ...comoAdmin, metodo: 'PUT',
            body: { nombre: 'Ana', apellido: 'Pruebas', correo: usuarioTemporal.correo, rol: 'ADMIN' }
        });
        await pedir(`/usuarios/${usuarioTemporal.id_usuario}`, 404, { ...comoAdmin, metodo: 'DELETE' });
    });

    await t.test('Relaciones aisladas y limpieza manual conservan los datos originales', async () => {
        await assert.rejects(db.query(`
            INSERT INTO coincidencia (id_reporte_perdido, id_reporte_encontrado)
            VALUES ($1, $2)
        `, [original.id_reporte, encontrado.id_reporte]), { code: '23514' });
        await assert.rejects(db.query('UPDATE reporte SET id_usuario = $1 WHERE id_reporte = $2',
            [usuarioTemporal.id_usuario, original.id_reporte]), { code: '23514' });
        await assert.rejects(db.query(`
            INSERT INTO historial_estado (id_reporte, id_usuario, estado_nuevo)
            VALUES ($1, $2, 'PUBLICADO')
        `, [original.id_reporte, usuarioTemporal.id_usuario]), { code: '23514' });
        await relacionado(temporal.id_reporte, encontrado.id_reporte);
        const limpieza = await pedir('/carga-inicial', 200, { ...comoAdmin, metodo: 'DELETE' });
        assert.equal(limpieza.estudiantes_eliminados, 50);
        assert.equal(limpieza.reportes_eliminados, 100);
        const { rows: [fila] } = await db.query(`
            SELECT (SELECT COUNT(*)::int FROM usuario) AS usuarios,
                   (SELECT COUNT(*)::int FROM reporte) AS reportes,
                   (SELECT COUNT(*)::int FROM coincidencia) AS coincidencias,
                   (SELECT COUNT(*)::int FROM entrega) AS entregas,
                   (SELECT COUNT(*)::int FROM historial_estado) AS historiales,
                   (SELECT COUNT(*)::int FROM carga_inicial) AS marcas
        `);
        assert.deepEqual(fila, { usuarios: 2, reportes: 2, coincidencias: 1, entregas: 1, historiales: 1, marcas: 0 });
        const repetida = await pedir('/carga-inicial', 200, { ...comoAdmin, metodo: 'DELETE' });
        assert.equal(repetida.reportes_eliminados, 0);
    });

    await t.test('Vencimiento persistente, limpieza al reiniciar y revocación de permisos', async () => {
        await pedir('/carga-inicial', 200, { ...comoAdmin, metodo: 'POST' });
        await db.query("UPDATE carga_inicial SET fecha_expiracion = now() - interval '1 second'");
        assert.equal((await pedir('/reportes', 200, comoAdmin)).length, 2);
        assert.equal((await pedir('/usuarios', 200, comoAdmin)).length, 2);
        assert.deepEqual((await pedir('/coincidencias?alcance=temporales', 200, comoAdmin)).casos, []);
        await detener();
        await iniciar();
        const limite = Date.now() + 3000;
        let marcas;
        do {
            const { rows } = await db.query('SELECT COUNT(*)::int AS marcas FROM carga_inicial');
            marcas = rows[0].marcas;
            if (marcas) await esperar(30);
        } while (marcas && Date.now() < limite);
        assert.equal(marcas, 0);
        assert.equal((await pedir('/reportes', 200, comoAdmin)).length, 2);
        await db.query("UPDATE usuario SET rol = 'USUARIO' WHERE id_usuario = $1", [admin.id_usuario]);
        await pedir('/carga-inicial', 403, { ...comoAdmin, metodo: 'POST' });
        await db.query('UPDATE usuario SET estado = false WHERE id_usuario = $1', [estudiante.id_usuario]);
        await pedir('/reportes', 401, comoEstudiante);
    });

    await t.test('Registro estudiantil, perfil, reportes propios y seguimiento protegido', async () => {
        await db.query("UPDATE usuario SET rol = 'ADMIN' WHERE id_usuario = $1", [admin.id_usuario]);
        const nuevo = { nombre: ' Lucía ', apellido: 'Vega', correo: 'Lucia@example.net', contrasena };
        await pedir('/auth/registro', 400, { metodo: 'POST', body: { ...nuevo, contrasena: 'x' } });
        const registro = await pedir('/auth/registro', 201, { metodo: 'POST', body: { ...nuevo, rol: 'ADMIN' } });
        const cuenta = { token: registro.token };
        assert.equal(registro.usuario.rol, 'USUARIO');
        assert.equal(registro.usuario.correo, 'lucia@example.net');
        assert.equal(registro.usuario.nombre, 'Lucía');
        assert.ok(!('contrasena' in registro.usuario));
        await pedir('/auth/registro', 409, { metodo: 'POST', body: nuevo });
        await pedir('/auth/perfil', 401);
        await pedir('/usuarios', 403, cuenta);
        await pedir('/carga-inicial', 403, { ...cuenta, metodo: 'POST' });
        const perfil = await pedir('/auth/perfil', 200, cuenta);
        assert.deepEqual(perfil, registro.usuario);
        const editado = await pedir('/auth/perfil', 200, {
            ...cuenta, metodo: 'PATCH',
            body: { nombre: 'Lucía Isabel', apellido: nuevo.apellido, rol: 'ADMIN', id_usuario: admin.id_usuario }
        });
        assert.equal(editado.nombre, 'Lucía Isabel');
        assert.equal(editado.id_usuario, perfil.id_usuario);
        assert.equal(editado.rol, 'USUARIO');

        const datosHallazgo = {
            ...formulario, tipo: 'ENCONTRADO', nombre_objeto: 'Pañuelo', caracteristicas: 'Marca reservada'
        };
        await pedir('/reportes', 400, { ...cuenta, metodo: 'POST', body: { ...datosHallazgo, fecha_ocurrencia: '2026-02-30' } });
        const { reporte } = await pedir('/reportes', 201, {
            ...cuenta, metodo: 'POST', body: { ...datosHallazgo, id_usuario: admin.id_usuario, estado: 'CERRADO' }
        });
        assert.equal(reporte.id_usuario, perfil.id_usuario);
        assert.equal(reporte.estado, 'PUBLICADO');
        const ruta = `/reportes/${reporte.id_reporte}`;
        const listado = await pedir('/reportes/mis-reportes', 200, cuenta);
        assert.deepEqual(listado.map(item => item.id_reporte), [reporte.id_reporte]);
        assert.equal(listado[0].ubicacion, 'Biblioteca');
        const propio = await pedir(ruta, 200, cuenta);
        assert.equal(propio.caracteristicas, datosHallazgo.caracteristicas);
        await pedir(ruta, 200, { ...cuenta, metodo: 'PUT', body: { ...datosHallazgo, color: 'Rojo' } });
        await pedir(`/reportes/${original.id_reporte}`, 403, { ...cuenta, metodo: 'PUT', body: datosHallazgo });
        await pedir(`/reportes/${original.id_reporte}/seguimiento`, 404, cuenta);
        await pedir('/reportes/no-numerico', 404, cuenta);

        await db.query('UPDATE usuario SET estado = true WHERE id_usuario = $1', [estudiante.id_usuario]);
        const ajeno = await pedir(ruta, 200, comoEstudiante);
        assert.equal(ajeno.color, 'Rojo');
        assert.ok(!('id_usuario' in ajeno));
        assert.ok(!('caracteristicas' in ajeno));
        const catalogo = await pedir('/reportes', 200, comoEstudiante);
        assert.ok(!('usuario' in catalogo.find(item => item.id_reporte === reporte.id_reporte)));

        await relacionado(original.id_reporte, reporte.id_reporte);
        for (let intento = 0; intento < 2; intento++) {
            await pedir(ruta + '/estado', 200, {
                ...comoAdmin, metodo: 'PATCH', body: { estado: 'EN_REVISION' }
            });
        }
        await db.query("UPDATE coincidencia SET estado = 'CONFIRMADA' WHERE id_reporte_encontrado = $1", [reporte.id_reporte]);
        const seguimiento = await pedir(ruta + '/seguimiento', 200, cuenta);
        assert.equal(seguimiento.estado, 'EN_REVISION');
        assert.equal(seguimiento.historial.length, 1);
        assert.equal(seguimiento.historial[0].estado_anterior, 'PUBLICADO');
        assert.equal(seguimiento.coincidencias[0].id_reporte, original.id_reporte);
        assert.ok(seguimiento.coincidencias[0].fecha_entrega);
    });

    await t.test('Cruce automático con ubicación, evento y recálculo', async () => {
        const evento = await pedir('/eventos', 201, {
            ...comoAdmin, metodo: 'POST', body: { nombre: 'Feria de integración', fecha_evento: '2026-01-15' }
        });
        const catalogo = await pedir('/eventos', 200);
        assert.equal(catalogo.find(item => item.id_evento === evento.id_evento).fecha_evento, '2026-01-15');
        const datos = {
            ...formulario, nombre_objeto: 'Cámara Lumix', descripcion: 'Cámara digital compacta',
            color: 'Negro', id_evento: evento.id_evento
        };
        const [{ reporte: perdido }, { reporte: encontrado }] = await Promise.all([
            pedir('/reportes', 201, { ...comoEstudiante, metodo: 'POST', body: datos }),
            pedir('/reportes', 201, {
                ...comoAdmin, metodo: 'POST', body: { ...datos, nombre_objeto: 'CAMARA LUMIX', tipo: 'ENCONTRADO' }
            })
        ]);
        const ruta = `/reportes/${perdido.id_reporte}/seguimiento`;
        const editar = `/reportes/${encontrado.id_reporte}`;
        const { coincidencias: cruce } = await pedir(ruta, 200, comoEstudiante);
        assert.equal(cruce.length, 1);
        assert.equal(cruce[0].id_reporte, encontrado.id_reporte);
        assert.equal(cruce[0].estado, 'PENDIENTE');
        assert.equal(cruce[0].nivel, 5);
        assert.deepEqual(cruce[0].criterios, {
            caracteristicas: 'Muy similares', fecha: 'Mismo día', ubicacion: 'Misma ubicación', evento: 'Mismo evento'
        });
        assert.equal('puntaje' in cruce[0], false);
        const filtro = await pedir(`/reportes?pagina=1&q=camara&categoria=1&ubicacion=1&evento=${evento.id_evento}&desde=2026-01-15&hasta=2026-01-15&estado=PUBLICADO`, 200, comoEstudiante);
        assert.deepEqual(filtro.reportes.map(r => r.id_reporte).sort(), [perdido.id_reporte, encontrado.id_reporte].sort());
        assert.equal(filtro.hayMas, false);
        await pedir('/reportes?desde=2026-02-01&hasta=2026-01-01', 400, comoEstudiante);

        await pedir(editar, 200, {
            ...comoAdmin, metodo: 'PUT', body: { ...datos, id_evento: null, tipo: 'ENCONTRADO' }
        });
        const { coincidencias: sinEvento } = await pedir(ruta, 200, comoEstudiante);
        assert.equal(sinEvento.length, 1);
        assert.equal(sinEvento[0].nivel, 4.2);
        assert.equal(sinEvento[0].criterios.evento, 'Falta el evento en al menos un reporte');

        await pedir(`/reportes/${perdido.id_reporte}`, 200, {
            ...comoEstudiante, metodo: 'PUT', body: { ...datos, id_evento: null }
        });
        assert.equal((await pedir(ruta, 200, comoEstudiante)).coincidencias[0].criterios.evento, 'Falta el evento en al menos un reporte');

        await pedir(editar, 200, { ...comoAdmin, metodo: 'PUT', body: datos });
        assert.deepEqual((await pedir(ruta, 200, comoEstudiante)).coincidencias, []);
        await pedir(editar, 200, {
            ...comoAdmin, metodo: 'PUT', body: { ...datos, tipo: 'ENCONTRADO', fecha_ocurrencia: '2026-02-15' }
        });
        assert.deepEqual((await pedir(ruta, 200, comoEstudiante)).coincidencias, []);
    });

    await t.test('Reclamo privado, revisión y entrega única', async () => {
        const datos = { ...formulario, nombre_objeto: 'Paraguas telescópico', color: 'Azul' };
        const { reporte: perdido } = await pedir('/reportes', 201, { ...comoEstudiante, metodo: 'POST', body: datos });
        const { reporte: hallado } = await pedir('/reportes', 201, {
            ...comoAdmin, metodo: 'POST', body: { ...datos, tipo: 'ENCONTRADO' }
        });
        const seguimiento = `/reportes/${perdido.id_reporte}/seguimiento`;
        const { coincidencias: [caso] } = await pedir(seguimiento, 200, comoEstudiante);
        const ruta = `/coincidencias/${caso.id_coincidencia}`;
        const nota = { nota: 'Se verificó la marca en el mango.' };
        const decidir = { ...comoAdmin, metodo: 'PATCH', body: { decision: 'CONFIRMADA', ...nota } };
        const entregar = { ...comoAdmin, metodo: 'POST', body: { entrega_realizada: true, ...nota } };
        await pedir('/coincidencias', 403, comoEstudiante);
        await pedir(ruta + '/revision', 409, decidir);
        await pedir(ruta + '/entrega', 409, entregar);
        await pedir(`/reportes/${perdido.id_reporte}/estado`, 400, {
            ...comoAdmin, metodo: 'PATCH', body: { estado: 'RECUPERADO' }
        });
        await pedir(ruta + '/reclamo', 404, { ...comoAdmin, metodo: 'POST', body: { evidencia: 'Una marca bajo el mango.' } });
        await pedir(ruta + '/reclamo', 201, { ...comoEstudiante, metodo: 'POST', body: { evidencia: 'Dos iniciales bajo el mango.' } });
        const privado = await pedir(seguimiento, 200, comoEstudiante);
        assert.equal(privado.coincidencias[0].reclamo_enviado, true);
        assert.equal(JSON.stringify(privado).includes('Dos iniciales'), false);
        const { casos } = await pedir('/coincidencias?estado=PENDIENTE', 200, comoAdmin);
        assert.equal(casos.find(c => c.id_coincidencia === caso.id_coincidencia).evidencia, 'Dos iniciales bajo el mango.');
        await pedir(ruta + '/revision', 200, decidir);
        await pedir(ruta + '/revision', 409, decidir);
        await pedir(ruta + '/entrega', 201, entregar);
        await pedir(ruta + '/entrega', 409, entregar);
        const final = await pedir(seguimiento, 200, comoEstudiante);
        assert.equal(final.estado, 'RECUPERADO');
        assert.deepEqual(final.historial.map(h => h.estado_nuevo), ['RECUPERADO', 'EN_REVISION']);
        assert.ok(final.coincidencias[0].fecha_entrega);
        assert.equal((await pedir(`/reportes/${hallado.id_reporte}`, 200, comoAdmin)).estado, 'RECUPERADO');
        await pedir('/dashboard', 403, comoEstudiante);
        const panel = await pedir('/dashboard?alcance=originales', 200, comoAdmin);
        assert.ok(panel.indicadores.entregas >= 1);
        assert.ok(panel.indicadores.recuperados >= 1);
        assert.ok(panel.meses.some(mes => mes.entregas >= 1));
        const temporal = await pedir('/dashboard?alcance=temporales', 200, comoAdmin);
        assert.equal(temporal.indicadores.reportes, 0);
        assert.equal(temporal.indicadores.entregas, 0);
    });

    await t.test('Aislamiento de origen y límite de intentos de acceso', async () => {
        const permitido = await fetch(base + '/prueba-db', { headers: { Origin: 'http://127.0.0.1:5173' } });
        assert.equal(permitido.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
        assert.equal(permitido.headers.get('x-content-type-options'), 'nosniff');
        const ajeno = await fetch(base + '/prueba-db', { headers: { Origin: 'https://ajeno.example' } });
        assert.equal(ajeno.status, 403);
        assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
        let respuesta;
        for (let intento = 0; intento < 31; intento++) {
            respuesta = await fetch(base + '/auth/login', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
            });
        }
        assert.equal(respuesta.status, 429);
        assert.ok(Number(respuesta.headers.get('retry-after')) > 0);
    });
});
