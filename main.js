function restoreScrollPositionOnReload() {
  const navigationEntry = performance.getEntriesByType('navigation')[0];
  if (navigationEntry?.type !== 'reload') return;

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('load', () => {
    const scrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    document.documentElement.style.scrollBehavior = scrollBehavior;
    if ('scrollRestoration' in history) history.scrollRestoration = 'auto';
  }, { once: true });
}

function initializeSiteLoader() {
  const siteLoader = document.querySelector('.site-loader');
  const siteLoaderStartedAt = performance.now();
  const heroVideo = document.querySelector('.hero-video');

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    heroVideo.pause();
  }

  window.addEventListener('load', () => {
    const minimumDisplayTime = window.matchMedia('(max-width: 600px)').matches ? 0 : 2000;
    const remainingTime = Math.max(0, minimumDisplayTime - (performance.now() - siteLoaderStartedAt));
    window.setTimeout(() => siteLoader.classList.add('is-hidden'), remainingTime);
  });
}

function initializeNavigation() {
  const menuToggle = document.querySelector('.menu-toggle');
  const navLinks = document.querySelector('.nav-links');

  menuToggle.addEventListener('click', () => {
    const isOpen = navLinks.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', window.silauI18n.t(isOpen ? 'menuClose' : 'menuOpen'));
  });

  navLinks.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      navLinks.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', window.silauI18n.t('menuOpen'));
    });
  });
}

function initializeBookingForm() {
  const bookingForm = document.getElementById('bookingForm');
  const submitButton = bookingForm.querySelector('button[type="submit"]');
  const serviceSelect = bookingForm.querySelector('select[name="service"]');
  const fleetSelect = bookingForm.querySelector('select[name="fleet"]');
  const fleetCategoryInputs = [...bookingForm.querySelectorAll('input[name="fleetCategory"]')];
  const fleetGroups = [...fleetSelect.querySelectorAll('optgroup[data-fleet-category]')];
  const passengerField = bookingForm.querySelector('[data-passenger-field]');
  const passengersInput = passengerField.querySelector('input');
  const dateInput = bookingForm.querySelector('input[name="date"]');

  document.getElementById('year').textContent = new Date().getFullYear();
  dateInput.min = new Date().toISOString().split('T')[0];

  function setFleetCategory(category, resetSelection = true) {
    const isTruck = category === 'truck';

    fleetCategoryInputs.forEach(input => {
      input.checked = input.value === category;
    });
    fleetGroups.forEach(group => {
      group.hidden = group.dataset.fleetCategory !== category;
    });

    fleetSelect.options[0].textContent = window.silauI18n.t(
      isTruck ? 'truckFleetPlaceholder' : 'busFleetPlaceholder'
    );
    if (resetSelection) fleetSelect.value = '';

    passengerField.hidden = isTruck;
    passengersInput.disabled = isTruck;
    passengersInput.required = !isTruck;

    if (isTruck) {
      serviceSelect.value = 'truck-rental';
    } else if (serviceSelect.value === 'truck-rental') {
      serviceSelect.value = '';
    }
  }

  fleetCategoryInputs.forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) setFleetCategory(input.value);
    });
  });

  serviceSelect.addEventListener('change', () => {
    setFleetCategory(serviceSelect.value === 'truck-rental' ? 'truck' : 'bus');
  });

  fleetSelect.addEventListener('change', () => {
    const category = fleetSelect.selectedOptions[0].dataset.fleetCategory;
    if (category) setFleetCategory(category, false);
  });

  document.querySelectorAll('[data-service]').forEach(card => {
    card.addEventListener('click', () => {
      serviceSelect.value = card.dataset.service;
      setFleetCategory('bus');
    });
  });

  const bookingCorePromise = loadBookingCore();
  bookingForm.addEventListener('input', () => submitButton.setCustomValidity(''));
  bookingForm.addEventListener('change', () => submitButton.setCustomValidity(''));
  bookingForm.addEventListener('submit', event => {
    handleBookingSubmit(event, {
      bookingCorePromise,
      bookingForm,
      fleetSelect,
      serviceSelect,
      submitButton
    });
  });
}

function loadBookingCore() {
  return import('../../pkg/booking_core.js')
    .then(async ({ default: initialize, build_booking_message: buildBookingMessage }) => {
      await initialize();
      return buildBookingMessage;
    })
    .catch(error => {
      console.warn('Rust booking module is not built; using the existing browser booking flow.', error);
      return null;
    });
}

