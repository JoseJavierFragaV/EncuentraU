# EncuentraU – Sistema Web de Objetos Perdidos y Encontrados

## Descripción del proyecto

**EncuentraU** es una aplicación web desarrollada para facilitar la gestión de objetos perdidos y encontrados dentro de un entorno universitario. Su objetivo es centralizar la información y permitir administrar los diferentes registros mediante una interfaz sencilla e intuitiva.

El sistema permite gestionar usuarios, categorías, ubicaciones, eventos y reportes, incorporando autenticación y control de acceso para proteger las funcionalidades administrativas.

## Enlaces del proyecto

| Recurso | Enlace |
|---|---|
| Aplicación web | https://encuentra-u.vercel.app |
| Backend / API | https://encuentrau-w6un.onrender.com |
| Video de presentación | https://youtu.be/R2qpEWcxmOc |
| Repositorio GitHub | https://github.com/JoseJavierFragaV/EncuentraU |

## Tecnologías utilizadas

### Frontend
- React
- Vite
- JavaScript
- CSS

### Backend
- Node.js
- Express
- JavaScript
- API REST

### Base de datos
- PostgreSQL
- Neon

### Seguridad
- bcryptjs para el cifrado mediante hash de contraseñas.
- JSON Web Tokens (JWT) para la autenticación.
- Middleware para proteger rutas y controlar el acceso a las funcionalidades privadas.

### Servicios de despliegue
- Vercel: despliegue del frontend.
- Render: despliegue del backend.
- Neon: alojamiento de la base de datos PostgreSQL.

## Arquitectura del proyecto

El backend utiliza el patrón de arquitectura **MVC (Modelo-Vista-Controlador)**, que permite separar las responsabilidades y organizar el código.

- **Modelo:** gestiona los datos y las operaciones relacionadas con PostgreSQL.
- **Vista:** corresponde a la interfaz desarrollada con React.
- **Controlador:** procesa las solicitudes y ejecuta la lógica correspondiente.
- **Rutas:** organizan los endpoints y dirigen las solicitudes hacia los controladores.

Esta estructura facilita el mantenimiento y la organización de la aplicación.

## Funcionalidades principales

El sistema cuenta con las siguientes funcionalidades:

1. **Inicio de sesión:** permite ingresar mediante credenciales registradas.
2. **Autenticación:** valida las credenciales y utiliza tokens JWT.
3. **Protección de rutas:** restringe el acceso a las funcionalidades administrativas cuando no existe una sesión autenticada.
4. **Gestión de categorías:** permite crear, consultar, actualizar y eliminar o desactivar registros.
5. **Gestión de ubicaciones:** permite administrar los lugares registrados.
6. **Gestión de eventos:** permite administrar la información de los eventos.
7. **Gestión de usuarios:** permite administrar los usuarios del sistema.
8. **Gestión de reportes:** permite consultar y administrar los reportes registrados.

## Operaciones CRUD

Los módulos administrativos implementan las operaciones CRUD:

| Operación | Descripción |
|---|---|
| Create | Crear nuevos registros. |
| Read | Consultar y visualizar registros. |
| Update | Modificar información existente. |
| Delete | Eliminar o desactivar registros, según el módulo. |

## Estructura general

El proyecto se encuentra organizado en dos componentes principales:

- **frontend:** contiene la aplicación React, sus componentes, páginas, estilos y servicios de conexión con el backend.
- **backend:** contiene el servidor Node.js, las rutas, controladores, modelos, configuración de la base de datos y mecanismos de autenticación.

También se incluye la carpeta de base de datos con los archivos correspondientes al esquema del proyecto.

## Instalación y ejecución local

### Requisitos previos

- Node.js
- PostgreSQL
- Git

Para una base nueva, ejecuta `psql -v ON_ERROR_STOP=1 -d encuentrau -f database/schema.sql` desde la raíz. El esquema incluye las migraciones de la carga temporal.

Para una base existente, aplica los archivos pendientes de `database/migrations` en orden. Si la tabla `carga_inicial` ya existe, la migración 001 es compatible con esa instalación. Aplica la 002 una sola vez antes de desplegar el backend que consulta los vencimientos. Haz una copia y valida primero en una base aislada. La 002 se revierte por completo si detecta relaciones previas entre registros originales y temporales que requieren revisión.

### 1. Clonar el repositorio

```bash
git clone https://github.com/JoseJavierFragaV/EncuentraU.git
cd EncuentraU
```

### 2. Configurar el backend

```bash
cd backend
npm install
```

