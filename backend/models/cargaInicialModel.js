const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const nombres = [
    'Mateo', 'Camila', 'Sebastián', 'Valentina',
    'Nicolás', 'Daniela', 'Alejandro', 'Sofía',
    'Gabriel', 'Isabella'
];

const apellidos = [
    'Andrade', 'Cevallos', 'Morales', 'Herrera',
    'Torres', 'Vargas', 'Mendoza', 'Paredes',
    'Rodríguez', 'Espinosa'
];

const objetos = [
    ['AirPods Pro', 'Blanco', 'Estuche con funda transparente', 'Tecnología'],
    ['Calculadora Casio FX-991', 'Negro', 'Calculadora científica con tapa', 'Tecnología'],
    ['Mochila Nike', 'Negro', 'Mochila con dos compartimentos', 'Accesorios'],
    ['Botella térmica', 'Azul', 'Botella metálica de 750 ml', 'Otros'],
    ['Cargador USB-C', 'Blanco', 'Cargador con cable de un metro', 'Tecnología'],
    ['Billetera de cuero', 'Café', 'Billetera con varios compartimentos', 'Accesorios'],
    ['Carnet universitario', 'Blanco', 'Credencial con fotografía', 'Documentos'],
    ['Chaqueta Adidas', 'Gris', 'Chaqueta deportiva talla M', 'Prendas de vestir'],
    ['Memoria USB Kingston', 'Rojo', 'Memoria USB de 64 GB', 'Tecnología'],
    ['Estuche de lentes', 'Negro', 'Estuche rígido', 'Accesorios'],
    ['Cuaderno universitario', 'Verde', 'Cuaderno de 100 hojas', 'Otros'],
    ['Llaves de vehículo', 'Negro', 'Llavero con dos llaves', 'Accesorios'],
    ['Audífonos JBL', 'Azul', 'Audífonos inalámbricos', 'Tecnología'],
    ['Paraguas plegable', 'Negro', 'Paraguas pequeño con funda', 'Accesorios'],
    ['Sudadera Puma', 'Azul', 'Sudadera con capucha', 'Prendas de vestir'],
    ['Estuche de tela violeta', 'Violeta', 'Cremallera plateada y bordado de estrella naranja', 'Accesorios'],
    ['Libro de cálculo', 'Azul', 'Ejemplar de tapa blanda con una pestaña amarilla', 'Otros'],
    ['Termo de café', 'Gris', 'Tapa de rosca y base de silicona', 'Otros'],
    ['Bufanda tejida', 'Granate', 'Bufanda con flecos cortos', 'Prendas de vestir'],
    ['Tarjeta de transporte', 'Verde', 'Tarjeta en un portadocumentos transparente', 'Documentos'],
    ['Ratón inalámbrico', 'Gris', 'Botón lateral y compartimento USB', 'Tecnología'],
    ['Gorra de lona', 'Beige', 'Hebilla metálica y visera curva', 'Prendas de vestir'],
    ['Agenda semanal', 'Lila', 'Encuadernación en espiral y cinta azul', 'Otros'],
    ['Portaminas metálico', 'Plateado', 'Pinza negra y goma blanca', 'Otros'],
    ['Bolsa deportiva', 'Verde', 'Correa ajustable y bolsillo lateral', 'Accesorios'],
    ['Lentes de lectura', 'Café', 'Montura rectangular en funda de tela', 'Accesorios'],
    ['Carpeta de apuntes', 'Azul', 'Broche elástico y separadores de colores', 'Documentos'],
    ['Adaptador HDMI', 'Gris', 'Adaptador compacto con cable corto', 'Tecnología'],
    ['Sombrero de ala corta', 'Arena', 'Cinta verde alrededor de la copa', 'Prendas de vestir'],
    ['Tableta gráfica', 'Negro', 'Lápiz guardado en el lazo del estuche', 'Tecnología'],
    ['Lonchera térmica', 'Rojo', 'Forro interior gris y asa acolchada', 'Otros'],
    ['Llavero de bicicleta', 'Azul', 'Una llave pequeña y una cinta reflectante', 'Accesorios'],
    ['Pañuelo estampado', 'Verde', 'Borde crema con figuras geométricas', 'Prendas de vestir'],
    ['Portadocumentos', 'Negro', 'Cierre imantado y dos bolsillos interiores', 'Documentos'],
    ['Batería portátil', 'Blanco', 'Puerto doble y luz de carga verde', 'Tecnología']
];

