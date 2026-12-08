# EncuentraU

Plataforma universitaria para reportar, encontrar y recuperar objetos. El proyecto conserva React, Express y PostgreSQL, con Vercel, Render y Neon para el despliegue.

## Fases

| Fase | Estado | Alcance |
| --- | --- | --- |
| 1. Organización | Completada para la versión base | Repositorio, esquema limpio, configuración local y despliegue inicial documentado |
| 2. Carga temporal | Verificada localmente. Publicación pendiente | Aislamiento, expiración, limpieza segura, pruebas locales, tarea programada y publicación autorizada |
| 3. Portal estudiantil | Implementada y verificada localmente | Registro, perfil, navegación por rol, reportes propios, búsqueda y consulta de seguimiento |
| 4. Reportes | Verificada localmente | Filtros combinables, paginación, formularios y edición por propietario |
| 5. Coincidencias | Verificada localmente | Cruce, recálculo, escala del 1 al 5 y revisión administrativa |
| 6. Recuperación | Verificada localmente | Reclamo privado, validación, entrega única, estados e historial |
| 7. Dashboard | Verificada localmente | Indicadores, agrupaciones y filtros de PostgreSQL |
| 8. Diseño visual | Verificada localmente | Navegación administrativa y portal estudiantil adaptables |
| 9. Seguridad y entrega | Verificación local completada | Pruebas, documentación y paquete local. Publicación y video pendientes |

## Auditoría inicial del 26 de noviembre de 2026

- [x] Revisar estructura, historial, cambios existentes, configuración, modelos, controladores, rutas, frontend y migración inicial. La base de Git es `8623fad` y el árbol contenía cambios locales de la carga temporal.
- [x] Verificar que `.env` y `database/data.sql` están ignorados y no aparecen en el historial local consultado.
- [x] Ejecutar comprobación de sintaxis del backend, compilación y lint del frontend. El lint inicial reportó ocho advertencias y cero errores.
- [x] Comprobar que los puertos locales habituales no tenían servicios escuchando durante la auditoría. Se usará un PostgreSQL aislado con datos ficticios para las pruebas.
- [x] Verificar los permisos de ambos roles y el ciclo completo con PostgreSQL 18.6.
- [x] Preparar las migraciones y documentar el orden de despliegue.
- [ ] Con autorización, probar en una rama aislada de Neon, aplicar las migraciones pendientes en producción, subir a GitHub y desplegar en Render y Vercel.
- [ ] Configurar una tarea independiente que retire lotes vencidos durante la suspensión de Render y verificar su ejecución con el entorno publicado.
- [ ] Verificar en internet ambos roles y los botones.

## Hallazgos y decisiones de la Fase 2

