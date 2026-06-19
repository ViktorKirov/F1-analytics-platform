'use strict';

const config = require('../config');
const logger = require('../utils/logger');

function notFound(req, res, next) {
  const error = new Error(`Not Found - ${req.method} ${req.originalUrl}`);
  error.status = 404;
  next(error);
}

// eslint-disable-next-line no-unused-vars -- Express requires 4 args to detect an error handler.
function errorHandler(err, req, res, next) {
  const status = err.status || 500;

  if (status >= 500) {
    logger.error(`${status} ${req.method} ${req.originalUrl} -> ${err.message}`, err.stack);
  } else {
    logger.warn(`${status} ${req.method} ${req.originalUrl} -> ${err.message}`);
  }

  res.status(status).render('errors/error', {
    title: `Error ${status}`,
    status,
    message: userMessage(status, err.message),
    stack: config.isDevelopment ? err.stack : null,
  });
}

function userMessage(status, raw) {
  if (config.isDevelopment) return raw || 'Something went wrong.';
  if (status === 404) return 'Страницата не е намерена.';
  if (status === 429 || /429/.test(raw || '')) {
    return 'OpenF1 API е временно претоварен. Опитай отново след 10–20 секунди.';
  }
  if (status >= 502) {
    return 'Данните от OpenF1 временно не са налични. Опитай отново след малко.';
  }
  return raw || 'Something went wrong.';
}

module.exports = { notFound, errorHandler };
