const TRACK_MANIFEST_PATH = 'assets/data/tracks.json';
const ARTIST_MANIFEST_PATH = 'assets/data/artists.json';
const SNEAK_PEEK_MANIFEST_PATH = 'assets/data/sneak-peeks.json';
const CONNECTIONS_MANIFEST_PATH = 'assets/data/connections.json';
const DEFAULT_ARTIST_ID = 'ivoleus-balam';
const PRIMARY_CATEGORIES = [
  { id: 'urban', label: 'Urban' },
  { id: 'latin', label: 'Latin' },
  { id: 'roots', label: 'Roots' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'nerdcore', label: 'Nerdcore' },
  { id: 'pop', label: 'Pop' },
  { id: 'culture', label: 'Culture' }
];
const DEFAULT_ARTIST = {
  id: DEFAULT_ARTIST_ID,
  name: 'Ivoleus Balam',
  cover: 'assets/images/ivoleus.png',
  coverAlt: 'Ivoleus Balam artist artwork',
  description: 'Pop fusion, Latin, urban, nerdcore, and culturally inspired releases.',
  isPrimary: true
};
const DEFAULT_HERO_TITLE = 'Out of My Body';
const DEFAULT_HERO_META = 'Pop fusion - Released this Friday';
const DEFAULT_HERO_COVER = 'assets/images/logo.png';
const DEFAULT_HERO_COVER_ALT = 'Ivoleus Balam logo';

let vaultTracks = [];
let vaultConnections = [];
let activeVaultConnectionId = '';
let vaultFilter = 'featured';
let vaultSearchQuery = '';
let vaultYearFilter = 'all';
let vaultGenreFilter = 'all';
let vaultArtists = [DEFAULT_ARTIST];
let vaultArtistFilter = DEFAULT_ARTIST_ID;
let vaultCategoryFilter = 'all';
const revealedTrackIds = new Set();
let lastVaultColumnCount = null;
let youtubeIframeApiPromise = null;
let cardYoutubePlayerCounter = 0;
const initializedCardYoutubeFrames = new WeakSet();

initSite();

function initSite() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onSiteReady, { once: true });
    return;
  }

  onSiteReady();
}

function onSiteReady() {
  document.addEventListener('click', handleVaultDocumentClick);
  setupVaultControls();
  window.addEventListener('resize', handleVaultResponsiveResize, { passive: true });
  loadTrackManifest();
  loadSneakPeekManifest();
  setupDropForm();
}

async function loadTrackManifest() {
  const grid = document.getElementById('vault-grid');
  const resultsCount = document.getElementById('vault-results-count');
  if (!grid) return;

  try {
    const [trackResponse, artistResponse, connectionsResponse] = await Promise.all([
      fetch(TRACK_MANIFEST_PATH),
      fetch(ARTIST_MANIFEST_PATH).catch((error) => {
        console.warn('Artist manifest could not be requested:', error);
        return null;
      }),
      fetch(CONNECTIONS_MANIFEST_PATH).catch((error) => {
        console.warn('Connections manifest could not be requested:', error);
        return null;
      })
    ]);

    if (!trackResponse.ok) {
      throw new Error(`Track manifest could not be loaded: ${trackResponse.status}`);
    }

    const data = await trackResponse.json();
    const tracks = Array.isArray(data) ? data : data.tracks;

    if (!Array.isArray(tracks) || tracks.length === 0) {
      throw new Error('Track manifest is empty');
    }

    if (artistResponse?.ok) {
      try {
        const artistData = await artistResponse.json();
        const artists = Array.isArray(artistData) ? artistData : artistData.artists;
        vaultArtists = Array.isArray(artists) && artists.length ? artists : [DEFAULT_ARTIST];
      } catch (error) {
        vaultArtists = [DEFAULT_ARTIST];
        console.warn('Artist manifest could not be parsed:', error);
      }
    } else {
      vaultArtists = [DEFAULT_ARTIST];
      console.warn(`Artist manifest could not be loaded: ${artistResponse?.status || 'unavailable'}`);
    }

    vaultTracks = tracks;
    if (connectionsResponse?.ok) {
      try {
        const connectionData = await connectionsResponse.json();
        const connections = Array.isArray(connectionData) ? connectionData : connectionData.connections;
        vaultConnections = Array.isArray(connections) ? connections : [];
      } catch (error) {
        vaultConnections = [];
        console.warn('Connections manifest could not be parsed:', error);
      }
    }
    normalizeVaultSelections();
    applyVaultUrlState();
    populateVaultFilterOptions();
    renderVaultGrid();
  } catch (error) {
    grid.innerHTML = '<p class="vault-loading">Unable to load releases right now.</p>';
    if (resultsCount) {
      resultsCount.textContent = 'Unable to load releases right now.';
    }
    console.error('Error loading track manifest:', error);
  }
}

async function loadSneakPeekManifest() {
  const scheduledAdContainer = document.getElementById('scheduled-artist-ad');
  const allAdsGrid = document.getElementById('all-sneak-peeks-grid');
  const section = document.getElementById('sneak-peek-section');
  const allAdsLink = document.getElementById('sneak-peek-all-ads');

  if (!scheduledAdContainer && !allAdsGrid) return;

  try {
    const [sneakResponse, artistResponse] = await Promise.all([
      fetch(SNEAK_PEEK_MANIFEST_PATH),
      fetch(ARTIST_MANIFEST_PATH)
    ]);

    if (!sneakResponse.ok) {
      throw new Error(`Sneak peek manifest could not be loaded: ${sneakResponse.status}`);
    }

    const sneakData = await sneakResponse.json();
    const sneakPeeks = Array.isArray(sneakData) ? sneakData : sneakData.sneakPeeks;
    const activeSneakPeeks = Array.isArray(sneakPeeks)
      ? sneakPeeks.filter((sneakPeek) => sneakPeek && sneakPeek.active !== false)
      : [];
    const artists = artistResponse?.ok ? await artistResponse.json() : { artists: [] };
    const artistRecords = Array.isArray(artists) ? artists : artists.artists;

    if (allAdsGrid) {
      allAdsGrid.innerHTML = activeSneakPeeks.length
        ? activeSneakPeeks.map((sneakPeek) => renderSneakPeekCard(sneakPeek, artistRecords)).join('')
        : '<p class="sneak-peek-empty">There are no active artist ads right now.</p>';
    }

    if (!scheduledAdContainer) return;

    if (!activeSneakPeeks.length) {
      if (section) section.hidden = true;
      return;
    }

    const scheduledSelection = selectScheduledArtistAd(activeSneakPeeks);
    scheduledAdContainer.innerHTML = renderSneakPeekCard(
      scheduledSelection.sneakPeek,
      artistRecords,
      { statusLabel: scheduledSelection.statusLabel }
    );

    if (section) section.hidden = false;
    const activeArtistCount = new Set(activeSneakPeeks.map((sneakPeek) => sneakPeek.artistId || sneakPeek.artistName)).size;
    if (allAdsLink) allAdsLink.hidden = activeArtistCount <= 7;
  } catch (error) {
    if (section) section.hidden = true;
    if (allAdsGrid) {
      allAdsGrid.innerHTML = '<p class="sneak-peek-empty">Artist ads are unavailable right now.</p>';
    }
    console.error('Error loading sneak peek manifest:', error);
  }
}

