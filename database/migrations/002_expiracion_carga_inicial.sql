BEGIN;

SELECT pg_advisory_xact_lock(826401);

ALTER TABLE public.carga_inicial ADD COLUMN fecha_expiracion timestamptz;
UPDATE public.carga_inicial
SET fecha_expiracion = (
    SELECT COALESCE(MIN(fecha_creacion), LOCALTIMESTAMP)
    FROM public.carga_inicial
) + interval '24 hours';
ALTER TABLE public.carga_inicial
    ALTER COLUMN fecha_expiracion SET DEFAULT (CURRENT_TIMESTAMP + interval '24 hours'),
    ALTER COLUMN fecha_expiracion SET NOT NULL;
CREATE INDEX idx_carga_inicial_expiracion ON public.carga_inicial (fecha_expiracion);

ALTER TABLE public.usuario ADD COLUMN es_temporal boolean NOT NULL DEFAULT false;
ALTER TABLE public.reporte ADD COLUMN es_temporal boolean NOT NULL DEFAULT false;

UPDATE public.usuario u
SET es_temporal = true, estado = false
FROM public.carga_inicial ci
WHERE ci.entidad = 'usuario' AND ci.id_registro = u.id_usuario;

UPDATE public.reporte r
SET es_temporal = true
FROM public.carga_inicial ci
WHERE ci.entidad = 'reporte' AND ci.id_registro = r.id_reporte;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.reporte r JOIN public.usuario u USING (id_usuario)
        WHERE r.es_temporal <> u.es_temporal
    ) OR EXISTS (
        SELECT 1 FROM public.coincidencia c
        JOIN public.reporte p ON p.id_reporte = c.id_reporte_perdido
        JOIN public.reporte e ON e.id_reporte = c.id_reporte_encontrado
        WHERE p.es_temporal <> e.es_temporal
    ) OR EXISTS (
        SELECT 1 FROM public.historial_estado h
        JOIN public.usuario u USING (id_usuario)
        JOIN public.reporte r USING (id_reporte)
        WHERE u.es_temporal AND NOT r.es_temporal
    ) OR EXISTS (
        SELECT 1 FROM public.entrega e JOIN public.usuario u ON u.id_usuario = e.id_usuario_admin
        WHERE u.es_temporal
    ) THEN
        RAISE EXCEPTION 'Hay relaciones previas entre datos originales y temporales. Se requiere revisión antes de migrar.';
    END IF;
END;
$$;

-- Los reportes y sus propietarios, y los dos reportes de una coincidencia,
-- deben pertenecer al mismo conjunto de datos.
CREATE FUNCTION public.validar_aislamiento_temporal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'reporte' THEN
        IF NEW.es_temporal <> (
            SELECT es_temporal FROM public.usuario WHERE id_usuario = NEW.id_usuario
        ) THEN
            RAISE EXCEPTION 'El reporte y su propietario deben tener el mismo origen'
                USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'coincidencia' THEN
        IF (SELECT es_temporal FROM public.reporte WHERE id_reporte = NEW.id_reporte_perdido)
            <> (SELECT es_temporal FROM public.reporte WHERE id_reporte = NEW.id_reporte_encontrado) THEN
            RAISE EXCEPTION 'La coincidencia debe pertenecer al mismo conjunto de datos'
                USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'historial_estado' THEN
        IF (SELECT es_temporal FROM public.usuario WHERE id_usuario = NEW.id_usuario)
            AND NOT (SELECT es_temporal FROM public.reporte WHERE id_reporte = NEW.id_reporte) THEN
            RAISE EXCEPTION 'Un usuario temporal no puede actuar sobre reportes originales'
                USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'entrega' THEN
        IF (SELECT es_temporal FROM public.usuario WHERE id_usuario = NEW.id_usuario_admin) THEN
            RAISE EXCEPTION 'Una entrega requiere un administrador original'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER reporte_aislamiento_temporal
BEFORE INSERT OR UPDATE OF id_usuario, es_temporal ON public.reporte
FOR EACH ROW EXECUTE FUNCTION public.validar_aislamiento_temporal();

