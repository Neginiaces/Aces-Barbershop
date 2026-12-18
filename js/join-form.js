/**
 * Join-the-team application form.
 * Loaded on its own so submission does not depend on the animation libraries.
 */
(function () {
  const form = document.querySelector('.join-form');
  if (!form) return;

  const status = form.querySelector('#join-status');
  const button = form.querySelector('[type="submit"]');
  const startedAt = form.querySelector('[name="startedAt"]');
  const startDate = form.querySelector('#join-start');

  if (startedAt) startedAt.value = String(Date.now());
  if (startDate) {
    const today = torontoToday();
    startDate.min = today;
    startDate.max = latestStartDate(today);
  }

  form.querySelectorAll('input, textarea').forEach((field) => {
    field.addEventListener('input', () => clearFieldError(field));
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;

    const errors = validateForm(form);
    const invalid = Object.keys(errors);
    if (invalid.length) {
      setStatus('Please fix the highlighted fields.', 'error');
      const first = form.querySelector(`[name="${invalid[0]}"]`);
      if (first) first.focus();
      return;
    }

    button.disabled = true;
    button.textContent = 'Sending…';
    setStatus('', 'idle');

    try {
      const response = await fetch('/api/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });

      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (response.ok && data.ok) {
        form.classList.add('is-sent');
        setStatus(
          data.message ||
            'Application received. You are on our list — we will be in touch about a chair at Aces, whether one is open now or you are on the waiting list.',
          'success'
        );
        status.focus({ preventScroll: true });
        return;
      }

      if (data.fields) {
        Object.entries(data.fields).forEach(([name, message]) => {
          const field = form.querySelector(`[name="${name}"]`);
          if (field) setFieldError(field, message);
        });
      }

      setStatus(
        data.error ||
          "We couldn't send your application. Please email menace_inc@yahoo.ca or call (905) 989-1028 and we will add you to the list.",
        'error'
      );
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      (firstInvalid || status).focus();
    } catch {
      setStatus(
        "We couldn't send your application. Please email menace_inc@yahoo.ca or call (905) 989-1028 and we will add you to the list.",
        'error'
      );
      status.focus();
    } finally {
      if (!form.classList.contains('is-sent')) {
        button.disabled = false;
        button.textContent = 'Apply Now';
      }
    }
  });

  function setStatus(message, state) {
    status.dataset.state = state;
    status.textContent = message;
  }

  function clearFieldError(field) {
    if (!field.id) return;
    const error = document.getElementById(`${field.id}-error`);
    if (!error) return;
    field.removeAttribute('aria-invalid');
    const described = (field.getAttribute('aria-describedby') || '')
      .split(' ')
      .filter((id) => id && id !== error.id);
    if (described.length) field.setAttribute('aria-describedby', described.join(' '));
    else field.removeAttribute('aria-describedby');
    error.hidden = true;
    error.textContent = '';
  }

  function setFieldError(field, message) {
    const error = document.getElementById(`${field.id}-error`);
    if (!error) return;
    if (!message) {
      clearFieldError(field);
      return;
    }
    field.setAttribute('aria-invalid', 'true');
    const described = (field.getAttribute('aria-describedby') || '')
      .split(' ')
      .filter((id) => id && id !== error.id);
    described.push(error.id);
    field.setAttribute('aria-describedby', described.join(' '));
    error.hidden = false;
    error.textContent = message;
  }

  function validateForm(currentForm) {
    const values = Object.fromEntries(new FormData(currentForm).entries());
    const checks = {
      name: validateName(values.name),
      email: validateEmail(values.email),
      phone: validatePhone(values.phone),
      portfolio: validatePortfolio(values.portfolio),
      experience: validateExperience(values.experience),
      startDate: validateStart(values.startDate),
      about: validateAbout(values.about),
    };

    const errors = {};
    Object.entries(checks).forEach(([name, message]) => {
      const field = currentForm.querySelector(`[name="${name}"]`);
      if (!field) return;
      setFieldError(field, message);
      if (message) errors[name] = message;
    });
    return errors;
  }

  function validateName(value) {
    const name = String(value || '').trim();
    if (name.length < 2 || name.length > 80 || !/^[\p{L}][\p{L}\s.'’-]*$/u.test(name)) {
      return 'Enter your full name.';
    }
    return '';
  }

  function validateEmail(value) {
    const email = String(value || '').trim();
    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return 'Enter a valid email address.';
    }
    return '';
  }

  function validatePhone(value) {
    const phone = String(value || '').trim();
    const digits = phone.replace(/\D/g, '');
    const ok = digits.length === 10 || (digits.length === 11 && digits.startsWith('1'));
    if (phone.length > 30 || !ok) return 'Enter a phone number with at least 10 digits.';
    return '';
  }

  function validatePortfolio(value) {
    const portfolio = String(value || '').trim();
    if (portfolio.length > 200) return 'Enter an Instagram handle, like @yourname, or a full https:// link.';
    if (/^@?[A-Za-z0-9._]{2,30}$/.test(portfolio)) return '';
    try {
      const url = new URL(portfolio);
      if (url.protocol === 'http:' || url.protocol === 'https:') return '';
    } catch {
      /* not a URL */
    }
    return 'Enter an Instagram handle, like @yourname, or a full https:// link.';
  }

  function validateExperience(value) {
    const experience = String(value || '').trim();
    if (!/^\d{1,2}(\.\d)?$/.test(experience)) return 'Enter your years of experience, like 3 or 2.5.';
    const years = Number(experience);
    if (!Number.isFinite(years) || years < 0 || years > 60) return 'Enter a number of years up to 60.';
    return '';
  }

  function validateStart(value) {
    const start = String(value || '').trim();
    const today = torontoToday();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start < today || start > latestStartDate(today)) {
      return 'Choose today or a start date within the next two years.';
    }
    return '';
  }

  function validateAbout(value) {
    const about = String(value || '').trim();
    if (about.length < 40) return 'Tell us a bit more about yourself (at least 40 characters).';
    if (about.length > 2000) return 'Please keep this to 2000 characters or less.';
    return '';
  }

  function torontoToday() {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  }

  function latestStartDate(today) {
    const [year, month, day] = today.split('-').map(Number);
    const date = new Date(Date.UTC(year + 2, month - 1, day));
    return date.toISOString().slice(0, 10);
  }
})();
