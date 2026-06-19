
(function () {
  'use strict';

  document.addEventListener('click', function (event) {
    const link = event.target.closest('.navbar-collapse .nav-link');
    if (!link) return;

    const collapse = document.querySelector('.navbar-collapse.show');
    if (collapse && window.bootstrap) {
      window.bootstrap.Collapse.getOrCreateInstance(collapse).hide();
    }
  });
})();
