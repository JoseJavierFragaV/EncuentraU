# Arquitectura de EncuentraU

React presenta dos flujos según el rol. Express valida el JWT y el estado de la cuenta en PostgreSQL antes de servir reportes o ejecutar acciones administrativas.

```mermaid
flowchart LR
    Estudiante --> Portal["React · Portal estudiantil"]
    Administración --> Panel["React · Panel administrativo"]
    Portal --> API["Express · API REST"]
    Panel --> API
    API --> Cruce["Cruce de reportes"]
    API --> Recuperacion["Revisión y recuperación"]
    API --> PG[("PostgreSQL")]
    Cruce --> PG
    Recuperacion --> PG
```

## Datos y relaciones

```mermaid
erDiagram
    USUARIO ||--o{ REPORTE : publica
    CATEGORIA ||--o{ REPORTE : clasifica
    UBICACION ||--o{ REPORTE : localiza
    EVENTO o|--o{ REPORTE : contextualiza
    REPORTE ||--o{ COINCIDENCIA : perdido
    REPORTE ||--o{ COINCIDENCIA : encontrado
    COINCIDENCIA ||--o| RECLAMO : recibe
    USUARIO ||--o{ RECLAMO : presenta
    COINCIDENCIA ||--o| ENTREGA : concluye
    USUARIO ||--o{ ENTREGA : registra
    REPORTE ||--o{ HISTORIAL_ESTADO : registra
```

Cada par de reportes tiene una coincidencia única. El reclamo pertenece a la persona que publicó el reporte perdido y su evidencia solo aparece en la revisión administrativa. Las entregas son únicas por coincidencia. Una transacción registra la entrega y actualiza ambos reportes e historiales.

Los lotes temporales se marcan con `carga_inicial` y tienen fecha de vencimiento. Los indicadores administrativos permiten consultarlos por separado. La recuperación real usa reportes originales.

## Casos de uso

| Perfil | Acciones |
| --- | --- |
| Estudiante | Registrarse, iniciar sesión, editar el perfil, buscar, reportar, consultar coincidencias y enviar evidencia de propiedad. |
| Administración | Mantener catálogos y usuarios, revisar coincidencias, confirmar o rechazar, documentar entregas, cerrar reportes, consultar métricas y manejar lotes temporales. |

El motor compara reportes activos de tipo contrario dentro de siete días. Ordena candidatos por características, fecha, ubicación y evento. El valor visible se expresa del 1 al 5 con un decimal cuando hace falta. El umbral predeterminado es 3,6. Los registros anteriores conservan la misma prioridad al mostrarse en la nueva escala.

## API principal

Todas las operaciones protegidas reciben `Authorization: Bearer <token>`.

| Método y ruta | Acceso y función |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/registro` | Acceso y creación de una cuenta estudiantil. |
| `GET /api/auth/perfil`, `PATCH /api/auth/perfil` | Consulta y ajuste del perfil autenticado. |
| `GET /api/reportes` | Catálogo. Con filtros o `pagina`, devuelve hasta 12 reportes y el indicador `hayMas`. |
| `GET /api/reportes/mis-reportes`, `GET /api/reportes/:id` | Reportes propios y detalle visible. |
| `POST /api/reportes`, `PUT /api/reportes/:id` | Alta y edición por propietario o administrador. |
| `GET /api/reportes/:id/seguimiento` | Historial y coincidencias de un reporte propio. |
| `PATCH /api/reportes/:id/estado` | Cambios manuales de estado por administración. |
| `POST /api/coincidencias/:id/reclamo` | El propietario del reporte perdido envía el campo `evidencia`. |
| `GET /api/coincidencias` | Administración. Admite `estado`, `pagina` y `alcance` (`todos`, `originales`, `temporales`). Los casos temporales se muestran hasta que vence el lote. |
| `PATCH /api/coincidencias/:id/revision` | Administración. Recibe `decision` y `nota`. |
| `POST /api/coincidencias/:id/entrega` | Administración. Recibe `nota` y `entrega_realizada: true`. |
| `GET /api/dashboard` | Administración. Admite `desde`, `hasta` y `alcance`. |
| `POST /api/carga-inicial`, `DELETE /api/carga-inicial` | Administración. Creación o retirada del lote temporal. |

Los filtros de catálogo son `q`, `tipo`, `estado`, `categoria`, `ubicacion`, `evento`, `desde`, `hasta` y `pagina`. Los catálogos se consultan en `/api/categorias`, `/api/ubicaciones` y `/api/eventos`.