function selectScheduledArtistAd(sneakPeeks) {
  const today = new Date().getDay();
  const todaySneakPeek = sneakPeeks.find((sneakPeek) => getSneakPeekDayIndex(sneakPeek.adDay || sneakPeek.day) === today);
  if (todaySneakPeek) {
    return {
      sneakPeek: todaySneakPeek,
      statusLabel: getSneakPeekReleaseLabel(todaySneakPeek, true)
    };
  }

  const nextSneakPeek = sneakPeeks
    .map((sneakPeek) => ({
      sneakPeek,
      daysAway: getDaysUntilSneakPeek(sneakPeek.adDay || sneakPeek.day, today)
    }))
    .filter((entry) => entry.daysAway > 0)
    .sort((left, right) => left.daysAway - right.daysAway)[0];

  return {
    sneakPeek: nextSneakPeek?.sneakPeek || sneakPeeks[0],
    statusLabel: getSneakPeekReleaseLabel(nextSneakPeek?.sneakPeek || sneakPeeks[0], false)
  };
}

function getSneakPeekReleaseLabel(sneakPeek, isCurrentAdDay) {
  const releaseDay = String(sneakPeek?.releaseDay || '').trim();
  const releaseDate = formatSneakPeekReleaseDate(sneakPeek?.releaseDate);
  const dayLabel = releaseDay ? `${releaseDay}'s` : "Friday's";
  const dateLabel = releaseDate ? ` - ${releaseDate}` : '';

  return `${isCurrentAdDay ? 'This' : 'Upcoming'} ${dayLabel} Release Ad${dateLabel}`;
}

function formatSneakPeekReleaseDate(releaseDate) {
  if (!releaseDate) return '';

  const parsed = parseReleaseDate(releaseDate);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }).format(parsed);
}

function getDaysUntilSneakPeek(day, today) {
  const dayIndex = getSneakPeekDayIndex(day);
  if (dayIndex < 0) return Number.POSITIVE_INFINITY;
  return (dayIndex - today + 7) % 7 || 7;
}

function getSneakPeekDayIndex(day) {
  if (Number.isInteger(day) && day >= 0 && day <= 6) return day;

  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
    .indexOf(String(day || '').trim().toLowerCase());
}

function formatSneakPeekDay(day) {
  const dayIndex = getSneakPeekDayIndex(day);
  if (dayIndex < 0) return 'Scheduled';

  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dayIndex];
}

function getSneakPeekArtist(sneakPeek, artists) {
  const artistRecords = Array.isArray(artists) ? artists : [];
  return artistRecords.find((artist) => artist.id === sneakPeek.artistId) || {
    name: sneakPeek.artistName || 'Featured Artist'
  };
}

function renderSneakPeekCard(sneakPeek, artists, options = {}) {
  const artist = getSneakPeekArtist(sneakPeek, artists);
  const title = String(sneakPeek.title || 'Artist Ad').trim();
  const dayLabel = formatSneakPeekDay(sneakPeek.adDay || sneakPeek.day);
  const statusLabel = options.statusLabel || `${dayLabel} Artist Ad`;
  const releaseTitle = String(sneakPeek.releaseTitle || '').trim();
  const youtubeId = getYoutubeId(sneakPeek.youtubeId || sneakPeek.youtubeUrl);
  const embedUrl = buildYoutubeEmbedUrl(youtubeId);
  const destination = String(sneakPeek.link || '').trim();
  const destinationLabel = String(sneakPeek.linkLabel || 'Explore Artist').trim();
  const video = embedUrl
    ? `
      <div class="sneak-peek-video-frame">
        <iframe
          src="${escapeAttribute(embedUrl)}"
          title="${escapeAttribute(`${title} by ${artist.name || 'featured artist'}`)}"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowfullscreen></iframe>
      </div>
    `
    : '<div class="sneak-peek-video-frame sneak-peek-video-placeholder">This artist ad video will appear here soon.</div>';
  const link = destination
    ? `<a class="sneak-peek-link" href="${escapeAttribute(destination)}"${/^https?:\/\//i.test(destination) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escapeHtml(destinationLabel)}</a>`
    : '';

  return `
    <article class="sneak-peek-card">
      ${video}
      <div class="sneak-peek-copy">
        <p class="sneak-peek-kicker">${escapeHtml(statusLabel)}</p>
        <p class="sneak-peek-artist">${escapeHtml(artist.name || 'Featured Artist')}</p>
        <h3>${escapeHtml(title)}</h3>
        ${releaseTitle ? `<p class="sneak-peek-release"><strong>Upcoming release:</strong> ${escapeHtml(releaseTitle)}</p>` : ''}
        <p>${escapeHtml(sneakPeek.description || 'A radio-style ad for the upcoming Friday release.')}</p>
        ${link ? `<div class="sneak-peek-actions">${link}</div>` : ''}
      </div>
    </article>
  `;
}

function setupVaultControls() {
  const searchInput = document.getElementById('vault-search-input');
  const artistSelect = document.getElementById('vault-artist-filter');
  const categorySelect = document.getElementById('vault-category-filter');
  const yearSelect = document.getElementById('vault-year-filter');
  const genreSelect = document.getElementById('vault-genre-filter');
  const resetButton = document.getElementById('vault-reset-filters');
  const filterButtons = document.querySelectorAll('.vault-filter');

  if (searchInput) {
    searchInput.addEventListener('input', (event) => {
      activeVaultConnectionId = '';
      vaultSearchQuery = String(event.target.value || '').trim().toLowerCase();
      updateVaultUrl();
      renderVaultGrid();
    });
  }

  if (artistSelect) {
    artistSelect.addEventListener('change', (event) => {
      activeVaultConnectionId = '';
      vaultArtistFilter = String(event.target.value || DEFAULT_ARTIST_ID);
      vaultCategoryFilter = 'all';
      vaultGenreFilter = 'all';
      vaultFilter = 'all';
      updateVaultFilterButtons(vaultFilter);
      populateVaultFilterOptions();
      updateVaultUrl();
      renderVaultGrid();
    });
  }

  if (categorySelect) {
    categorySelect.addEventListener('change', (event) => {
      activeVaultConnectionId = '';
      vaultCategoryFilter = String(event.target.value || 'all');
      vaultGenreFilter = 'all';
      populateVaultFilterOptions();
      renderVaultGrid();
    });
  }

  if (yearSelect) {
    yearSelect.addEventListener('change', (event) => {
      activeVaultConnectionId = '';
      vaultYearFilter = String(event.target.value || 'all');
      renderVaultGrid();
    });
  }

  if (genreSelect) {
    genreSelect.addEventListener('change', (event) => {
      activeVaultConnectionId = '';
      vaultGenreFilter = String(event.target.value || 'all');
      renderVaultGrid();
    });
  }

  if (resetButton) {
    resetButton.addEventListener('click', () => {
      activeVaultConnectionId = '';
      vaultFilter = 'featured';
      vaultSearchQuery = '';
      vaultArtistFilter = getPrimaryArtist().id;
      vaultCategoryFilter = 'all';
      vaultYearFilter = 'all';
      vaultGenreFilter = 'all';

      if (searchInput) {
        searchInput.value = '';
      }

      populateVaultFilterOptions();

      if (artistSelect) artistSelect.value = vaultArtistFilter;
      if (categorySelect) categorySelect.value = vaultCategoryFilter;
      if (yearSelect) yearSelect.value = vaultYearFilter;
      if (genreSelect) genreSelect.value = vaultGenreFilter;

      filterButtons.forEach((button) => {
        const isActive = button.dataset.filter === vaultFilter;
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });

      updateVaultUrl();
      renderVaultGrid();
    });
  }

  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      activeVaultConnectionId = '';
      vaultFilter = button.dataset.filter || 'all';
      filterButtons.forEach((otherButton) => {
        const isActive = otherButton === button;
        otherButton.classList.toggle('is-active', isActive);
        otherButton.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
      renderVaultGrid();
    });
  });
}

