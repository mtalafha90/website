// Contact form.
//
// ENDPOINT: to receive messages directly, create a free form at
// https://formspree.io and paste its address here, for example
// 'https://formspree.io/f/abcdwxyz'. While it is empty, the Send button opens
// the visitor's own email program with the message filled in.
(function () {
  'use strict';
  var ENDPOINT = '';
  var EMAIL = 'mtalafha901@gmail.com';

  var form = document.getElementById('contactForm');
  if (!form) return;
  var status = document.getElementById('contactStatus'), button = form.querySelector('button');
  var T = document.documentElement.lang === 'ar' ? {
    mail: 'سيُفتح برنامج البريد لديك والرسالة جاهزة. إن لم يُفتح، فراسلني على ' + EMAIL + '.',
    sending: 'جارٍ الإرسال…', ok: 'شكرًا لك، وصلت رسالتك.',
    bad: 'تعذّر إرسال الرسالة. يُرجى مراسلتي على ' + EMAIL + '.'
  } : {
    mail: 'Your email program should open with the message ready to send. If it does not, write to ' + EMAIL + '.',
    sending: 'Sending…', ok: 'Thank you. Your message has been sent.',
    bad: 'The message could not be sent. Please write to ' + EMAIL + '.'
  };

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = new FormData(form);
    if (!ENDPOINT) {
      location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(d.get('subject')) +
        '&body=' + encodeURIComponent(d.get('message') + '\n\n' + d.get('name') + '\n' + d.get('email'));
      status.textContent = T.mail;
      return;
    }
    button.disabled = true; status.textContent = T.sending;
    fetch(ENDPOINT, { method: 'POST', body: d, headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); form.reset(); status.textContent = T.ok; })
      .catch(function () { status.textContent = T.bad; })
      .then(function () { button.disabled = false; });
  });
})();