async function handleBookingSubmit(event, formElements) {
  event.preventDefault();

  const {
    bookingCorePromise,
    bookingForm,
    fleetSelect,
    serviceSelect,
    submitButton
  } = formElements;
  const form = event.currentTarget;
  const buildBookingMessage = await bookingCorePromise;
  const data = new FormData(form);
  const translate = window.silauI18n.t;
  const serviceLabel = serviceSelect.selectedOptions[0].textContent;
  const fleetLabel = fleetSelect.selectedOptions[0].textContent;
  const date = formatBookingDate(data.get('date'));

  let message;
  if (buildBookingMessage) {
    try {
      message = buildBookingMessage(
        translate('whatsappTemplate'),
        data.get('name'),
        data.get('service'),
        serviceLabel,
        data.get('fleet'),
        fleetLabel,
        data.get('fleetCategory'),
        data.get('passengers') || '',
        translate('passengerDetails'),
        data.get('pickup'),
        data.get('destination'),
        date,
        data.get('phone')
      );
    } catch (error) {
      console.error('Could not prepare the booking request with Rust.', error);
      submitButton.setCustomValidity(translate('bookingInvalid'));
      bookingForm.reportValidity();
      return;
    }
  } else {
    message = buildFallbackBookingMessage(data, serviceLabel, fleetLabel, date, translate);
  }

  submitButton.setCustomValidity('');
  window.open(
    `https://wa.me/6285211424202?text=${encodeURIComponent(message)}`,
    '_blank',
    'noopener,noreferrer'
  );
}

function formatBookingDate(value) {
  return new Intl.DateTimeFormat(window.silauI18n.language, { dateStyle: 'long' })
    .format(new Date(`${value}T00:00:00`));
}

function buildFallbackBookingMessage(data, serviceLabel, fleetLabel, date, translate) {
  const passengerDetails = data.get('fleetCategory') === 'bus'
    ? translate('passengerDetails').replace('{count}', data.get('passengers'))
    : '';
  const templateValues = {
    name: data.get('name'),
    service: serviceLabel,
    fleet: fleetLabel,
    passengerDetails,
    pickup: data.get('pickup'),
    destination: data.get('destination'),
    date,
    phone: data.get('phone')
  };

  return translate('whatsappTemplate').replace(
    /\{(\w+)\}/g,
    (_, key) => templateValues[key] ?? ''
  );
}

