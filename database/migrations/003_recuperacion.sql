BEGIN;

ALTER TABLE public.coincidencia
    ADD COLUMN revisado_por integer REFERENCES public.usuario(id_usuario),
    ADD COLUMN fecha_revision timestamptz,
    ADD COLUMN nota_revision text;

CREATE TABLE public.reclamo (
    id_coincidencia integer PRIMARY KEY REFERENCES public.coincidencia(id_coincidencia) ON DELETE CASCADE,
    id_usuario integer NOT NULL REFERENCES public.usuario(id_usuario),
    evidencia text NOT NULL CHECK (char_length(btrim(evidencia)) BETWEEN 12 AND 1200),
    fecha_envio timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_coincidencia_encontrado ON public.coincidencia (id_reporte_encontrado);
CREATE INDEX idx_reporte_busqueda_coincidencia ON public.reporte (tipo, fecha_ocurrencia)
    WHERE NOT es_temporal AND estado IN ('PUBLICADO', 'EN_REVISION');

COMMIT;