CREATE TRIGGER coincidencia_aislamiento_temporal
BEFORE INSERT OR UPDATE OF id_reporte_perdido, id_reporte_encontrado ON public.coincidencia
FOR EACH ROW EXECUTE FUNCTION public.validar_aislamiento_temporal();

CREATE TRIGGER historial_aislamiento_temporal
BEFORE INSERT OR UPDATE OF id_reporte, id_usuario ON public.historial_estado
FOR EACH ROW EXECUTE FUNCTION public.validar_aislamiento_temporal();

CREATE TRIGGER entrega_aislamiento_temporal
BEFORE INSERT OR UPDATE OF id_usuario_admin ON public.entrega
FOR EACH ROW EXECUTE FUNCTION public.validar_aislamiento_temporal();

CREATE FUNCTION public.proteger_origen_temporal() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.es_temporal <> OLD.es_temporal THEN
        RAISE EXCEPTION 'El origen de un registro es inmutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER usuario_origen_temporal
BEFORE UPDATE OF es_temporal ON public.usuario
FOR EACH ROW EXECUTE FUNCTION public.proteger_origen_temporal();

CREATE TRIGGER reporte_origen_temporal
BEFORE UPDATE OF es_temporal ON public.reporte
FOR EACH ROW EXECUTE FUNCTION public.proteger_origen_temporal();

CREATE FUNCTION public.limpiar_carga_inicial(solo_vencidos boolean)
RETURNS TABLE (estudiantes_eliminados integer, reportes_eliminados integer)
LANGUAGE plpgsql AS $$
DECLARE
    ids_reportes integer[];
    ids_usuarios integer[];
    ids_coincidencias integer[];
    corte timestamptz;
BEGIN
    PERFORM pg_advisory_xact_lock(826401);
    corte := clock_timestamp();

    SELECT ARRAY(
        SELECT r.id_reporte
        FROM public.reporte r JOIN public.carga_inicial ci
            ON ci.entidad = 'reporte' AND ci.id_registro = r.id_reporte
        WHERE r.es_temporal AND (NOT solo_vencidos OR ci.fecha_expiracion <= corte)
        FOR UPDATE OF r
    ) INTO ids_reportes;
    SELECT ARRAY(
        SELECT u.id_usuario
        FROM public.usuario u JOIN public.carga_inicial ci
            ON ci.entidad = 'usuario' AND ci.id_registro = u.id_usuario
        WHERE u.es_temporal AND (NOT solo_vencidos OR ci.fecha_expiracion <= corte)
        FOR UPDATE OF u
    ) INTO ids_usuarios;

    SELECT ARRAY(
        SELECT id_coincidencia FROM public.coincidencia
        WHERE id_reporte_perdido = ANY(ids_reportes)
          AND id_reporte_encontrado = ANY(ids_reportes)
        FOR UPDATE
    ) INTO ids_coincidencias;

    -- Una relación histórica mixta inesperada bloquea la operación por sus FK.
    DELETE FROM public.entrega WHERE id_coincidencia = ANY(ids_coincidencias);
    DELETE FROM public.coincidencia WHERE id_coincidencia = ANY(ids_coincidencias);
    DELETE FROM public.historial_estado WHERE id_reporte = ANY(ids_reportes);
    DELETE FROM public.reporte WHERE id_reporte = ANY(ids_reportes);
    GET DIAGNOSTICS reportes_eliminados = ROW_COUNT;
    DELETE FROM public.usuario WHERE id_usuario = ANY(ids_usuarios);
    GET DIAGNOSTICS estudiantes_eliminados = ROW_COUNT;

    DELETE FROM public.carga_inicial ci
    WHERE (NOT solo_vencidos OR ci.fecha_expiracion <= corte)
        AND (
            (ci.entidad = 'reporte' AND NOT EXISTS (
                SELECT 1 FROM public.reporte r WHERE r.id_reporte = ci.id_registro
            )) OR
            (ci.entidad = 'usuario' AND NOT EXISTS (
                SELECT 1 FROM public.usuario u WHERE u.id_usuario = ci.id_registro
            ))
        );
    RETURN NEXT;
END;
$$;

COMMIT;
