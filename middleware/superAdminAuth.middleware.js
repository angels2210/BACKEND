const jwt = require("jsonwebtoken");

/**
 * Middleware de autenticación exclusivo para rutas /api/superadmin/*.
 * Verifica el token JWT del Super Admin (secret separado del tenant JWT).
 */
module.exports = (req, res, next) => {
  let token = null;

  // Primero busca en cookie
  if (req.cookies?.superAdminToken) {
    token = req.cookies.superAdminToken;
  }
  // Luego en Authorization header (para peticiones programáticas)
  else if (req.headers.authorization?.startsWith("Bearer ")) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Autenticación requerida"
    });
  }

  try {
    const secret = process.env.JWT_SUPERADMIN_SECRET || process.env.JWT_SECRET;
    const decoded = jwt.verify(token, secret);

    if (!decoded.superadmin) {
      return res.status(403).json({
        success: false,
        message: "Acceso denegado — no es Super Admin"
      });
    }

    req.superAdmin = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: "Token inválido o vencido"
    });
  }
};