const referencias = [
    'junto a la entrada principal',
    'cerca del pasillo de acceso',
    'en el área de espera',
    'junto a la salida'
];

const normalizar = texto => texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

async function vincularLote(cliente, reportes, administrador) {
    const parejas = reportes.slice(0, 35).map((perdido, i) => ({
        perdido, encontrado: reportes[i + 60],
        estado: i < 21 ? 'CONFIRMADA' : i === 24 ? 'RECHAZADA' : 'PENDIENTE',
        caracteristicas: 38, fecha: i % 2 ? 15 : 20, evento: i % 3 ? 0 : 20,
        entregado: i < 15
    }));
    await cliente.query(`
        WITH datos AS (
            SELECT d.*, greatest(p.fecha_reporte, e.fecha_reporte) AS fecha_revision,
                CASE WHEN p.id_evento IS NOT NULL AND p.id_evento = e.id_evento THEN d.evento ELSE 0 END AS evento_real
            FROM jsonb_to_recordset($1::jsonb) AS d(
                perdido integer, encontrado integer, estado text, caracteristicas integer,
                fecha integer, evento integer, entregado boolean
            ) JOIN reporte p ON p.id_reporte = d.perdido JOIN reporte e ON e.id_reporte = d.encontrado
        ), coincidencias AS (
            INSERT INTO coincidencia (
                id_reporte_perdido, id_reporte_encontrado, puntaje_caracteristicas, puntaje_fecha, puntaje_ubicacion,
                puntaje_evento, puntaje_total, estado, fecha_creacion, revisado_por, fecha_revision, nota_revision
            )
            SELECT perdido, encontrado, caracteristicas, fecha, 20, evento_real, caracteristicas + fecha + 20 + evento_real,
                   estado, fecha_revision, CASE WHEN estado <> 'PENDIENTE' THEN $2::integer END,
                   CASE WHEN estado <> 'PENDIENTE' THEN fecha_revision + interval '4 hours' END,
                   CASE estado WHEN 'CONFIRMADA' THEN 'Se comprobó la descripción del objeto con la persona propietaria.'
                               WHEN 'RECHAZADA' THEN 'El detalle distintivo indicado no coincide con el objeto encontrado.' END
            FROM datos RETURNING id_coincidencia, id_reporte_perdido
        )
        INSERT INTO entrega (id_coincidencia, id_usuario_admin, fecha_entrega, observaciones)
        SELECT c.id_coincidencia, $2, d.fecha_revision + interval '1 day', 'El objeto se retiró en el punto de atención del campus.'
        FROM coincidencias c JOIN datos d ON d.perdido = c.id_reporte_perdido WHERE d.entregado
    `, [JSON.stringify(parejas), administrador]);

    await cliente.query(`
        INSERT INTO historial_estado (id_reporte, id_usuario, estado_anterior, estado_nuevo, fecha_cambio, observacion)
        SELECT r.id_reporte, $2, anterior, nuevo, r.fecha_reporte + demora,
            CASE nuevo WHEN 'PUBLICADO' THEN 'Se registró el reporte en el portal.'
                       WHEN 'EN_REVISION' THEN 'Se revisó la información del reporte.'
                       WHEN 'RECUPERADO' THEN 'Se confirmó la devolución del objeto.'
                       ELSE 'Se archivó el reporte tras el cierre.' END
        FROM reporte r CROSS JOIN LATERAL (VALUES
            (NULL, 'PUBLICADO', interval '0 hours', r.id_reporte = ANY($3::integer[])),
            ('PUBLICADO', 'EN_REVISION', interval '4 hours', r.estado IN ('EN_REVISION', 'RECUPERADO', 'CERRADO')),
            ('EN_REVISION', 'RECUPERADO', interval '1 day', r.estado IN ('RECUPERADO', 'CERRADO')),
            ('RECUPERADO', 'CERRADO', interval '2 days', r.estado = 'CERRADO')
        ) AS movimientos(anterior, nuevo, demora, activo)
        WHERE r.id_reporte = ANY($1::integer[]) AND activo
    `, [reportes, administrador, reportes.slice(0, 5)]);
    return parejas.length;
}

