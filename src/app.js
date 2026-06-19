'use strict';

const path = require('path');
const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const morgan = require('morgan');

const config = require('./config');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();

  // View engine
  app.set('views', path.join(__dirname, '..', 'views'));
  app.set('view engine', 'ejs');
  app.use(expressLayouts);
  app.set('layout', 'layouts/main');
  app.set('layout extractScripts', true);
  app.set('layout extractStyles', true);

  // Middleware
  app.use(morgan(config.isDevelopment ? 'dev' : 'combined'));
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  // Static files
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Locals
  app.use((req, res, next) => {
    res.locals.appName = 'F1 Analytics';
    res.locals.year = new Date().getFullYear();
    res.locals.active = '';
    next();
  });

  // Routes
  app.use('/', routes);

  // Error handling
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
