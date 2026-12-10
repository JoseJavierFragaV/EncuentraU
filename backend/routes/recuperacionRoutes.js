const express = require('express');
const { verificarToken, soloAdmin } = require('../middleware/authMiddleware');
const recuperacion = require('../models/recuperacionModel');

const router = express.Router();
const estados = ['PENDIENTE', 'CONFIRMADA', 'RECHAZADA'];
const texto = valor => typeof valor === 'string' ? valor.trim() : '';

router.use(verificarToken);
router.param('id', (req, res, next, id) => {
    if (!/^\d{1,10}$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) {
        return res.status(404).json({ mensaje: 'Coincidencia no encontrada.' });
    }
    next();
});

router.get('/', soloAdmin, async (req, res) => {
    const { estado, alcance = 'todos' } = req.query;
    const pagina = Number(req.query.pagina ?? 1);
    if ((estado && !estados.includes(estado)) || !['todos', 'originales', 'temporales'].includes(alcance)
        || !Number.isInteger(pagina) || pagina < 1 || pagina > 10000) {
        return res.status(400).json({ mensaje: 'Filtro de coincidencias inválido.' });
    }
    return res.json(await recuperacion.listar(estado || null, pagina, alcance));
});

router.post('/:id/reclamo', async (req, res) => {
    const evidencia = texto(req.body?.evidencia);
    if (evidencia.length < 12 || evidencia.length > 1200) {
        return res.status(400).json({ mensaje: 'Describe un detalle verificable con entre 12 y 1200 caracteres.' });
    }
    await recuperacion.presentarReclamo(req.params.id, req.usuario.id_usuario, evidencia);
    return res.status(201).json({ mensaje: 'Información enviada a administración.' });
});

router.patch('/:id/revision', soloAdmin, async (req, res) => {
    const decision = req.body?.decision;
    const nota = texto(req.body?.nota);
    if (!estados.slice(1).includes(decision) || nota.length < 8 || nota.length > 1000) {
        return res.status(400).json({ mensaje: 'Elige una decisión y registra el motivo de la revisión.' });
    }
    await recuperacion.revisar(req.params.id, req.usuario.id_usuario, decision, nota);
    return res.json({ mensaje: 'Revisión registrada.' });
});

router.post('/:id/entrega', soloAdmin, async (req, res) => {
    const nota = texto(req.body?.nota);
    if (nota.length < 8 || nota.length > 1000 || req.body?.entrega_realizada !== true) {
        return res.status(400).json({ mensaje: 'Confirma la entrega física y registra una nota de entrega.' });
    }
    await recuperacion.entregar(req.params.id, req.usuario.id_usuario, nota);
    return res.status(201).json({ mensaje: 'Entrega registrada. Ambos reportes quedaron recuperados.' });
});

module.exports = router;