const cargarDatos = async administrador => {
    const cliente = await pool.connect();

    try {
        await cliente.query('BEGIN');

        await cliente.query(
            'SELECT pg_advisory_xact_lock(826401)'
        );

        await cliente.query('SELECT * FROM limpiar_carga_inicial(true)');

        const existente = await cliente.query(
            'SELECT MIN(fecha_expiracion) AS fecha_expiracion FROM carga_inicial'
        );

        if (existente.rows[0].fecha_expiracion) {
            await cliente.query('COMMIT');

            return {
                mensaje: 'Los datos iniciales ya fueron cargados',
                fecha_expiracion: existente.rows[0].fecha_expiracion
            };
        }

        const categorias = (await cliente.query(
            'SELECT * FROM categoria WHERE estado = TRUE ORDER BY id_categoria'
        )).rows;

        const ubicaciones = (await cliente.query(
            'SELECT * FROM ubicacion WHERE estado = TRUE ORDER BY id_ubicacion'
        )).rows;
        const { rows: eventos } = await cliente.query('SELECT id_evento FROM evento WHERE estado ORDER BY id_evento');

        if (!categorias.length || !ubicaciones.length) {
            throw new Error('Se requieren categorías y ubicaciones activas', { cause: 'catalogos' });
        }

        const porNombre = new Map(categorias.map(categoria => [normalizar(categoria.nombre), categoria]));
        for (const nombre of new Set(objetos.map(objeto => objeto[3]))) {
            if (!porNombre.has(normalizar(nombre))) {
                throw new Error('Activa la categoría ' + nombre + ' para cargar los datos.', { cause: 'catalogos' });
            }
        }

        const estudiantes = [];
        for (let i = 0; i < 50; i++) {
            const nombre = nombres[i % nombres.length];
            const apellido = apellidos[Math.floor(i / nombres.length)];

            const direccion = normalizar(`${nombre}.${apellido}`);

            const hash = await bcrypt.hash(
                crypto.randomBytes(32).toString('hex'), 10
            );

            const resultado = await cliente.query(`
                INSERT INTO usuario
                    (nombre, apellido, correo, contrasena, rol, estado, es_temporal)
                SELECT $1, $2, disponible.correo, $4, 'USUARIO', false, true
                FROM (
                    SELECT candidato.correo
                    FROM generate_series(1, 51) AS n
                    CROSS JOIN LATERAL (
                        SELECT $3::text || CASE WHEN n = 1 THEN '' ELSE '.' || n::text END || '@example.com' AS correo
                    ) AS candidato
                    WHERE NOT EXISTS (SELECT 1 FROM usuario u WHERE u.correo = candidato.correo)
                    ORDER BY n LIMIT 1
                ) AS disponible
                RETURNING id_usuario
            `, [nombre, apellido, direccion, hash]);

            const id = resultado.rows[0].id_usuario;
            estudiantes.push(id);
            await cliente.query(`
                INSERT INTO carga_inicial (entidad, id_registro)
                VALUES ('usuario', $1)
            `, [id]);
        }

        const reportes = [];
        for (let i = 0; i < 100; i++) {
            const secuencia = i < 60 ? i : i - 60;
            const objeto = objetos[secuencia % objetos.length];

            const categoria = porNombre.get(normalizar(objeto[3]));

            const ubicacion = ubicaciones[
                secuencia % ubicaciones.length
            ];

            const tipo = i < 60 ? 'PERDIDO' : 'ENCONTRADO';
            const estado = secuencia < 10 ? 'RECUPERADO' : secuencia < 15 ? 'CERRADO'
                : secuencia < (i < 60 ? 28 : 27) ? 'EN_REVISION' : 'PUBLICADO';
            const referencia = referencias[i % referencias.length];
            const hora = `${8 + i % 10}:${i % 2 === 0 ? '15' : '45'}`;
            const descripciones = tipo === 'PERDIDO' ? [
                `Pasé por ${ubicacion.nombre} alrededor de las ${hora} y dejé mi ${objeto[0].toLowerCase()} ${referencia}. Volví después de clase y ya no estaba.`,
                `La última vez que tuve mi ${objeto[0].toLowerCase()} fue en ${ubicacion.nombre}, ${referencia}, cerca de las ${hora}. Pregunté a quienes estaban allí y no lo habían visto.`
            ] : [
                `Encontré este objeto en ${ubicacion.nombre}, ${referencia}, aproximadamente a las ${hora}. Avisé al personal del lugar para que pudieran localizar a su dueño.`,
                `Al pasar por ${ubicacion.nombre} a las ${hora} vi el objeto ${referencia}. Pregunté a las personas cercanas y nadie lo reclamó.`
            ];
            const descripcion = descripciones[i % descripciones.length];

            const fecha = new Date();
            fecha.setUTCDate(fecha.getUTCDate() - 3 - (secuencia * 3 % 85) + (i >= 60 && secuencia % 2 ? 1 : 0));
            const evento = secuencia % 3 === 0 ? eventos[secuencia % eventos.length]?.id_evento : null;

            const resultado = await cliente.query(`
                INSERT INTO reporte (
                    id_usuario,
                    id_categoria,
                    id_ubicacion,
                    tipo,
                    nombre_objeto,
                    descripcion,
                    caracteristicas,
                    color,
                    fecha_ocurrencia,
                    estado, id_evento, fecha_reporte,
                    es_temporal
                )
                VALUES (
                    $1, $2, $3, $4, $5,
                    $6, $7, $8, $9, $10, $11, $9::date + time '12:00', true
                )
                RETURNING id_reporte
            `, [
                estudiantes[i % estudiantes.length],
                categoria.id_categoria,
                ubicacion.id_ubicacion,
                tipo,
                objeto[0],
                descripcion,
                objeto[2],
                objeto[1],
                fecha.toISOString().slice(0, 10), estado, evento ?? null
            ]);
            reportes.push(resultado.rows[0].id_reporte);

            await cliente.query(`
                INSERT INTO carga_inicial (entidad, id_registro)
                VALUES ('reporte', $1)
            `, [resultado.rows[0].id_reporte]);
        }
        const coincidencias = await vincularLote(cliente, reportes, administrador);

        const vencimiento = await cliente.query(`
            UPDATE carga_inicial SET fecha_expiracion = statement_timestamp() + interval '24 hours'
            RETURNING fecha_expiracion
        `);
        await cliente.query('COMMIT');

        return {
            mensaje: 'Datos iniciales cargados correctamente',
            estudiantes: estudiantes.length,
            reportes: reportes.length,
            coincidencias,
            fecha_expiracion: vencimiento.rows[0].fecha_expiracion
        };

    } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
    } finally {
        cliente.release();
    }
};

const limpiarDatos = async (soloVencidos = false) => {
    const { rows: [resultado] } = await pool.query(
        'SELECT * FROM limpiar_carga_inicial($1)', [soloVencidos]
    );
    return {
        mensaje: 'Datos iniciales eliminados correctamente',
        ...resultado
    };
};

module.exports = { cargarDatos, limpiarDatos };
