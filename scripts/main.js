const opening = document.querySelector('#about');
const composition = opening.querySelector('.composition');
const poster = opening.querySelector('img');
const video = opening.querySelector('video');
const fps = 30;
const header = document.querySelector('.sidebar');
const links = [...header.querySelectorAll('nav a')];
const sections = links.map(link => document.querySelector(link.hash));
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const compact = matchMedia('(max-width: 760px)');

let interactive = false;
let failed = false;
let range = 0;
let wanted = 0;
let requested = 0;
let pending = false;
let currentLink;

// Seek within a frame, away from rounding boundaries and the end of the file.
function seek() {
  if (!interactive || video.readyState < 1 || video.seeking || wanted === requested) return;
  requested = wanted;
  const frames = Math.round(video.duration * fps);
  video.currentTime = wanted === 0 ? 0 : (wanted + 0.5) * video.duration / frames;
}

function update() {
  pending = false;
  const y = Math.max(0, window.scrollY);
  if (interactive) {
    const progress = Math.min(1, y / range);
    if (Number.isFinite(video.duration)) {
      wanted = Math.round(progress * (Math.round(video.duration * fps) - 1));
      seek();
    }
  }

  // Short sections near the end can share the same bottom scroll position.
  const atEnd = y + innerHeight >= document.documentElement.scrollHeight - 2;
  const selected = links.findIndex(link => link.hash === location.hash);
  const threshold = Math.max(compact.matches ? header.offsetHeight + 24 : 0, innerHeight * .25);
  let index = sections.findLastIndex(section => section.getBoundingClientRect().top <= threshold);
  if (atEnd) {
    index = selected >= 0 && sections[selected].getBoundingClientRect().top >= 0
      ? selected : sections.length - 1;
  }
  const next = links[Math.max(0, index)];
  if (currentLink !== next) {
    currentLink?.removeAttribute('aria-current');
    currentLink = next;
    next.setAttribute('aria-current', 'location');
  }
}

function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(update);
}

function layout() {
  const top = opening.getBoundingClientRect().top + window.scrollY;
  const pin = compact.matches ? top : Math.max(12, Math.min(top, innerHeight - composition.offsetHeight - 24));
  interactive = motion.matches && !failed && innerHeight >= 520 &&
    opening.querySelector('.scene').offsetHeight + pin <= innerHeight &&
    !navigator.connection?.saveData && !!video.canPlayType('video/mp4');
  opening.classList.toggle('interactive', interactive);
  opening.classList.toggle('static', !interactive);
  // Keep the introduction in place of a broken image if neither format can load.
  opening.querySelector('figure').hidden = !interactive && poster.complete && !poster.naturalWidth;
  if (interactive) {
    composition.style.setProperty('--pin', pin + 'px');
    range = Math.max(1, opening.offsetHeight - composition.offsetHeight);
    if (!video.hasAttribute('src')) {
      video.preload = 'auto';
      video.src = video.dataset.src;
    }
  } else {
    video.classList.remove('ready');
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    wanted = requested = 0;
  }
  schedule();
}

poster.addEventListener('error', layout);
video.addEventListener('loadedmetadata', schedule);
video.addEventListener('loadeddata', () => {
  if (interactive) video.classList.add('ready');
  schedule();
});
// If scroll input changed during decoding, jump straight to the newest target.
video.addEventListener('seeked', seek);
video.addEventListener('error', () => {
  if (!video.hasAttribute('src')) return;
  failed = true;
  layout();
});

window.addEventListener('scroll', schedule, { passive: true });
window.addEventListener('hashchange', schedule);
window.addEventListener('pageshow', schedule);
window.addEventListener('resize', layout);
motion.addEventListener('change', layout);
layout();
document.fonts.ready.then(layout);

// The public form ID is the only delivery setting used by the browser.
function setupContact(form) {
  const id = form.dataset.formId;
  const configured = /^[a-zA-Z0-9_-]{6,32}$/.test(id);
  const fields = form.querySelector('fieldset');
  const inputs = [...form.querySelectorAll('[required]')];
  const button = form.querySelector('button');
  const status = form.querySelector('[role="status"]');
  let pending = false;

  function validate(input) {
    let error = '';
    if (!input.value.trim()) {
      error = { name: 'Enter your name.', email: 'Enter your email address.', message: 'Enter a message.' }[input.name];
    } else if (input.validity.typeMismatch) {
      error = 'Enter a valid email address.';
    } else if (input.value.length > input.maxLength) {
      error = 'Use no more than ' + input.maxLength + ' characters.';
    }
    input.setAttribute('aria-invalid', String(Boolean(error)));
    document.getElementById(input.name + '-error').textContent = error;
    return !error;
  }

  for (const input of inputs) {
    input.addEventListener('blur', () => validate(input));
    input.addEventListener('input', () => {
      if (input.getAttribute('aria-invalid') === 'true') validate(input);
      if (configured && !pending) status.textContent = '';
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !configured) return;
    const invalid = inputs.filter(input => !validate(input));
    if (invalid.length) {
      invalid[0].focus();
      return;
    }
    if (form.elements.namedItem('_gotcha').value) {
      status.textContent = 'Submission blocked. Please reload the page and try again.';
      return;
    }

    const data = new FormData(form);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    pending = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    fields.disabled = true;
    status.textContent = 'Sending…';
    try {
      const response = await fetch('https://formspree.io/f/' + id, {
        method: 'POST',
        body: data,
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal
      });
      if (response.status === 429) {
        status.textContent = 'Too many submissions. Please try again later.';
      } else if (!response.ok) {
        status.textContent = 'Formspree could not accept your message. Please try again later.';
      } else {
        const result = await response.json();
        if (!result || result.ok === false || result.errors?.length) throw new Error();
        form.reset();
        status.textContent = 'Thank you. Formspree accepted your message.';
      }
    } catch {
      status.textContent = 'Submission could not be confirmed. Your text is still here. Please wait before retrying.';
    } finally {
      clearTimeout(timeout);
      fields.disabled = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      pending = false;
    }
  });

  form.noValidate = true;
  fields.disabled = false;
  if (configured) {
    status.textContent = '';
    button.disabled = false;
  } else {
    status.textContent = 'Preview only. Sending is disabled.';
  }
}

setupContact(document.getElementById('contact-form'));
