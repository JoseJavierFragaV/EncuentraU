BEGIN;

CREATE TABLE IF NOT EXISTS public.carga_inicial (
    entidad VARCHAR(30) NOT NULL,
    id_registro INTEGER NOT NULL,
    fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (entidad, id_registro)
);

CREATE INDEX IF NOT EXISTS idx_carga_inicial_fecha
ON public.carga_inicial (fecha_creacion);

COMMIT;
