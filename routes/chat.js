const express = require("express");
const router = express.Router();
const { Message } = require("../models");
const { Op } = require("sequelize");
const sequelize = require("../config/database");

// GET /chat/sessions
router.get("/sessions", async (req, res) => {
  try {
    const sessions = await Message.findAll({
      attributes: [
        "session_id",
        [sequelize.fn("MAX", sequelize.col("createdAt")), "last_message"],
        [sequelize.fn("MAX", sequelize.col("content")), "last_content"]
      ],
      group: ["session_id"],
      order: [[sequelize.fn("MAX", sequelize.col("createdAt")), "DESC"]]
    });
    res.json(sessions);
  } catch (err) {
    console.error("Error fetching sessions:", err);
    res.status(500).json({ message: "Error al obtener sesiones" });
  }
});

// GET /chat/messages/:sessionId
router.get("/messages/:sessionId", async (req, res) => {
  try {
    const messages = await Message.findAll({
      where: { session_id: req.params.sessionId },
      order: [["createdAt", "ASC"]]
    });
    res.json(messages);
  } catch (err) {
    console.error("Error fetching messages:", err);
    res.status(500).json({ message: "Error al obtener mensajes" });
  }
});

// POST /chat/messages
router.post("/messages", async (req, res) => {
  try {
    const { sessionId, role, content } = req.body;
    if (!sessionId || !content) {
      return res.status(400).json({ message: "sessionId y content son requeridos" });
    }
    const message = await Message.create({
      session_id: sessionId,
      role: role || "admin",
      content
    });
    res.status(201).json(message);
  } catch (err) {
    console.error("Error saving message:", err);
    res.status(500).json({ message: "Error al guardar mensaje" });
  }
});

// POST /chat/send
router.post("/send", async (req, res) => {
  try {
    const { sessionId, message, history } = req.body;

    const { GoogleGenerativeAI } = require("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

    // ✅ Obtener productos y categorías reales de la BD para contexto
    const { Product, Category } = require("../models");
    const products = await Product.findAll({
      where: { stock: { [Op.gt]: 0 } },
      include: [{ model: Category, as: 'category', attributes: ['name'] }],
      attributes: ['name', 'description', 'price', 'stock', 'bulk_price'],
      limit: 50
    }).catch(() => []);

    const productList = products.length > 0
      ? products.map(p => {
          const cat = p.category?.name || 'General';
          const bulk = p.bulk_price ? ` | Precio por bulto: $${p.bulk_price}` : '';
          return `- ${p.name} (${cat}): $${p.price}${bulk} | Stock: ${p.stock} | ${p.description || ''}`;
        }).join('\n')
      : 'No hay productos disponibles en este momento.';

    const systemPrompt = `Eres el asistente virtual de AllProSum 33, una empresa distribuidora de productos en Venezuela.
Tu nombre es "AllBot" y tu objetivo es ayudar a los clientes de forma amable, clara y profesional.

PRODUCTOS DISPONIBLES ACTUALMENTE:
${productList}

INFORMACIÓN DE LA EMPRESA:
- Nombre: AllProSum 33 C.A.
- Teléfono: +58 422-2920094
- Envíos a nivel nacional
- Métodos de pago: transferencia bancaria, pago móvil, divisas
- Horario de atención: Lunes a Sábado 8am - 6pm

INSTRUCCIONES:
1. Responde SIEMPRE en español, de forma amable y concisa.
2. Si te preguntan por productos, muestra los disponibles con sus precios.
3. Si te preguntan por pedidos, explica que pueden registrarse y hacer pedidos directamente en la web.
4. Si te preguntan por precios en bolívares, diles que el precio en Bs se calcula según la tasa BCV del día.
5. Si te preguntan algo que no sabes con certeza, sé honesto y ofrece información de contacto.
6. SOLO usa [TRANSFERIR_A_HUMANO] si el cliente EXPLÍCITAMENTE pide hablar con una persona, o si tiene un problema muy específico con un pedido ya realizado que requiere revisión manual.
7. NO uses [TRANSFERIR_A_HUMANO] por preguntas generales, preguntas sobre productos, precios o información de la empresa — esas las puedes responder tú.
8. Mantén las respuestas cortas y directas. Usa listas cuando sea útil.`;

    const chatHistory = (history || [])
      .filter((m) => m.role === "user" || m.role === "model")
      .slice(-10) // solo los últimos 10 mensajes para no sobrecargar
      .map((m) => ({
        role: m.role,
        parts: [{ text: m.content }],
      }));

    const chat = model.startChat({
      history: [
        { role: "user", parts: [{ text: systemPrompt }] },
        { role: "model", parts: [{ text: "Entendido. Soy AllBot, el asistente virtual de AllProSum 33. Estoy listo para ayudar a los clientes con información sobre productos, pedidos y cualquier consulta que tengan." }] },
        ...chatHistory,
      ],
    });

    const result = await chat.sendMessage(message);
    const reply = result.response.text();

    res.json({ reply });
  } catch (err) {
    console.error("Error en chat/send:", err);
    res.status(500).json({ reply: "Lo siento, estoy teniendo problemas técnicos en este momento. Puedes contactarnos al +58 422-2920094." });
  }
});

// DELETE /chat/sessions/:sessionId
router.delete("/sessions/:sessionId", async (req, res) => {
  try {
    const { sessionId } = req.params;
    const deleted = await Message.destroy({
      where: { session_id: sessionId }
    });
    if (deleted === 0) {
      return res.status(404).json({ message: "Sesión no encontrada" });
    }
    res.json({ message: "Sesión eliminada correctamente", deleted });
  } catch (err) {
    console.error("Error eliminando sesión:", err);
    res.status(500).json({ message: "Error al eliminar sesión" });
  }
});

module.exports = router;
