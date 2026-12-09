BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.coincidencia'::regclass AND conname = 'uq_coincidencia'
    ) THEN
        ALTER TABLE public.coincidencia
            ADD CONSTRAINT uq_coincidencia UNIQUE (id_reporte_perdido, id_reporte_encontrado);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.entrega'::regclass AND conname = 'entrega_id_coincidencia_key'
    ) THEN
        ALTER TABLE public.entrega
            ADD CONSTRAINT entrega_id_coincidencia_key UNIQUE (id_coincidencia);
    END IF;
END;
$$;

COMMIT;
