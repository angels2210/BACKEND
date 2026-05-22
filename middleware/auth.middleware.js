const jwt = require("jsonwebtoken");

module.exports = (req, res, next) => {
  // Cookie tiene PRIORIDAD sobre el header Authorization
  // Esto evita que un token de localStorage de otra sesión interfiera
  const token =
    req.cookies?.adminToken ||
    req.cookies?.clientToken ||
    req.headers.authorization?.replace("Bearer ", "");

  if (!token) return res.status(401).json({ msg: "No autorizado" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ msg: "Token inválido" });
  }
};