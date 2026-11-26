const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const nombres = [
    'Mateo', 'Camila', 'Sebastian', 'Valentina',
    'Nicolas', 'Daniela', 'Alejandro', 'Sofia',
    'Gabriel', 'Isabella'
];

const apellidos = [
    'Andrade', 'Cevallos', 'Morales', 'Herrera',
    'Torres', 'Vargas', 'Mendoza', 'Paredes',
    'Rodriguez', 'Espinosa'
];

const objetos = [
    ['AirPods Pro', 'Blanco', 'Estuche con funda transparente', 'Tecnología'],
    ['Calculadora Casio FX-991', 'Negro', 'Calculadora científica con tapa', 'Tecnología'],
    ['Mochila Nike', 'Negro', 'Mochila con dos compartimentos', 'Accesorios'],
    ['Botella térmica', 'Azul', 'Botella metálica de 750 ml', 'Otros'],
    ['Cargador USB-C', 'Blanco', 'Cargador con cable de un metro', 'Tecnología'],
    ['Billetera de cuero', 'Cafe', 'Billetera con varios compartimentos', 'Accesorios'],
    ['Carnet universitario', 'Blanco', 'Credencial con fotografía', 'Documentos'],
    ['Chaqueta Adidas', 'Gris', 'Chaqueta deportiva talla M', 'Prendas de vestir'],
    ['Memoria USB Kingston', 'Rojo', 'Memoria USB de 64 GB', 'Tecnología'],
    ['Estuche de lentes', 'Negro', 'Estuche rígido', 'Accesorios'],
    ['Cuaderno universitario', 'Verde', 'Cuaderno de 100 hojas', 'Otros'],
    ['Llaves de vehículo', 'Negro', 'Llavero con dos llaves', 'Accesorios'],
    ['Audífonos JBL', 'Azul', 'Audífonos inalámbricos', 'Tecnología'],
    ['Paraguas plegable', 'Negro', 'Paraguas pequeño con funda', 'Accesorios'],
    ['Sudadera Puma', 'Azul', 'Sudadera con capucha', 'Prendas de vestir']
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

const cargarDatos = async () => {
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
        const lote = crypto.randomUUID();

        for (let i = 0; i < 50; i++) {
            const nombre = nombres[i % nombres.length];
            const apellido = apellidos[Math.floor(i / nombres.length)];

            const correo = normalizar(
                `${nombre}.${apellido}+${lote}@example.com`
            );

            const hash = await bcrypt.hash(
                crypto.randomBytes(32).toString('hex'), 10
            );

            const resultado = await cliente.query(`
                INSERT INTO usuario
                    (nombre, apellido, correo, contrasena, rol, estado, es_temporal)
                VALUES ($1, $2, $3, $4, 'USUARIO', false, true)
                RETURNING id_usuario
            `, [nombre, apellido, correo, hash]);

            const id = resultado.rows[0].id_usuario;
            estudiantes.push(id);
            await cliente.query(`
                INSERT INTO carga_inicial (entidad, id_registro)
                VALUES ('usuario', $1)
            `, [id]);
        }

        for (let i = 0; i < 100; i++) {
            const objeto = objetos[i % objetos.length];

            const categoria = porNombre.get(normalizar(objeto[3]));

            const ubicacion = ubicaciones[
                Math.floor(i / objetos.length) % ubicaciones.length
            ];

            const tipo = i < 60 ? 'PERDIDO' : 'ENCONTRADO';
            const referencia = referencias[i % referencias.length];
            const hora = `${8 + i % 10}:${i % 2 === 0 ? '15' : '45'}`;
            const descripcion = tipo === 'PERDIDO'
                ? `Vi el objeto por última vez en ${ubicacion.nombre}, ${referencia}, alrededor de las ${hora}. Volví al mismo punto más tarde y ya no estaba.`
                : `Encontré el objeto en ${ubicacion.nombre}, ${referencia}, alrededor de las ${hora}. Lo recogí al ver que llevaba un rato en el lugar sin que nadie lo reclamara.`;

            const fecha = new Date();
            fecha.setDate(fecha.getDate() - (i % 30));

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
                    estado,
                    es_temporal
                )
                VALUES (
                    $1, $2, $3, $4, $5,
                    $6, $7, $8, $9, 'PUBLICADO', true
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
                fecha.toISOString().slice(0, 10)
            ]);

            await cliente.query(`
                INSERT INTO carga_inicial (entidad, id_registro)
                VALUES ('reporte', $1)
            `, [resultado.rows[0].id_reporte]);
        }

        const vencimiento = await cliente.query(`
            UPDATE carga_inicial SET fecha_expiracion = statement_timestamp() + interval '24 hours'
            RETURNING fecha_expiracion
        `);
        await cliente.query('COMMIT');

        return {
            mensaje: 'Datos iniciales cargados correctamente',
            estudiantes: estudiantes.length,
            reportes: 100,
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
