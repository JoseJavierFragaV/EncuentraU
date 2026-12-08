const formatoNivel = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });
const criterios = [
    ['caracteristicas', 'Características'], ['fecha', 'Fecha'],
    ['ubicacion', 'Ubicación'], ['evento', 'Evento']
];

export function NivelCoincidencia({ nivel }) {
    return <>{formatoNivel.format(nivel)} de 5</>;
}

export function DesgloseCoincidencia({ datos }) {
    if (!datos) return null;
    return <details>
        <summary>Ver desglose</summary>
        <dl className="estudiante-datos">
            {criterios.map(([clave, etiqueta]) => <div key={clave}><dt>{etiqueta}</dt><dd>{datos[clave]}</dd></div>)}
        </dl>
    </details>;
}