Configurar las variables de entorno necesarias en un archivo `.env`, utilizando las credenciales de la base de datos y una clave JWT propia.

Ejemplo de las variables requeridas:

```env
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=encuentrau
DB_USER=postgres
DB_PASSWORD=tu_contraseña
DB_SSL=false
JWT_SECRET=tu_clave_secreta
JWT_EXPIRES_IN=1d
```

Ejecutar el backend:

```bash
node app.js
```

### 3. Configurar el frontend

Desde otra terminal:

```bash
cd frontend
npm install
```

Crear el archivo `.env` con la dirección del backend:

```env
VITE_API_URL=http://localhost:3000/api
```

Ejecutar el frontend:

```bash
npm run dev
```

La aplicación estará disponible en la dirección local indicada por Vite, normalmente:

```text
http://localhost:5173
```

## Despliegue

La aplicación se encuentra desplegada y disponible públicamente.

- **Frontend:** Vercel.
- **Backend:** Render.
- **Base de datos:** Neon PostgreSQL.

La conexión entre estos servicios permite utilizar la aplicación desde internet sin necesidad de ejecutar los componentes localmente.

### Carga temporal de datos

En el panel administrativo, **Cargar datos** crea 50 estudiantes ficticios, 100 reportes y 35 coincidencias. Desde **Ver coincidencias**, el filtro **Origen** permite mostrar los casos temporales. Estos casos se pueden consultar y no admiten revisión ni entrega. **Limpiar datos** elimina ese lote y sus relaciones temporales. Se requiere una ubicación activa y las categorías activas Tecnología, Documentos, Accesorios, Prendas de vestir y Otros.

PostgreSQL guarda el vencimiento del lote. A las 24 horas, la API deja de mostrar esos registros incluso a administradores. El backend intenta retirarlos al iniciar y cada minuto mientras está activo. Si Render se suspende, el próximo arranque retira los vencidos. La función `SELECT * FROM public.limpiar_carga_inicial(true);` permite programar esa retirada sin depender del servidor web.

