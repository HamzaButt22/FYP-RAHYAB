// Family report (P-01, P-01b). The page is complete without this script; it adds:
// - Listen: reads the report aloud with the phone's own voice (Web Speech API). Nothing is sent anywhere.
// Nothing is kept in the browser: one link shows one child (FR-105, Audit 07 P-01b), so a shared family
// phone never lists another child's report.
(function () {
  'use strict';
  // ------------------------------------------------------------------------------------------ Listen
  function setUpListen() {
    var button = document.getElementById('listen');
    if (!button || !('speechSynthesis' in window)) return;
    button.hidden = false;
    button.addEventListener('click', function () {
      if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        button.setAttribute('aria-pressed', 'false');
        button.textContent = 'Listen';
        return;
      }
      var main = document.querySelector('main');
      var speech = new window.SpeechSynthesisUtterance(main ? main.innerText : '');
      speech.lang = 'en';
      speech.onend = speech.onerror = function () {
        button.setAttribute('aria-pressed', 'false');
        button.textContent = 'Listen';
      };
      window.speechSynthesis.speak(speech);
      button.setAttribute('aria-pressed', 'true');
      button.textContent = 'Stop';
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    setUpListen();
  });
})();
