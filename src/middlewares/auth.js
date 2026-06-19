module.exports = (req, res, next) => {
  const userId = req.header('x-user-id');
  if (!userId || !userId.trim()) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Missing or empty x-user-id header. This microservice requires user-session identification.',
    });
  }
  req.userId = userId.trim();
  next();
};