function applyVaultUrlState() {
  const params = new URLSearchParams(window.location.search);
  const artistParam = String(params.get('artist') || '').trim();
  const searchParam = String(params.get('q') || '').trim();
  const searchInput = document.getElementById('vault-search-input');

  if (artistParam) {
    const normalizedArtistParam = normalizeVaultValue(artistParam);
    if (normalizedArtistParam === 'all') {
      vaultArtistFilter = 'all';
      vaultFilter = 'all';
      updateVaultFilterButtons(vaultFilter);
    } else {
      const artist = vaultArtists.find((candidate) => (
        normalizeVaultValue(candidate.id) === normalizedArtistParam
        || normalizeVaultValue(candidate.name) === normalizedArtistParam
      ));
      if (artist) {
        vaultArtistFilter = String(artist.id);
        vaultFilter = 'all';
        updateVaultFilterButtons(vaultFilter);
      }
    }
  }

  vaultSearchQuery = searchParam.toLowerCase();
  if (searchInput) {
    searchInput.value = searchParam;
  }

  if (artistParam || searchParam) {
    const scrollTarget = document.getElementById('vault-artist-context')
      || document.getElementById('vault');
    if (scrollTarget) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const stickyHeader = document.querySelector('.navbar');
          const headerOffset = stickyHeader
            ? stickyHeader.getBoundingClientRect().height
            : 0;
          const targetTop = window.scrollY
            + scrollTarget.getBoundingClientRect().top
            - headerOffset
            - 12;

          window.scrollTo({
            top: Math.max(0, targetTop),
            behavior: 'smooth'
          });
        });
      });
    }
  }
}

function updateVaultUrl() {
  const url = new URL(window.location.href);
  const searchInput = document.getElementById('vault-search-input');
  const searchParam = String(searchInput?.value || '').trim();

  if (vaultArtistFilter && (vaultArtistFilter !== getPrimaryArtist().id || vaultFilter === 'all')) {
    url.searchParams.set('artist', vaultArtistFilter);
  } else {
    url.searchParams.delete('artist');
  }

  if (searchParam) {
    url.searchParams.set('q', searchParam);
  } else {
    url.searchParams.delete('q');
  }

  window.history.replaceState({}, '', url);
}

