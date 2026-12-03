/**
 * Search Bar Module
 * Configurable search that redirects to preferred search engine
 */

/**
 * Available search engines
 */
const SEARCH_ENGINES = {
  duckduckgo: {
    name: 'DuckDuckGo',
    url: 'https://duckduckgo.com/?q='
  },
  google: {
    name: 'Google',
    url: 'https://www.google.com/search?q='
  },
  bing: {
    name: 'Bing',
    url: 'https://www.bing.com/search?q='
  },
  ecosia: {
    name: 'Ecosia',
    url: 'https://www.ecosia.org/search?q='
  },
  brave: {
    name: 'Brave',
    url: 'https://search.brave.com/search?q='
  }
};

const SEARCH_PLACEHOLDER_INLINE = 'Search... (Press /)';
const SEARCH_PLACEHOLDER_SPOTLIGHT = 'Search...';

/**
 * Initialize the search bar functionality
 */
function initSearchBar() {
  const form = document.getElementById('search-form');
  const input = document.getElementById('search-input');
  const container = document.getElementById('search-container');
  
  if (!form || !input || !container) return;
  
  // Check if search is enabled in settings
  updateSearchVisibility();
  
  // Handle form submission
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    performSearch();
  });
  
  // Handle keyboard shortcuts
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isSpotlightOpen()) {
        closeSpotlight();
      } else {
        input.blur();
        input.value = '';
      }
    }
  });

  // Clicking the backdrop dismisses spotlight, clicking the bar itself does not
  container.addEventListener('click', (e) => {
    if (isSpotlightOpen() && e.target === container) {
      closeSpotlight();
    }
  });

  // Focus search on '/' key (common pattern)
  document.addEventListener('keydown', (e) => {
    // Only if not already focused on an input and no modal or gallery is in the way
    if (e.key === '/' && 
        document.activeElement.tagName !== 'INPUT' && 
        document.activeElement.tagName !== 'TEXTAREA' &&
        !modal_active &&
        !isGalleryOpen()) {
      if (user_settings.show_search === false) return;
      e.preventDefault();
      if (isSpotlightEnabled()) {
        openSpotlight();
      } else {
        input.focus();
      }
    }
  });
}

/**
 * Perform the search with current query
 */
function performSearch() {
  const input = document.getElementById('search-input');
  const query = input.value.trim();
  
  if (!query) return;
  
  const engineKey = user_settings.search_engine || 'duckduckgo';
  const engine = SEARCH_ENGINES[engineKey] || SEARCH_ENGINES.duckduckgo;
  
  const searchUrl = engine.url + encodeURIComponent(query);

  if (user_settings.search_new_tab) {
    // A new tab shouldn't keep a reference back to the dashboard
    window.open(searchUrl, '_blank', 'noopener');
    // The dashboard stays put this time, so put the bar back how we found it
    if (isSpotlightOpen()) {
      closeSpotlight();
    } else {
      input.value = '';
      input.blur();
    }
  } else {
    window.location.href = searchUrl;
  }
}

/**
 * Whether the search bar should stay hidden until '/' summons it
 * @returns {boolean}
 */
function isSpotlightEnabled() {
  return user_settings.use_spotlight === true && user_settings.show_search !== false;
}

/**
 * Whether the spotlight overlay is currently on screen
 * @returns {boolean}
 */
function isSpotlightOpen() {
  const container = document.getElementById('search-container');
  return !!container && container.classList.contains('spotlight-open');
}

/**
 * Whether the gallery modal is covering the dashboard
 * @returns {boolean}
 */
function isGalleryOpen() {
  return typeof gallerySystem !== 'undefined' && gallerySystem.isOpen === true;
}

/**
 * Summons the spotlight overlay and puts the cursor in it
 */
function openSpotlight() {
  const container = document.getElementById('search-container');
  const input = document.getElementById('search-input');
  if (!container || !input || isSpotlightOpen()) return;

  container.classList.add('spotlight-open');
  container.style.display = 'flex';
  input.focus();
}

/**
 * Dismisses the spotlight overlay and clears whatever was typed
 */
function closeSpotlight() {
  const container = document.getElementById('search-container');
  const input = document.getElementById('search-input');
  if (!container) return;

  container.classList.remove('spotlight-open');
  if (isSpotlightEnabled()) {
    container.style.display = 'none';
  }
  if (input) {
    input.value = '';
    input.blur();
  }
}

/**
 * Update search bar visibility based on settings
 * Three states: off entirely, inline in the showcase, or armed for spotlight
 */
function updateSearchVisibility() {
  const container = document.getElementById('search-container');
  const input = document.getElementById('search-input');
  if (!container) return;

  // A mode change must never leave an overlay stranded on screen
  container.classList.remove('spotlight-open');

  if (user_settings.show_search === false) {
    container.style.display = 'none';
  } else if (isSpotlightEnabled()) {
    // Stays in the DOM, out of sight, until '/' summons it
    container.style.display = 'none';
  } else {
    container.style.display = 'flex';
  }

  if (input) {
    input.value = '';
    input.placeholder = isSpotlightEnabled()
      ? SEARCH_PLACEHOLDER_SPOTLIGHT
      : SEARCH_PLACEHOLDER_INLINE;
  }
}

/**
 * Get list of search engine options for settings dropdown
 * @returns {Array} Array of {value, label} objects
 */
function getSearchEngineOptions() {
  return Object.entries(SEARCH_ENGINES).map(([key, engine]) => ({
    value: key,
    label: engine.name
  }));
}