En producción, GitHub Actions consulta `/api/mantenimiento/limpieza` al minuto 17 de cada hora. La solicitud reactiva Render si estaba suspendido. El backend comprueba que el proceso de limpieza se haya completado en los últimos dos minutos. Si Render está fuera de servicio, la comprobación falla y queda registrada en GitHub Actions. [Historial de la tarea](https://github.com/JoseJavierFragaV/EncuentraU/actions/workflows/limpieza-temporales.yml)

Para la prueba de integración, usa un clúster PostgreSQL separado en un puerto local distinto de 5432, una base de datos vacía con nombre `encuentrau_fase2_<identificador>` y el esquema instalado. Desde la raíz, ejecuta `node backend/tests/cargaInicial.test.js <puerto> <base>`. La prueba crea sus propios usuarios ficticios, inicia la API en un puerto asignado automáticamente y la detiene al finalizar.

#### Iniciar EncuentraU en Windows

Con las dependencias instaladas en `backend` y `frontend`, ejecuta `node backend/scripts/iniciarEncuentraU.js` desde la raíz. Si PostgreSQL está instalado en otra carpeta, pasa la ruta de su directorio `bin` como argumento. El lanzador crea una base descartable y muestra en la terminal la URL y el acceso ficticio de esa sesión. Todos los servicios escuchan en el equipo local. Usa **Ctrl+C** para detenerlos.

En **Reportes**, comprueba que se muestra **Mochila de referencia**. Pulsa **Cargar datos** para ver los 101 reportes y la fecha de vencimiento. En **Usuarios**, las 50 cuentas generadas aparecen como temporales. Regresa a **Reportes** y pulsa **Limpiar datos** para comprobar que queda el reporte de referencia.

Para probar la búsqueda estudiantil, ejecuta `node backend/scripts/iniciarEncuentraU.js --portal`. Esta variante incluye la cuenta estudiantil `alumno@encuentrau.ec`, ubicaciones y eventos de ejemplo, y una coincidencia de **Calculadora científica** vinculada a **Feria universitaria** en **Biblioteca**. Abre **Mis reportes**, selecciona la calculadora y despliega **Ver desglose**. El acceso administrativo de ambas variantes es `admin@encuentrau.ec`. La terminal muestra la clave local. El lote de **Cargar datos** sigue reservado a administración.

### Portal estudiantil

Desde la pantalla de acceso, pulsa **Crear cuenta estudiantil**. El portal permite publicar reportes de pérdida o hallazgo, buscar por nombre, tipo, ubicación y evento, consultar y editar reportes propios y actualizar el nombre del perfil. En el detalle de un reporte propio aparecen los cambios de estado y las coincidencias registradas. Los demás estudiantes pueden ver la descripción pública del objeto, mientras que las características privadas quedan disponibles para el propietario y la administración.

### Coincidencias automáticas

Al crear, editar o cambiar el estado de un reporte, EncuentraU revisa los reportes originales activos del tipo opuesto cuya fecha esté a un máximo de siete días. Compara características, fecha, ubicación y evento. La sugerencia se muestra en una escala del **1 al 5** y el desglose explica cada criterio en texto. El mínimo predeterminado es **3,6 de 5**, configurable con `COINCIDENCIA_NIVEL_MINIMO`.

La ubicación se compara por su identificador. Cuando falta el evento en cualquiera de los reportes, el motor omite esa coincidencia de contexto. Las sugerencias se registran como pendientes y el recálculo conserva las que ya fueron revisadas. Los reportes existentes se cruzan al editarse o ser candidatos de un nuevo reporte.

#### Casos para la presentación

En el portal local, **Mis reportes** incluye estos casos. Abre cada reporte y despliega **Ver desglose** cuando aparezca una sugerencia.

| Objeto | Resultado | Qué cambia |
| --- | --- | --- |
| Calculadora científica | 4,9 de 5 | Coinciden día, lugar y evento. |
| Gorra granate | 4,2 de 5 | Coinciden día y lugar, sin evento registrado. |
| Agenda universitaria | 3,7 de 5 | Hay tres días de diferencia. |
| Llavero metálico | Sin sugerencia | Los lugares son distintos y falta el evento. |

Para preparar otro caso, publica un **Perdido** y un **Encontrado** con un nombre similar y fechas cercanas. Abre uno desde **Mis reportes**. Cambia una sola condición, por ejemplo la ubicación, para ver cuánto cambia el puntaje de la sugerencia pendiente.

### Recuperación y entrega

1. Como estudiante, abre la calculadora en **Mis reportes** y pulsa **Solicitar la recuperación**. Envía una característica verificable.
2. Entra como administrador y abre **Coincidencias**. Compara los dos reportes y la solicitud privada. Registra el motivo de la decisión al confirmar o rechazar.
3. En **Confirmadas**, registra la entrega una vez realizada físicamente. Los dos reportes quedan recuperados y aparece el movimiento en el historial.
4. En **Reportes**, el personal administrativo puede marcar los reportes recuperados como cerrados.

En **Inicio** del panel administrativo puedes filtrar actividad y recuperación por período y por origen de los registros. En **Buscar objetos** puedes combinar nombre, tipo, categoría, ubicación, evento, estado y fechas.

### Pruebas y preparación para publicar

Ejecuta `npm --prefix backend test` y `npm --prefix frontend run build`. Para la integración, instala `database/schema.sql` en una base de prueba vacía y ejecuta `npm --prefix backend run test:integracion -- <puerto> <base>`. La base debe ser local, usar un puerto de prueba distinto de 5432 y tener nombre con prefijo `encuentrau_fase2_`.

Usa los archivos `.env.example` como referencia. En Render, configura `NODE_ENV=production`, un `JWT_SECRET` aleatorio de al menos 32 caracteres, `CORS_ORIGINS` con el origen exacto del frontend y los datos de conexión de Neon. Configura `TRUST_PROXY_HOPS` solo después de verificar la topología de proxies de ese servicio. En Vercel, apunta `VITE_API_URL` a la API pública. Aplica las migraciones pendientes en orden en una copia aislada antes de ejecutarlas en producción.

Para una tarea externa de limpieza, ejecuta `npm --prefix backend run limpiar:vencidos` con la configuración de la base correspondiente. También puedes invocar la función PostgreSQL `public.limpiar_carga_inicial(true)`.

Consulta [Arquitectura y API](docs/Arquitectura.md) para el modelo de datos y los endpoints.

## Autor

**José Javier Fraga**

Proyecto académico desarrollado como parte de la asignatura de desarrollo web, aplicando los conocimientos de arquitectura MVC, operaciones CRUD, autenticación, conexión a bases de datos y despliegue de aplicaciones web.

## Video de presentación

En el siguiente enlace se presenta el funcionamiento general de EncuentraU, incluyendo el inicio de sesión, los módulos administrativos, las operaciones CRUD, la seguridad y el despliegue del sistema.

[Ver video de presentación de EncuentraU](https://youtu.be/R2qpEWcxmOc)
