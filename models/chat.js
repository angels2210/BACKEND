const express = require("express");
const router = express.Router();
const { Message } = require("../models");
const { Op } = require("sequelize");
const sequelize = require("../config/database");

// ─── Auto-cierre: sesiones sin actividad en 48h ──────────────────────────────
async function autoArchiveInactiveSessions() {
  try {
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const staleSessions = await Message.findAll({
      attributes: ["session_id", [sequelize.fn("MAX", sequelize.col("createdAt")), "last_message"]],
      where: { session_status: 'active' },
      group: ["session_id"],
      having: sequelize.where(sequelize.fn("MAX", sequelize.col("createdAt")), { [Op.lt]: cutoff })
    });
    if (staleSessions.length > 0) {
      const ids = staleSessions.map(s => s.session_id);
      await Message.update({ session_status: 'archived', archived_at: new Date() }, { where: { session_id: { [Op.in]: ids } } });
      console.log(`[Chat] Auto-archivadas ${ids.length} sesiones inactivas >48h`);
    }
  } catch (err) { console.error("[Chat] Error en auto-archivo:", err); }
}
autoArchiveInactiveSessions();
setInterval(autoArchiveInactiveSessions, 60 * 60 * 1000);

// GET /chat/sessions — activas paginadas
router.get("/sessions", async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const offset = (page - 1) * limit;
    const showArchived = req.query.archived === 'true';

    const sessions = await Message.findAll({
      attributes: ["session_id", "session_status",
        [sequelize.fn("MAX", sequelize.col("createdAt")), "last_message"],
        [sequelize.fn("MAX", sequelize.col("content")), "last_content"],
        [sequelize.fn("COUNT", sequelize.col("id")), "message_count"]
      ],
      where: { session_status: showArchived ? 'archived' : 'active' },
      group: ["session_id", "session_status"],
      order: [[sequelize.fn("MAX", sequelize.col("createdAt")), "DESC"]],
      limit, offset
    });

    const totalRaw = await Message.findAll({
      attributes: ["session_id"],
      where: { session_status: showArchived ? 'archived' : 'active' },
      group: ["session_id"]
    });

    res.json({ sessions, total: totalRaw.length, page, hasMore: offset + sessions.length < totalRaw.length });
  } catch (err) { console.error("Error fetching sessions:", err); res.status(500).json({ message: "Error al obtener sesiones" }); }
});

// GET /chat/messages/:sessionId
router.get("/messages/:sessionId", async (req, res) => {
  try {
    const messages = await Message.findAll({ where: { session_id: req.params.sessionId }, order: [["createdAt", "ASC"]] });
    res.json(messages);
  } catch (err) { res.status(500).json({ message: "Error al obtener mensajes" }); }
});

// POST /chat/messages
router.post("/messages", async (req, res) => {
  try {
    const { sessionId, role, content } = req.body;
    if (!sessionId || !content) return res.status(400).json({ message: "sessionId y content son requeridos" });
    await Message.update({ session_status: 'active', archived_at: null }, { where: { session_id: sessionId, session_status: 'archived' } });
    const message = await Message.create({ session_id: sessionId, role: role || "admin", content, session_status: 'active' });
    res.status(201).json(message);
  } catch (err) { res.status(500).json({ message: "Error al guardar mensaje" }); }
});

// PUT /chat/sessions/:sessionId/archive — archivar manualmente
router.put("/sessions/:sessionId/archive", async (req, res) => {
  try {
    await Message.update({ session_status: 'archived', archived_at: new Date() }, { where: { session_id: req.params.sessionId } });
    res.json({ message: "Sesión archivada", session_id: req.params.sessionId });
  } catch (err) { res.status(500).json({ message: "Error al archivar sesión" }); }
});

// DELETE /chat/sessions/:sessionId — eliminar sesión
router.delete("/sessions/:sessionId", async (req, res) => {
  try {
    const deleted = await Message.destroy({ where: { session_id: req.params.sessionId } });
    res.json({ message: "Sesión eliminada", deleted });
  } catch (err) { res.status(500).json({ message: "Error al eliminar sesión" }); }
});

// DELETE /chat/sessions/archived/all — limpiar todas las archivadas
router.delete("/sessions/archived/all", async (req, res) => {
  try {
    const deleted = await Message.destroy({ where: { session_status: 'archived' } });
    res.json({ message: `${deleted} mensajes eliminados` });
  } catch (err) { res.status(500).json({ message: "Error al limpiar sesiones archivadas" }); }
});

// POST /chat/send — Gemini
router.post("/send", async (req, res) => {
  try {
    const { sessionId, message, history } = req.body;
    const { GoogleGenerativeAI } = require("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const systemPrompt = `Eres un asistente de soporte al cliente de AllProSum33, una empresa distribuidora de productos. 
Tu trabajo es ayudar a los clientes con sus preguntas sobre productos, pedidos y pagos.
Responde siempre en español, de forma amable y profesional.
Si el cliente necesita ayuda que está fuera de tu alcance, o si está muy frustrado, responde con [TRANSFERIR_A_HUMANO] al inicio de tu mensaje.`;
    const chatHistory = (history || []).filter(m => m.role === "user" || m.role === "model").map(m => ({ role: m.role, parts: [{ text: m.content }] }));
    const chat = model.startChat({ history: [{ role: "user", parts: [{ text: systemPrompt }] }, { role: "model", parts: [{ text: "Entendido, estoy listo para ayudar." }] }, ...chatHistory] });
    const result = await chat.sendMessage(message);
    res.json({ reply: result.response.text() });
  } catch (err) { res.status(500).json({ reply: "Lo siento, estoy teniendo problemas técnicos en este momento." }); }
});

module.exports = router;