function updateVaultFilterButtons(activeFilter) {
  document.querySelectorAll('.vault-filter').forEach((button) => {
    const isActive = button.dataset.filter === activeFilter;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}

function populateVaultFilterOptions() {
  const artistSelect = document.getElementById('vault-artist-filter');
  const categorySelect = document.getElementById('vault-category-filter');
  const yearSelect = document.getElementById('vault-year-filter');
  const genreSelect = document.getElementById('vault-genre-filter');

  const primaryArtist = getPrimaryArtist();
  const orderedArtists = [
    primaryArtist,
    ...vaultArtists.filter((artist) => artist.id !== primaryArtist.id)
  ];

  if (artistSelect) {
    const artistIds = orderedArtists.map((artist) => String(artist.id || '').trim()).filter(Boolean);
    if (!artistIds.includes(vaultArtistFilter) && vaultArtistFilter !== 'all') {
      vaultArtistFilter = primaryArtist.id;
    }

    const artistOptions = orderedArtists.map((artist) => `
      <option value="${escapeAttribute(artist.id)}">${escapeHtml(artist.name || artist.id)}</option>
    `);

    if (orderedArtists.length > 1) {
      artistOptions.push('<option value="all">All Artists</option>');
    }

    artistSelect.innerHTML = artistOptions.join('');
    artistSelect.value = vaultArtistFilter;
  }

  if (categorySelect) {
    categorySelect.innerHTML = ['<option value="all">All Categories</option>']
      .concat(PRIMARY_CATEGORIES.map((category) => `
        <option value="${escapeAttribute(category.id)}">${escapeHtml(category.label)}</option>
      `))
      .join('');
    categorySelect.value = PRIMARY_CATEGORIES.some((category) => category.id === vaultCategoryFilter)
      ? vaultCategoryFilter
      : 'all';
    vaultCategoryFilter = categorySelect.value;
  }

  if (yearSelect) {
    const selectedYear = vaultYearFilter;
    const years = [...new Set(getArtistScopedTracks()
      .map((track) => getTrackYear(track))
      .filter(Boolean))]
      .sort((left, right) => Number(right) - Number(left));

    yearSelect.innerHTML = ['<option value="all">All Years</option>']
      .concat(years.map((year) => `<option value="${escapeAttribute(year)}">${escapeHtml(year)}</option>`))
      .join('');

    vaultYearFilter = years.includes(selectedYear) ? selectedYear : 'all';
    yearSelect.value = vaultYearFilter;
  }

  if (genreSelect) {
    const selectedGenre = vaultGenreFilter;
    const genres = [...new Set(getArtistScopedTracks()
      .filter((track) => vaultCategoryFilter === 'all' || getTrackCategory(track) === vaultCategoryFilter)
      .flatMap((track) => getTrackGenres(track)))]
      .sort((left, right) => left.localeCompare(right));

    genreSelect.innerHTML = ['<option value="all">All Genres</option>']
      .concat(genres.map((genre) => `<option value="${escapeAttribute(genre)}">${escapeHtml(genre)}</option>`))
      .join('');

    vaultGenreFilter = genres.some((genre) => normalizeVaultValue(genre) === normalizeVaultValue(selectedGenre))
      ? selectedGenre
      : 'all';
    genreSelect.value = vaultGenreFilter;
  }
}

function normalizeVaultSelections() {
  const primaryArtist = getPrimaryArtist();
  const artistIds = vaultArtists.map((artist) => String(artist.id || '').trim()).filter(Boolean);

  if (!artistIds.includes(vaultArtistFilter) && vaultArtistFilter !== 'all') {
    vaultArtistFilter = primaryArtist.id;
  }
}

function renderVaultGrid() {
  const grid = document.getElementById('vault-grid');
  const resultsCount = document.getElementById('vault-results-count');
  if (!grid) return;

  const activeTracks = sortTracksByReleaseDate(vaultTracks.filter((track) => track.status !== 'locked'));
  const lockedTracks = vaultTracks.filter((track) => track.status === 'locked');
  const primaryArtistTracks = activeTracks.filter((track) => getTrackArtistId(track) === getPrimaryArtist().id);
  const heroTrack = getFeaturedTrack(primaryArtistTracks.length ? primaryArtistTracks : activeTracks);
  const heroVideoTrack = getLatestMusicVideoTrack(primaryArtistTracks);

  populateHeroTrack(heroTrack, heroVideoTrack);
  renderSelectedArtist();
  renderVaultConnectionFocus();

  const focusedConnection = getActiveVaultConnection();
  let visibleTracks = focusedConnection
    ? (Array.isArray(focusedConnection.trackIds) ? focusedConnection.trackIds : [])
      .map((id) => vaultTracks.find((track) => track.id === id))
      .filter(Boolean)
    : [
      ...activeTracks.filter((track) => matchesVaultFilters(track)),
      ...lockedTracks.filter((track) => matchesVaultFilters(track))
    ];

  if (!focusedConnection && vaultFilter === 'featured') {
    visibleTracks = visibleTracks.slice(0, getFeaturedTrackLimit(grid));
  }

  if (!visibleTracks.length) {
    grid.innerHTML = '<p class="vault-loading">No releases match your search.</p>';
    if (resultsCount) {
      resultsCount.textContent = 'No releases match your search.';
    }
    return;
  }

  grid.innerHTML = visibleTracks
    .map((track, index) => renderTrackCard(track, index, heroTrack))
    .join('');

  if (resultsCount) {
    const trackLabel = visibleTracks.length === 1 ? 'release' : 'releases';
    resultsCount.textContent = `${visibleTracks.length} ${trackLabel} shown`;
  }
}

function getTrackConnections(track) {
  const trackId = String(track?.id || '');
  return vaultConnections.filter((connection) => Array.isArray(connection.trackIds)
    && connection.trackIds.includes(trackId));
}

function getActiveVaultConnection() {
  return vaultConnections.find((connection) => connection.id === activeVaultConnectionId) || null;
}

function renderVaultConnectionFocus() {
  const focus = document.getElementById('vault-connection-focus');
  if (!focus) return;
  const connection = getActiveVaultConnection();
  if (!connection) {
    focus.hidden = true;
    focus.innerHTML = '';
    return;
  }

  const typeLabel = connection.type === 'album' ? 'Album' : 'Connected Story';
  const playlistUrl = String(connection.youtubePlaylistUrl || '').trim();
  focus.hidden = false;
  focus.innerHTML = `
    <div class="connection-focus-copy">
      <p class="vault-connection-kicker">${escapeHtml(typeLabel)}</p>
      <h3>${escapeHtml(connection.name || 'Connected releases')}</h3>
      ${connection.description ? `<p>${escapeHtml(connection.description)}</p>` : ''}
      ${playlistUrl ? `<a class="album-playlist-link" href="${escapeAttribute(playlistUrl)}" target="_blank" rel="noopener noreferrer">Listen to the full album on YouTube</a>` : ''}
    </div>
    <button class="vault-reset-btn" type="button" data-clear-connection>Back to vault</button>
  `;
}

function getVaultColumnCount(grid) {
  const computedColumns = window.getComputedStyle(grid).gridTemplateColumns;
  return computedColumns.split(/\s+/).filter(Boolean).length || 1;
}

function getFeaturedTrackLimit(grid) {
  const columnCount = getVaultColumnCount(grid);
  lastVaultColumnCount = columnCount;
  return columnCount % 2 === 0 ? 8 : 9;
}

function handleVaultResponsiveResize() {
  const grid = document.getElementById('vault-grid');
  if (!grid) return;

  const columnCount = getVaultColumnCount(grid);
  if (columnCount !== lastVaultColumnCount) {
    renderVaultGrid();
  }
}

function renderSelectedArtist() {
  const context = document.getElementById('vault-artist-context');
  if (!context) return;

  const artist = vaultArtistFilter === 'all' ? getPrimaryArtist() : getArtistById(vaultArtistFilter);
  const heading = vaultArtistFilter === 'all' ? 'All Artists' : (artist.name || 'Artist');
  const description = vaultArtistFilter === 'all'
    ? 'Browse releases from every artist in the vault.'
    : (artist.description || `Browse releases by ${artist.name || 'this artist'}.`);

  context.innerHTML = `
    <img src="${escapeAttribute(artist.cover || DEFAULT_ARTIST.cover)}" alt="${escapeAttribute(artist.coverAlt || `${heading} artwork`)}" loading="lazy">
    <div class="vault-artist-context-copy">
      <p class="vault-artist-kicker">Artist Collection</p>
      <h3>${escapeHtml(heading)}</h3>
      <p>${escapeHtml(description)}</p>
    </div>
  `;
}

function matchesVaultFilters(track) {
  const searchableText = normalizeVaultSearchText([
    track.title,
    track.albumTitle,
    getTrackArtistName(track),
    getTrackCategoryLabel(track),
    getTrackGenres(track).join(' '),
    getTrackTags(track).join(' '),
    track.week,
    getTrackYear(track),
    track.lockedLabel
  ].filter(Boolean).join(' '));
  const searchQuery = normalizeVaultSearchText(vaultSearchQuery);

  if (searchQuery && !searchableText.includes(searchQuery)) {
    return false;
  }

  if (vaultArtistFilter !== 'all' && getTrackArtistId(track) !== vaultArtistFilter) {
    return false;
  }

  if (vaultCategoryFilter !== 'all' && getTrackCategory(track) !== vaultCategoryFilter) {
    return false;
  }

  if (vaultYearFilter !== 'all' && getTrackYear(track) !== vaultYearFilter) {
    return false;
  }

  if (vaultGenreFilter !== 'all' && !getTrackGenres(track).some((genre) => (
    normalizeVaultValue(genre) === normalizeVaultValue(vaultGenreFilter)
  ))) {
    return false;
  }

  if (vaultFilter === 'featured') {
    return track.status !== 'locked' && !isTrackUpcoming(track);
  }

  if (vaultFilter === 'pinned') {
    return isPinActive(track);
  }

  if (vaultFilter === 'active') {
    return track.status !== 'locked';
  }

  if (vaultFilter === 'previews') {
    return track.status !== 'locked' && (
      isTrackUpcoming(track) || Boolean(String(track.previewAudio || '').trim())
    );
  }

  return true;
}

function getTrackYear(track) {
  const releaseTime = parseReleaseTime(track?.releaseDate);
  if (!releaseTime) return '';

  return String(new Date(releaseTime).getFullYear());
}

function getPrimaryArtist() {
  return vaultArtists.find((artist) => artist.isPrimary) || vaultArtists[0] || DEFAULT_ARTIST;
}

function getArtistById(artistId) {
  return vaultArtists.find((artist) => artist.id === artistId) || getPrimaryArtist();
}

function getTrackArtistId(track) {
  return String(track?.artistId || DEFAULT_ARTIST_ID).trim() || DEFAULT_ARTIST_ID;
}

function getTrackArtistName(track) {
  return getArtistById(getTrackArtistId(track)).name || 'Unknown Artist';
}

function getTrackCategory(track) {
  return normalizeVaultValue(track?.primaryCategory || track?.category);
}

function getTrackCategoryLabel(track) {
  const categoryId = getTrackCategory(track);
  const category = PRIMARY_CATEGORIES.find((item) => item.id === categoryId);
  return category?.label || String(track?.primaryCategory || track?.category || '').trim();
}

function getTrackGenres(track) {
  const rawGenres = Array.isArray(track?.genres) ? track.genres : [track?.genre];
  return [...new Set(rawGenres
    .map((genre) => String(genre || '').trim())
    .filter(Boolean))];
}

function getTrackGenre(track) {
  const configuredGenre = String(track?.genre || '').trim();
  return configuredGenre || getTrackGenres(track).join(' / ');
}

function getTrackTags(track) {
  const rawTags = Array.isArray(track?.tags) ? track.tags : [track?.tags];
  return [...new Set(rawTags
    .map((tag) => String(tag || '').trim())
    .filter(Boolean))];
}

function getArtistScopedTracks() {
  return vaultTracks.filter((track) => (
    vaultArtistFilter === 'all' || getTrackArtistId(track) === vaultArtistFilter
  ));
}

function normalizeVaultValue(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeVaultSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sortTracksByReleaseDate(tracks) {
  return tracks
    .map((track, index) => ({
      track,
      index,
      releaseTime: parseReleaseTime(track.releaseDate)
    }))
    .sort((left, right) => {
      if (right.releaseTime !== left.releaseTime) {
        return right.releaseTime - left.releaseTime;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.track);
}

function parseReleaseTime(releaseDate) {
  if (!releaseDate) return 0;

  const parsed = parseReleaseDate(releaseDate);
  const time = parsed.getTime();
  return Number.isNaN(time) ? 0 : time;
}

function parseReleaseDate(releaseDate) {
  const value = String(releaseDate || '').trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  return new Date(value);
}

function getFeaturedTrack(tracks) {
  const releasedTracks = tracks.filter((track) => !isTrackUpcoming(track));
  const pinnedTrack = releasedTracks.find((track) => isPinActive(track));
  if (pinnedTrack) return pinnedTrack;

  return releasedTracks.find((track) => track.featured) || releasedTracks[0] || tracks[0] || null;
}

function getLatestMusicVideoTrack(tracks) {
  return tracks.find((track) => isValidYoutubeId(track.musicVideoId)) || null;
}

function isPinActive(track) {
  const pinnedUntil = track?.pinnedUntil;
  if (!pinnedUntil) return false;

  const parsed = parseReleaseDate(pinnedUntil);
  const time = parsed.getTime();
  if (Number.isNaN(time)) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return time >= today.getTime();
}

function populateHeroTrack(track, videoTrack = null, selectedMode = 'listen') {
  const displayTrack = selectedMode === 'watch' && videoTrack ? videoTrack : track;
  const heroEyebrow = document.getElementById('hero-eyebrow');
  const heroCover = document.getElementById('hero-cover');
  const artworkWrapper = heroCover?.closest('.artwork-wrapper');
  const heroContentGate = document.getElementById('hero-content-gate');
  const heroBadge = document.getElementById('hero-badge');
  const heroTitle = document.getElementById('hero-title');
  const heroMeta = document.getElementById('hero-meta');
  const heroStreamingLinks = document.getElementById('hero-streaming-links');

  if (!displayTrack) {
    if (heroCover) {
      heroCover.src = DEFAULT_HERO_COVER;
      heroCover.alt = DEFAULT_HERO_COVER_ALT;
      heroCover.hidden = false;
    }

    artworkWrapper?.classList.remove('is-content-gated');

    if (heroContentGate) {
      heroContentGate.hidden = true;
      heroContentGate.innerHTML = '';
    }

    if (heroBadge) {
      heroBadge.textContent = 'Week 01 Single';
    }

    if (heroTitle) {
      heroTitle.textContent = DEFAULT_HERO_TITLE;
    }

    if (heroMeta) {
      heroMeta.textContent = DEFAULT_HERO_META;
    }

    if (heroEyebrow) {
      heroEyebrow.textContent = 'Official Release';
    }

    if (heroStreamingLinks) {
      heroStreamingLinks.innerHTML = renderHeroStreamingLinks({});
    }

    configureHeroPlayer(null, 'video', false, Boolean(videoTrack));

    return;
  }

  const trackTitle = displayTrack.title || DEFAULT_HERO_TITLE;
  const releaseLabel = formatReleaseDate(displayTrack.releaseDate);
  const contentNotice = getTrackContentNotice(displayTrack);
  const contentIsGated = Boolean(contentNotice && !isTrackContentRevealed(displayTrack));
  const isUpcoming = isTrackUpcoming(displayTrack);
  const trackGenre = getTrackGenre(displayTrack);
  const trackMeta = trackGenre
    ? `${trackGenre}${releaseLabel ? ` - ${isUpcoming ? 'Coming' : 'Released'} ${releaseLabel}` : ''}`
    : DEFAULT_HERO_META;

  if (heroCover) {
    heroCover.src = displayTrack.cover || DEFAULT_HERO_COVER;
    heroCover.alt = displayTrack.coverAlt || `${trackTitle} cover art`;
    heroCover.hidden = false;
  }

  artworkWrapper?.classList.toggle('is-content-gated', contentIsGated);

  if (heroContentGate) {
    heroContentGate.hidden = !contentIsGated;
    heroContentGate.innerHTML = contentIsGated
      ? renderContentGate(displayTrack, contentNotice)
      : '';
  }

  if (heroBadge) {
    heroBadge.textContent = getTrackBadgeLabel(displayTrack, 0);
  }

  if (heroTitle) {
    heroTitle.textContent = trackTitle;
  }

  if (heroMeta) {
    heroMeta.textContent = trackMeta;
  }

  if (heroEyebrow) {
    heroEyebrow.textContent = contentIsGated
      ? 'Mature Themes'
      : (isUpcoming ? 'Coming Soon Preview' : 'Official Release');
  }

  if (heroStreamingLinks) {
    heroStreamingLinks.innerHTML = contentIsGated ? '' : renderHeroStreamingLinks(displayTrack);
  }

  const playerMode = selectedMode === 'watch' && videoTrack
    ? 'watch'
    : getHeroPlaybackMode(displayTrack);
  configureHeroPlayer(displayTrack, playerMode, contentIsGated, Boolean(videoTrack?.musicVideoId));
}

function formatReleaseDate(releaseDate) {
  if (!releaseDate) return '';

  const parsed = parseReleaseDate(releaseDate);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }).format(parsed);
}

function buildYoutubeMusicUrl(value) {
  const candidate = String(value || '').trim();
  if (!isValidYoutubeId(candidate)) return '';

  return `https://music.youtube.com/watch?v=${encodeURIComponent(candidate)}`;
}

function getYoutubeId(value) {
  const candidate = String(value || '').trim();
  if (isValidYoutubeId(candidate)) return candidate;

  try {
    const url = new URL(candidate);
    const pathMatch = /^\/(?:shorts\/|embed\/|live\/)?([A-Za-z0-9_-]{11})/.exec(url.pathname);
    const queryId = url.searchParams.get('v');
    return pathMatch?.[1] || (isValidYoutubeId(queryId) ? queryId : '');
  } catch (error) {
    return '';
  }
}

function buildYoutubeEmbedUrl(value, enableJsApi = false) {
  const candidate = String(value || '').trim();
  if (!isValidYoutubeId(candidate)) return '';

  const apiParams = enableJsApi
    ? `&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`
    : '';
  return `https://www.youtube.com/embed/${encodeURIComponent(candidate)}?playsinline=1&controls=1&autoplay=0&rel=0${apiParams}`;
}

function isValidYoutubeId(value) {
  return /^[A-Za-z0-9_-]{11}$/.test(String(value || '').trim());
}

function isTrackUpcoming(track) {
  const releaseTime = parseReleaseTime(track?.releaseDate);
  if (releaseTime) return releaseTime > Date.now();

  return /coming soon|upcoming|preview/i.test(`${track?.week || ''} ${track?.status || ''}`);
}

function getTrackBadgeLabel(track, index) {
  const albumTracks = track?.albumId
    ? vaultTracks.filter((candidate) => candidate.albumId === track.albumId)
    : [];
  if (albumTracks.length && Number.isInteger(track.trackNumber)) {
    return `Track ${track.trackNumber} of ${albumTracks.length}`;
  }
  const configuredLabel = String(track?.week || '').trim();
  const isStaleComingSoonLabel = !isTrackUpcoming(track)
    && /coming soon|upcoming|preview/i.test(configuredLabel);

  if (isStaleComingSoonLabel) return 'Released';
  return configuredLabel || `WK ${String(index + 1).padStart(2, '0')}`;
}

function getTrackContentNotice(track) {
  const notice = track?.contentNotice;
  if (!notice || notice.requiresReveal !== true) return null;

  return {
    label: String(notice.label || 'Mature Themes').trim(),
    message: String(notice.message || 'This song contains suggestive themes and sexual innuendo.').trim()
  };
}

function isTrackContentRevealed(track) {
  const notice = getTrackContentNotice(track);
  if (!notice || !track?.id) return true;
  if (revealedTrackIds.has(track.id)) return true;

  try {
    return sessionStorage.getItem(`ivoleus-revealed-track:${track.id}`) === 'true';
  } catch (error) {
    return false;
  }
}

function revealTrackContent(trackId) {
  if (!trackId) return;
  revealedTrackIds.add(trackId);

  try {
    sessionStorage.setItem(`ivoleus-revealed-track:${trackId}`, 'true');
  } catch (error) {
    // The in-memory set still keeps the reveal active for this page visit.
  }
}

function renderContentGate(track, notice) {
  return `
    <div class="content-gate-copy">
      <p class="content-gate-kicker">${escapeHtml(notice.label)}</p>
      <h3>Content Notice</h3>
      <p>${escapeHtml(notice.message)}</p>
      <p>Would you like to reveal this release?</p>
      <button
        class="btn-reveal-content"
        type="button"
        data-reveal-track="${escapeAttribute(track.id)}"
        aria-label="Reveal ${escapeHtml(track.title || 'song')}">
        Reveal Song
      </button>
    </div>
  `;
}

function getHeroPlaybackMode(track) {
  const previewAudioPath = String(track?.previewAudio || '').trim();
  if (!previewAudioPath) return 'video';

  const requestedMode = String(track?.heroMode || 'auto').trim().toLowerCase();
  if (requestedMode === 'preview') return 'preview';
  if (requestedMode === 'video' && isValidYoutubeId(track?.youtubeId)) return 'video';

  return isTrackUpcoming(track) || !isValidYoutubeId(track?.youtubeId) ? 'preview' : 'video';
}

function configureHeroPlayer(track, mode, contentIsGated = false, showMediaSwitch = false) {
  const mediaSwitch = document.getElementById('hero-media-switch');
  const mediaButtons = mediaSwitch?.querySelectorAll('[data-hero-media-mode]') || [];
  const videoPlayer = document.getElementById('hero-video-player');
  const videoPlaceholder = document.getElementById('hero-video-placeholder');
  const youtubeEmbed = document.getElementById('hero-youtube-embed');
  const previewPlayer = document.getElementById('hero-preview-player');
  const previewAudio = document.getElementById('hero-preview-audio');
  const previewAudioPath = String(track?.previewAudio || '').trim();
  const selectedControl = mode === 'watch' ? 'watch' : 'listen';
  const isPreview = mode === 'preview' && previewAudioPath;
  const videoId = mode === 'watch' ? track?.musicVideoId : track?.youtubeId;
  const embedUrl = mode === 'video' || mode === 'watch'
    ? buildYoutubeEmbedUrl(videoId)
    : '';
  const hasVideo = Boolean(embedUrl);

  if (mediaSwitch) mediaSwitch.hidden = !showMediaSwitch;
  mediaButtons.forEach((button) => {
    const isSelected = button.dataset.heroMediaMode === selectedControl;
    button.classList.toggle('is-active', isSelected);
    button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });

  const videoNote = document.querySelector('.hero-video-note');
  if (videoNote) {
    videoNote.textContent = mode === 'watch'
      ? (track?.musicVideoLabel || `${track?.title || 'Track'} music video teaser`)
      : '';
    videoNote.hidden = !videoNote.textContent;
  }

  if (contentIsGated) {
    if (videoPlayer) videoPlayer.hidden = true;
    if (videoPlaceholder) videoPlaceholder.hidden = true;
    if (previewPlayer) previewPlayer.hidden = true;
    if (previewAudio) {
      previewAudio.pause();
      previewAudio.removeAttribute('src');
      previewAudio.load();
    }
    if (youtubeEmbed) youtubeEmbed.removeAttribute('src');
    return;
  }

  if (videoPlayer) {
    videoPlayer.hidden = !hasVideo;
  }

  if (videoPlaceholder) {
    videoPlaceholder.hidden = Boolean(isPreview) || hasVideo;
  }

  if (previewPlayer) {
    previewPlayer.hidden = !isPreview;
  }

  if (isPreview) {
    if (youtubeEmbed) {
      youtubeEmbed.removeAttribute('src');
    }
    if (previewAudio && previewAudio.getAttribute('src') !== previewAudioPath) {
      previewAudio.src = previewAudioPath;
      previewAudio.load();
    }
    if (previewAudio) {
      previewAudio.setAttribute('aria-label', `${track.title || DEFAULT_HERO_TITLE} preview`);
    }
    return;
  }

  if (previewAudio) {
    previewAudio.pause();
    previewAudio.removeAttribute('src');
    previewAudio.load();
  }

  if (youtubeEmbed) {
    if (youtubeEmbed.getAttribute('src') !== embedUrl) {
      youtubeEmbed.src = embedUrl;
    }
  }

}

function renderHeroStreamingLinks(track) {
  const providers = [
    {
      className: 'spotify',
      label: 'Spotify',
      href: track.spotifyUrl || ''
    },
    {
      className: 'youtube',
      label: 'YouTube Music',
      href: track.youtubeMusicUrl || buildYoutubeMusicUrl(track.youtubeId)
    },
    {
      className: 'apple',
      label: 'Apple Music',
      href: track.appleMusicUrl || ''
    },
    {
      className: 'amazon',
      label: 'Amazon Music',
      href: track.amazonPurchaseUrl || ''
    },
    {
      className: 'hyperfollow',
      label: 'HyperFollow',
      href: track.hyperfollowUrl || ''
    }
  ];

  const album = getTrackConnections(track).find((connection) => connection.type === 'album' && connection.youtubePlaylistUrl);
  return providers.map(renderProviderLink).join('') + (album
    ? `<a class="btn-stream youtube" href="${escapeAttribute(album.youtubePlaylistUrl)}" target="_blank" rel="noopener noreferrer">Full album on YouTube</a>`
    : '');
}

function renderProviderLink(provider) {
  if (provider.href) {
    return `
      <a href="${escapeAttribute(provider.href)}" class="btn-stream ${provider.className}" target="_blank" rel="noopener noreferrer">
        ${escapeHtml(provider.label)}
      </a>
    `;
  }

  return `
    <span class="btn-stream ${provider.className} is-placeholder" aria-disabled="true">
      ${escapeHtml(provider.label)} Coming Soon
    </span>
  `;
}

function renderTrackStreamingLinks(track) {
  const connections = getTrackConnections(track);
  const providers = [
    { className: 'spotify', label: 'Spotify', href: track.spotifyUrl || '', icon: '♪' },
    { className: 'youtube', label: 'YouTube Music', href: track.youtubeMusicUrl || buildYoutubeMusicUrl(track.youtubeId), icon: '▶' },
    { className: 'apple', label: 'Apple Music', href: track.appleMusicUrl || '', icon: '♫' },
    { className: 'amazon', label: 'Amazon Music', href: track.amazonPurchaseUrl || '', icon: 'a' },
    { className: 'hyperfollow', label: 'HyperFollow', href: track.hyperfollowUrl || '', icon: 'H' }
  ].filter((provider) => provider.href);

  if (!providers.length && !connections.length) return '';

  return `
    <nav class="card-streaming-links" aria-label="${escapeAttribute(`${track.title || 'Track'} streaming links`)}">
      ${providers.map((provider) => `
        <a class="card-stream-link ${provider.className}" href="${escapeAttribute(provider.href)}" target="_blank" rel="noopener noreferrer" aria-label="Listen to ${escapeAttribute(track.title || 'track')} on ${provider.label}" title="${provider.label}">
          <span aria-hidden="true">${provider.icon}</span>
        </a>
      `).join('')}
      ${connections.map((connection) => `
        <button class="card-stream-link card-connection-link" type="button" data-vault-connection="${escapeAttribute(connection.id)}" aria-label="Show connected releases: ${escapeAttribute(connection.name || connection.id)}" title="Show connected releases">
          <span class="connection-mark" aria-hidden="true"><span>C</span><i></i><b></b></span>
        </button>
      `).join('')}
    </nav>
    ${connections.filter((connection) => connection.type === 'album' && connection.youtubePlaylistUrl).map((connection) => `
      <a class="album-playlist-link" href="${escapeAttribute(connection.youtubePlaylistUrl)}" target="_blank" rel="noopener noreferrer">Full album on YouTube</a>
    `).join('')}
  `;
}

function renderTrackCard(track, index, featuredTrack) {
  const trackAnchorId = track.id ? `track-${sanitizeId(track.id)}` : '';

  if (track.status === 'locked') {
    return `
      <article${trackAnchorId ? ` id="${escapeAttribute(trackAnchorId)}" data-track-id="${escapeAttribute(track.id)}"` : ''} class="vault-card locked" aria-disabled="true">
        <div class="card-img-holder">
          <div class="lock-overlay"><span>${escapeHtml(track.lockedLabel || 'Unlocks Next Friday')}</span></div>
          <span class="week-tag">${escapeHtml(track.week || `WK ${String(index + 1).padStart(2, '0')}`)}</span>
        </div>
        <div class="card-info">
          <h3>${escapeHtml(track.title || 'Coming Soon')}</h3>
          <p class="genre">${escapeHtml(getTrackGenre(track) || 'Track coming soon')}</p>
        </div>
      </article>
    `;
  }

  const contentNotice = getTrackContentNotice(track);
  if (contentNotice && !isTrackContentRevealed(track)) {
    return renderGatedTrackCard(track, index, contentNotice);
  }

  const drawerId = `lyrics-${index + 1}`;
  const trackTitle = track.title || 'Untitled track';
  const youtubeId = String(track.youtubeId || '').trim();
  const musicVideoId = String(track.musicVideoId || '').trim();
  const cover = track.cover || 'assets/images/out_of_body_spiritual.webp';
  const coverAlt = track.coverAlt || `${trackTitle} cover art`;
  const previewAudioPath = String(track.previewAudio || '').trim();
  const lyricsPath = String(track.lyrics || '').trim();
  const isHeroTrack = isSameTrack(track, featuredTrack);
  const cardPreviewPath = isHeroTrack ? '' : previewAudioPath;
  const cardMediaOptions = [
    isValidYoutubeId(youtubeId) && {
      id: youtubeId,
      kind: 'listen',
      label: 'Listen',
      accessibleLabel: `Listen to ${trackTitle}`
    },
    isValidYoutubeId(musicVideoId) && {
      id: musicVideoId,
      kind: 'music-video',
      label: 'Music video',
      accessibleLabel: `Watch ${trackTitle} music video`
    }
  ].filter(Boolean);
  const cardMediaControls = cardMediaOptions.length
    ? `
      <div class="card-media-actions" role="group" aria-label="${escapeAttribute(`${trackTitle} media options`)}">
        ${cardMediaOptions.map((option) => `
          <button
            class="card-play-btn"
            type="button"
            data-card-media-id="${escapeAttribute(option.id)}"
            data-card-media-kind="${option.kind}"
            data-card-media-title="${escapeAttribute(trackTitle)}"
            aria-pressed="false"
            aria-label="${escapeAttribute(option.accessibleLabel)}">
            <span class="card-play-chip" aria-hidden="true">${option.label}</span>
          </button>
        `).join('')}
      </div>
    `
    : '';

  return `
    <article${trackAnchorId ? ` id="${escapeAttribute(trackAnchorId)}" data-track-id="${escapeAttribute(track.id)}"` : ''} class="vault-card${isHeroTrack ? ' active' : ''}">
      <div class="card-img-holder">
        ${cardMediaControls}
        <img src="${escapeAttribute(cover)}" alt="${escapeAttribute(coverAlt)}" loading="lazy">
        <span class="week-tag">${escapeHtml(getTrackBadgeLabel(track, index))}</span>
      </div>
      <div class="card-info">
        <h3>${escapeHtml(trackTitle)}</h3>
        ${track.albumTitle ? `<p class="card-album-title">${escapeHtml(track.albumTitle)}</p>` : ''}
        <p class="genre">${escapeHtml(getTrackGenre(track) || 'Track')}</p>
        ${renderTrackStreamingLinks(track)}
        ${cardPreviewPath ? `
          <div class="track-preview">
            <span class="track-preview-label">Preview</span>
            <audio controls preload="none" aria-label="${escapeAttribute(`${trackTitle} preview`)}" src="${escapeAttribute(previewAudioPath)}"></audio>
          </div>
        ` : ''}
        ${lyricsPath ? `
          <button
            class="btn-lyrics"
            type="button"
            data-lyrics-target="${drawerId}"
            data-lyrics-src="${escapeAttribute(lyricsPath)}"
            aria-expanded="false"
            aria-controls="${drawerId}">
            View Lyrics & Concept
          </button>
        ` : ''}
      </div>
      <div id="${drawerId}" class="lyrics-drawer" hidden>
        <h4>${escapeHtml(trackTitle)}</h4>
        <pre class="lyrics-content">Click to load lyrics...</pre>
      </div>
    </article>
  `;
}

function renderGatedTrackCard(track, index, notice) {
  const trackAnchorId = track.id ? `track-${sanitizeId(track.id)}` : '';
  const cover = track.cover || 'assets/images/out_of_body_spiritual.webp';

  return `
    <article${trackAnchorId ? ` id="${escapeAttribute(trackAnchorId)}" data-track-id="${escapeAttribute(track.id)}"` : ''} class="vault-card content-gated" aria-label="${escapeAttribute(notice.label)} release">
      <div class="card-img-holder">
        <img class="content-gated-cover" src="${escapeAttribute(cover)}" alt="" aria-hidden="true" loading="lazy">
        <div class="content-gate card-content-gate">
          ${renderContentGate(track, notice)}
        </div>
        <span class="week-tag">${escapeHtml(getTrackBadgeLabel(track, index))}</span>
      </div>
      <div class="card-info">
        <h3>${escapeHtml(notice.label)}</h3>
        <p class="genre">Reveal to view this release.</p>
      </div>
    </article>
  `;
}

function handleVaultDocumentClick(event) {
  const heroMediaButton = event.target.closest('[data-hero-media-mode]');
  if (heroMediaButton) {
    const mode = heroMediaButton.dataset.heroMediaMode;
    const artistTracks = sortTracksByReleaseDate(vaultTracks.filter((track) => (
      track.status !== 'locked' && getTrackArtistId(track) === getPrimaryArtist().id
    )));
    const heroTrack = getFeaturedTrack(artistTracks);
    const videoTrack = getLatestMusicVideoTrack(artistTracks);
    if (heroTrack) populateHeroTrack(heroTrack, videoTrack, mode);
    return;
  }

  const connectionButton = event.target.closest('[data-vault-connection]');
  if (connectionButton) {
    const connection = vaultConnections.find((item) => item.id === connectionButton.dataset.vaultConnection);
    if (!connection) return;
    activeVaultConnectionId = connection.id;
    vaultSearchQuery = '';
    const searchInput = document.getElementById('vault-search-input');
    if (searchInput) searchInput.value = '';
    vaultArtistFilter = vaultArtists.length > 1 ? 'all' : getPrimaryArtist().id;
    vaultCategoryFilter = 'all';
    vaultYearFilter = 'all';
    vaultGenreFilter = 'all';
    vaultFilter = 'all';
    populateVaultFilterOptions();
    updateVaultFilterButtons(vaultFilter);
    renderVaultGrid();
    document.getElementById('vault-connection-focus')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (event.target.closest('[data-clear-connection]')) {
    activeVaultConnectionId = '';
    renderVaultGrid();
    return;
  }

  const revealButton = event.target.closest('[data-reveal-track]');
  if (revealButton) {
    revealTrackContent(revealButton.dataset.revealTrack);
    renderVaultGrid();
    return;
  }

  const cardMediaButton = event.target.closest('[data-card-media-id]');
  if (cardMediaButton) {
    activateCardYoutubeEmbed(cardMediaButton);
    return;
  }

  const lyricsButton = event.target.closest('.btn-lyrics');
  if (lyricsButton) {
    const drawerId = lyricsButton.dataset.lyricsTarget;
    const sourcePath = lyricsButton.dataset.lyricsSrc;
    if (drawerId && sourcePath) {
      toggleAndFetchLyrics(lyricsButton, drawerId, sourcePath);
    }
    return;
  }
}

function activateCardYoutubeEmbed(button) {
  const cardImageHolder = button.closest('.card-img-holder');
  const youtubeId = button.dataset.cardMediaId;
  const mediaKind = button.dataset.cardMediaKind;
  const trackTitle = button.dataset.cardMediaTitle || 'Track';
  const embedUrl = buildYoutubeEmbedUrl(youtubeId, true);

  if (!cardImageHolder || !embedUrl) return;

  let youtubeEmbed = cardImageHolder.querySelector('.card-youtube-embed');
  if (!youtubeEmbed) {
    youtubeEmbed = document.createElement('iframe');
    youtubeEmbed.id = `card-youtube-player-${++cardYoutubePlayerCounter}`;
    youtubeEmbed.className = 'card-youtube-embed';
    youtubeEmbed.loading = 'lazy';
    youtubeEmbed.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    youtubeEmbed.allowFullscreen = true;
    cardImageHolder.insertBefore(youtubeEmbed, cardImageHolder.firstChild);
  }

  const label = mediaKind === 'music-video' ? 'music video' : 'song';
  youtubeEmbed.title = `${trackTitle} ${label}`;
  if (youtubeEmbed.getAttribute('src') !== embedUrl) youtubeEmbed.src = embedUrl;
  setCardMediaOverlayState(cardImageHolder, false);

  cardImageHolder.querySelectorAll('[data-card-media-id]').forEach((optionButton) => {
    const isSelected = optionButton === button;
    optionButton.classList.toggle('is-playing', isSelected);
    optionButton.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });

  watchCardYoutubePlayback(cardImageHolder, youtubeEmbed);
}

function ensureYoutubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeIframeApiPromise) return youtubeIframeApiPromise;

  youtubeIframeApiPromise = new Promise((resolve, reject) => {
    const previousReadyHandler = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReadyHandler === 'function') previousReadyHandler();
      resolve(window.YT);
    };

    const apiScript = document.createElement('script');
    apiScript.src = 'https://www.youtube.com/iframe_api';
    apiScript.async = true;
    apiScript.onerror = () => reject(new Error('YouTube Player API could not be loaded.'));
    document.head.appendChild(apiScript);
  });

  return youtubeIframeApiPromise;
}