- El generador original hacía DDL durante una petición, no almacenaba vencimientos y dependía de que no hubiera relaciones al borrar.
- Los estudiantes temporales aparecían en Usuarios para administradores, pero el gestor permitía activarlos, cambiarles la contraseña o promoverlos. Los permisos de sesión dependían del rol del JWT al emitirse.
- PostgreSQL guarda el vencimiento y la API oculta los registros después de 24 horas. El servidor retira los vencidos al iniciar y cada minuto mientras sigue activo. Si se suspende, el borrado físico se reanuda con el próximo arranque o con una tarea externa que ejecute la función SQL.
- Se conserva la demostración desde Reportes y Usuarios. Las pruebas y la demostración con acceso de terceros pueden usar una base independiente con el mismo código. Así se reduce el riesgo de mezclar datos mientras se conserva la experiencia.
- Para la retirada independiente, Neon documenta disparadores programados que funcionan con cómputo suspendido, sujetos a disponibilidad en la cuenta. Render Cron es facturable y requiere autorización de gasto. [Programación en Neon](https://neon.com/docs/compute/functions/triggers/schedule) · [Cron Jobs en Render](https://render.com/docs/cronjobs)

## Archivos y pruebas de la Fase 2

- `database/schema.sql` y `database/migrations/001_carga_inicial.sql`–`002_expiracion_carga_inicial.sql` instalan las marcas, el vencimiento y las restricciones de aislamiento. La limpieza borra coincidencias, entregas e historial del lote en una sola transacción.
- `backend/app.js`, las rutas, los controladores, los modelos de carga, reportes y usuarios, y `backend/middleware/authMiddleware.js` aplican los permisos actuales de cada cuenta. Las cuentas ficticias se excluyen del inicio de sesión y de las operaciones sobre usuarios.
- `frontend/src/pages/Reportes.jsx`, `Reportes.css` y `Usuarios.jsx` conservan los botones, muestran el vencimiento e identifican registros temporales.
- `backend/tests/cargaInicial.test.js` verificó cinco casos en una base aislada, incluida la suite principal. El listado sin token devolvió 401. La carga, limpieza, gestión de usuarios y cambio de estado con un estudiante devolvieron 403. El detalle y edición de un reporte temporal con un estudiante devolvieron 404. También se verificaron el acceso administrativo, una sola carga concurrente de 50 estudiantes y 100 reportes, la limpieza idempotente, el rechazo de relaciones mixtas, la revocación por cambio de rol o desactivación y la retirada tras reiniciar la API.
- Se restauró el esquema anterior y se verificó que la migración 002 reconocía un lote de más de 24 horas, lo retiraba y conservaba el usuario y reporte originales ficticios.
- Los primeros intentos de integración encontraron restricciones de red local y falta de espacio para otro clúster. Se completaron las pruebas reutilizando solo un PostgreSQL aislado. Se volvió a compilar el frontend y a revisar la sintaxis. El lint conserva ocho advertencias preexistentes.

## Despliegue

Los enlaces públicos de Vercel y Render respondieron HTTP 200 el 26 de noviembre. Esta comprobación corresponde a los servicios actuales. La consola de Neon solicita iniciar sesión. La migración y publicación de la Fase 2 siguen pendientes. El backend de esta fase requiere ejecutar primero la 002 en su base de datos, por lo que el commit local se conserva mientras se habilita el acceso a Neon.

## Avance para la entrega del 26 de noviembre

- [x] Preparar `backend/scripts/iniciarEncuentraU.js` para lanzar la aplicación con un PostgreSQL descartable, un administrador ficticio y un reporte de referencia.
- [x] Recorrer la interfaz real en el navegador. Se verificó el paso de 1 a 101 reportes, 100 etiquetas de dato temporal, 50 cuentas temporales, el vencimiento visible y la vuelta a 1 reporte tras limpiar.
- [x] Documentar en el README cómo repetir la demostración.
- [ ] Completar la publicación cuando esté disponible el acceso a Neon. La versión local de la Fase 2 sigue siendo la demostración principal para la entrega.

## Fase 3. Portal estudiantil

- [x] Registro por correo, sin dominio obligatorio y con rol `USUARIO` asignado por el servidor. El inicio de sesión conserva el panel administrativo y dirige a estudiantes a su portal.
- [x] Inicio estudiantil, perfil editable, reportes de pérdida y hallazgo, listado de reportes propios y búsqueda por nombre y tipo.
- [x] Detalle y edición por propietario. Los datos identificativos del propietario y las características privadas se excluyen del catálogo y del detalle de reportes ajenos.
- [x] Seguimiento por reporte propio. Registra cambios de estado administrativos y consulta coincidencias y entregas existentes. Los historiales previos se preservan.
- [x] Verificar en PostgreSQL el registro, el perfil, el aislamiento de datos, los permisos, el historial y la consulta de una coincidencia confirmada de prueba. Pasaron las seis pruebas de la suite ampliada, incluidas las comprobaciones de la Fase 2.
- [x] Verificar en un navegador el registro, la publicación de un hallazgo, su seguimiento, la búsqueda y la actualización del perfil. El inicio se apiló correctamente a 390 píxeles, sin desplazamiento horizontal.
- [x] Agregar cuatro ejemplos de búsqueda en la demo estudiantil y comprobar su visibilidad con una sesión `USUARIO`. El lanzador ofrece la variante `--portal` y el panel administrativo indica que su lote temporal solo se muestra a administración.
- [x] Ampliar las descripciones ficticias con referencias y horas aproximadas, y orientar la escritura de reportes. Simplificar y verificar los accesos de demostración en las dos bases locales aisladas.
- [x] Validación de propiedad y flujo de entrega verificados con ambas cuentas.
- [ ] Revisar la exposición del registro público antes de habilitarlo en producción, en particular verificación de correo y límites de solicitudes.

## Fases 4 y 5. Catálogos y cruce inicial

- [x] Recuperar los nombres de ubicaciones y eventos activos del catálogo local para la demo, corrigiendo texto dañado y excluyendo registros de prueba. Las demos existentes conservaron **Auditorio** y ahora tienen 17 ubicaciones activas y 7 eventos. El lanzador nuevo parte de 16 ubicaciones y 7 eventos.
- [x] Mostrar fechas de eventos en el formulario y añadir filtros combinables por tipo, ubicación y evento en **Buscar objetos**.
- [x] Generar sugerencias entre reportes originales activos de tipo opuesto con coincidencia de texto y una diferencia de hasta siete días. Se preservan los pesos de 40, 20, 20 y 20, con umbral inicial 65. El cruce se recalcula con cada escritura y mantiene las coincidencias revisadas.
- [x] Verificar siete pruebas de integración en PostgreSQL, incluido el cruce de publicaciones simultáneas, el recálculo sin evento y el descarte de reportes del mismo tipo o con fechas alejadas. Verificar en navegador los filtros combinados y una coincidencia de 98 puntos que comparte ubicación y evento.
- [x] Agregar a la demo visible tres pares de reportes para comparar un caso de 80 puntos, otro de 68 y uno por debajo del umbral de 65. Se verificó el desglose y que preparar los casos dos veces conserva el resultado sin duplicar reportes.
- [x] Incorporar revisión administrativa de coincidencias, confirmación, rechazo y registro de entrega.

## Cierre de implementación local · 8 de diciembre de 2026

- [x] Ajustar el alcance por indicación del usuario. Los reportes usan texto y filtros. El nivel visible de coincidencia va del 1 al 5 y explica sus criterios en texto. El umbral inicial es 3,6.
- [x] Separar originales y temporales en el panel. El lote incluye 50 estudiantes ficticios, 100 reportes, 25 coincidencias, 15 entregas y 100 movimientos.
- [x] Probar en navegador la escala, los filtros combinados, el reclamo privado, la confirmación y una entrega registrada. Verificar el panel a ancho móvil.
- [x] Añadir límites de intentos, CORS por origen, validación de configuración JWT y documentación del modelo y la API.
- [ ] Aplicar las migraciones pendientes y publicar en servicios externos con autorización. La tarea de vencimiento está preparada como comando independiente para configurar en ese entorno.
- [ ] Grabar el video de presentación.