function initializeGallery() {
  const galleryDialog = document.querySelector('.gallery-dialog');
  const galleryCollections = document.querySelector('.gallery-collections');
  const fleetPhotoDetail = document.querySelector('.fleet-photo-detail');
  const fleetPhotoTitle = document.getElementById('fleet-photo-title');
  const fleetPhotoGrid = document.querySelector('[data-fleet-photos]');
  const fleetPhotoBack = document.querySelector('[data-back-to-collections]');
  let activeFleetTrigger = null;
  let returnToCollection = true;

  const fleetPhotos = {
    'bus-abu-abu': {
      nameKey: 'grayBus',
      photos: [
        { src: 'assets/images/bus/gray-bus-side.jpeg', altKey: 'altGrayBusSide', captionKey: 'photoSide' },
        { src: 'assets/images/bus/gray-bus-front.jpeg', altKey: 'altGrayBusFront', captionKey: 'photoFront' },
        { src: 'assets/images/bus/gray-bus-angle.jpeg', altKey: 'altGrayBusThreeQuarter', captionKey: 'photoThreeQuarter' }
      ]
    },
    'medium-bus': {
      nameKey: 'mediumBus',
      photos: [
        { src: 'assets/images/bus/gray-bus-side.jpeg', altKey: 'altMediumBusSide', captionKey: 'photoSide' },
        { src: 'assets/images/bus/gray-bus-front.jpeg', altKey: 'altMediumBusFront', captionKey: 'photoFront' },
        { src: 'assets/images/bus/gray-bus-angle.jpeg', altKey: 'altMediumBusThreeQuarter', captionKey: 'photoThreeQuarter' }
      ]
    },
    'big-bus': {
      nameKey: 'bigBus',
      photos: [{ src: 'assets/images/bus/private-coach.jpg', altKey: 'altBigBus', captionKey: 'photo1' }]
    },
    'executive-bus': {
      nameKey: 'executiveBus',
      photos: [{ src: 'assets/images/bus/gray-bus-angle.jpeg', altKey: 'altExecutiveBus', captionKey: 'photo1' }]
    },
    'private-coach': {
      nameKey: 'privateCoach',
      photos: [{ src: 'assets/images/bus/private-coach.jpg', altKey: 'altPrivateCoach', captionKey: 'photo1' }]
    },
    'truck-hitam': {
      nameKey: 'truckBlack',
      photos: [{ src: 'assets/images/truck/black-1.jpg', altKey: 'altTruckBlack', captionKey: 'photo1' }]
    },
    'truck-gold': {
      nameKey: 'truckGold',
      photos: [
        { src: 'assets/images/truck/gold-1.jpg', altKey: 'altTruckGold', captionKey: 'photo1' },
        { src: 'assets/images/truck/gold-2.jpg', altKey: 'altTruckGold', captionKey: 'photo2' }
      ]
    },
    'truck-hijau': {
      nameKey: 'truckGreen',
      photos: [{ src: 'assets/images/truck/green.jpg', altKey: 'altTruckGreen', captionKey: 'photo1' }]
    },
    'truck-lime': {
      nameKey: 'truckLime',
      photos: [{ src: 'assets/images/truck/lime.jpg', altKey: 'altTruckLime', captionKey: 'photo1' }]
    },
    'truck-marun': {
      nameKey: 'truckMaroon',
      photos: [
        { src: 'assets/images/truck/maroon-1.jpg', altKey: 'altTruckMaroon', captionKey: 'photo1' },
        { src: 'assets/images/truck/maroon-2.jpg', altKey: 'altTruckMaroon', captionKey: 'photo2' }
      ]
    },
    'truck-ungu': {
      nameKey: 'truckPurple',
      photos: [
        { src: 'assets/images/truck/purple-1.jpg', altKey: 'altTruckPurple', captionKey: 'photo1' },
        { src: 'assets/images/truck/purple-2.jpg', altKey: 'altTruckPurple', captionKey: 'photo2' }
      ]
    },
    'truck-toska': {
      nameKey: 'truckTurquoise',
      photos: [
        { src: 'assets/images/truck/tosca-1.jpg', altKey: 'altTruckTurquoise', captionKey: 'photo1' },
        { src: 'assets/images/truck/tosca-2.jpg', altKey: 'altTruckTurquoise', captionKey: 'photo2' }
      ]
    },
    'truck-putih': {
      nameKey: 'truckWhite',
      photos: [{ src: 'assets/images/truck/white-1.jpg', altKey: 'altTruckWhite', captionKey: 'photo1' }]
    }
  };

  document.querySelector('[data-open-gallery]').addEventListener('click', () => {
    fleetPhotoDetail.hidden = true;
    galleryCollections.hidden = false;
    galleryDialog.showModal();
  });

  document.querySelector('[data-close-gallery]').addEventListener('click', () => galleryDialog.close());

  document.querySelectorAll('[data-fleet-detail]').forEach(trigger => {
    trigger.addEventListener('click', () => {
      const fleet = fleetPhotos[trigger.dataset.fleetDetail];
      if (!fleet) throw new Error(`Unknown fleet photo group: ${trigger.dataset.fleetDetail}`);

      returnToCollection = galleryDialog.contains(trigger);
      if (!galleryDialog.open) galleryDialog.showModal();
      activeFleetTrigger = trigger;
      fleetPhotoTitle.textContent = window.silauI18n.t(fleet.nameKey);
      renderFleetPhotos(fleetPhotoGrid, fleet.photos);
      galleryCollections.hidden = true;
      fleetPhotoDetail.hidden = false;
      fleetPhotoBack.focus();
    });
  });

  fleetPhotoBack.addEventListener('click', () => {
    fleetPhotoDetail.hidden = true;
    if (returnToCollection) {
      galleryCollections.hidden = false;
      activeFleetTrigger.focus();
    } else {
      galleryDialog.close();
      activeFleetTrigger.focus();
    }
  });

  galleryDialog.addEventListener('click', event => {
    if (event.target === galleryDialog) galleryDialog.close();
  });
}

function renderFleetPhotos(grid, photos) {
  grid.replaceChildren();

  for (let index = 0; index < 3; index += 1) {
    const figure = document.createElement('figure');
    const photo = photos[index];

    if (photo) {
      const image = document.createElement('img');
      image.src = photo.src;
      image.alt = window.silauI18n.t(photo.altKey);
      figure.append(image);
    } else {
      const placeholder = document.createElement('div');
      placeholder.className = 'gallery-photo-placeholder';
      placeholder.textContent = window.silauI18n.t('photoUnavailable');
      figure.append(placeholder);
    }

    const caption = document.createElement('figcaption');
    caption.textContent = window.silauI18n.t(photo ? photo.captionKey : `photo${index + 1}`);
    figure.append(caption);
    grid.append(figure);
  }
}

restoreScrollPositionOnReload();
initializeSiteLoader();
initializeNavigation();
initializeBookingForm();
initializeGallery();