function watchCardYoutubePlayback(cardImageHolder, youtubeEmbed) {
  ensureYoutubeIframeApi()
    .then((youtubeApi) => {
      if (
        !youtubeEmbed.isConnected
        || cardImageHolder.querySelector('.card-youtube-embed') !== youtubeEmbed
        || initializedCardYoutubeFrames.has(youtubeEmbed)
      ) return;

      initializedCardYoutubeFrames.add(youtubeEmbed);
      new youtubeApi.Player(youtubeEmbed.id, {
        events: {
          onReady: (event) => {
            if (cardImageHolder.querySelector('.card-youtube-embed') !== youtubeEmbed) return;
            setCardMediaOverlayState(
              cardImageHolder,
              event.target.getPlayerState() === youtubeApi.PlayerState.PLAYING
            );
          },
          onStateChange: (event) => {
            if (cardImageHolder.querySelector('.card-youtube-embed') !== youtubeEmbed) return;
            setCardMediaOverlayState(
              cardImageHolder,
              event.data === youtubeApi.PlayerState.PLAYING
            );
          }
        }
      });
    })
    .catch((error) => {
      console.warn('Vault video controls could not connect to YouTube playback:', error);
    });
}

function setCardMediaOverlayState(cardImageHolder, isPlaying) {
  const shouldHideOverlay = Boolean(isPlaying);
  cardImageHolder.classList.toggle('is-media-playing', shouldHideOverlay);
  const controls = cardImageHolder.querySelector('.card-media-actions');
  const weekTag = cardImageHolder.querySelector('.week-tag');
  if (controls) controls.hidden = shouldHideOverlay;
  if (weekTag) weekTag.hidden = shouldHideOverlay;
}

