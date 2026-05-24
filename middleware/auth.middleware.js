const jwt = require("jsonwebtoken");

module.exports = (req, res, next) => {
  const token =
    req.cookies?.adminToken ||
    req.cookies?.clientToken ||
    req.headers.authorization?.replace("Bearer ", "");

  if (!token) return res.status(401).json({ msg: "No autorizado" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;

    // Verificar que el token pertenece al tenant actual (previene reutilización cross-tenant)
    if (decoded.tenant_id && req.tenant && decoded.tenant_id !== req.tenant.id) {
      return res.status(403).json({ msg: "Token no válido para esta empresa" });
    }

    next();
  } catch {
    res.status(401).json({ msg: "Token inválido" });
  }
};