async function toggleAndFetchLyrics(button, drawerId, filePath) {
  const targetDrawer = document.getElementById(drawerId);
  if (!targetDrawer) return;

  const preContainer = targetDrawer.querySelector('.lyrics-content');
  if (!preContainer) return;

  const isOpen = !targetDrawer.hidden;

  document.querySelectorAll('.lyrics-drawer').forEach((drawer) => {
    drawer.hidden = true;
  });
  document.querySelectorAll('.btn-lyrics').forEach((otherButton) => {
    otherButton.setAttribute('aria-expanded', 'false');
  });

  if (isOpen) {
    return;
  }

  if (!targetDrawer.dataset.loaded) {
    preContainer.textContent = 'Loading lyrics...';

    try {
      const response = await fetch(filePath);
      if (!response.ok) {
        throw new Error(`Lyrics file could not be loaded: ${response.status}`);
      }

      const text = await response.text();
      preContainer.textContent = text;
      targetDrawer.dataset.loaded = 'true';
    } catch (error) {
      preContainer.textContent = 'Unable to load lyrics at this time.';
      console.error('Error fetching lyrics:', error);
    }
  }

  targetDrawer.hidden = false;
  button.setAttribute('aria-expanded', 'true');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function isSameTrack(left, right) {
  if (!left || !right) return false;

  if (left.youtubeId && right.youtubeId) {
    return left.youtubeId === right.youtubeId;
  }

  return left.title === right.title && left.week === right.week;
}

function sanitizeId(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}


function setupDropForm() {
  const scriptURL = 'https://script.google.com/macros/s/AKfycbwrtmQNN7bRaws1emSIfDgiTyfXvoo0mXcaokYx3wKR0n3NIM82WFnvQY2v9A4hsgzL/exec'; // <--- PASTE YOUR URL HERE
  const form = document.getElementById('drop-form');
  const btn = document.getElementById('submit-btn');
  const msg = document.getElementById('response-message');

  if (!form || !btn || !msg) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    // 1. Visual feedback
    btn.disabled = true;
    btn.innerText = 'Joining...';

    // 2. Prepare data
    // Using FormData makes it easy to grab all inputs by their "name" attribute
    const requestBody = new FormData(form);

    // 3. Send to Google
    fetch(scriptURL, { method: 'POST', body: requestBody })
      .then(() => {
        // Success
        btn.innerText = "You're on the list!";
        form.reset();
        msg.innerText = 'Success! Watch your inbox for the next drop.';
        msg.style.display = 'block';
        msg.style.color = '#fff';
      })
      .catch((error) => {
        // Error
        console.error('Error!', error.message);
        btn.disabled = false;
        btn.innerText = 'Join the Drop List';
        alert('Something went wrong. Please try again.');
      });
  });
}

// Dropdown Menu Interaction
document.addEventListener('DOMContentLoaded', () => {
  const dropdown = document.getElementById('external-sites-dropdown');
  const triggerBtn = document.getElementById('dropdown-trigger-btn');

  if (dropdown && triggerBtn) {
    // Toggle on click
    triggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = dropdown.classList.toggle('is-open');
      triggerBtn.setAttribute('aria-expanded', isOpen.toString());
    });

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      if (!dropdown.contains(e.target)) {
        dropdown.classList.remove('is-open');
        triggerBtn.setAttribute('aria-expanded', 'false');
      }
    });

    // Close on Escape key press
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dropdown.classList.contains('is-open')) {
        dropdown.classList.remove('is-open');
        triggerBtn.setAttribute('aria-expanded', 'false');
        triggerBtn.focus();
      }
    });
  }
});
