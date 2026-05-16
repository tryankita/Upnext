(function () {
    var API = 'https://api.tvmaze.com';
    var STORAGE_KEY = 'upnext_shows';

    var savedShows = loadShows();
    var showDataCache = {};
    var episodeCache = {};
    var calendarMonth = new Date().getMonth();
    var calendarYear = new Date().getFullYear();
    var activeFilter = 'all';
    var searchTimer = null;

    var $grid = document.getElementById('shows-grid');

    var $modal = document.getElementById('search-modal');
    var $searchInput = document.getElementById('search-input');
    var $searchResults = document.getElementById('search-results');
    var $calGrid = document.getElementById('calendar-grid');
    var $calLabel = document.getElementById('cal-month-label');
    var $toasts = document.getElementById('toast-container');

    function loadShows() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }

    function saveShows() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(savedShows));
    }

    function isShowSaved(id) {
        for (var i = 0; i < savedShows.length; i++) {
            if (savedShows[i] === id) return true;
        }
        return false;
    }

    function toast(msg) {
        var el = document.createElement('div');
        el.className = 'toast';
        el.textContent = msg;
        $toasts.appendChild(el);
        setTimeout(function () {
            el.classList.add('out');
            setTimeout(function () { el.remove(); }, 250);
        }, 2500);
    }

    function fetchJSON(url) {
        return fetch(url).then(function (res) {
            if (!res.ok) throw new Error(res.status);
            return res.json();
        });
    }

    function fetchShowData(id) {
        if (showDataCache[id]) {
            return Promise.resolve(showDataCache[id]);
        }
        return fetchJSON(API + '/shows/' + id + '?embed=nextepisode').then(function (data) {
            showDataCache[id] = data;
            return data;
        });
    }

    function fetchEpisodes(id) {
        if (episodeCache[id]) {
            return Promise.resolve(episodeCache[id]);
        }
        return fetchJSON(API + '/shows/' + id + '/episodes').then(function (eps) {
            episodeCache[id] = eps;
            return eps;
        });
    }

    function searchShows(query) {
        return fetchJSON(API + '/search/shows?q=' + encodeURIComponent(query));
    }

    function stripTags(html) {
        var tmp = document.createElement('div');
        tmp.innerHTML = html || '';
        return tmp.textContent || '';
    }

    function formatStatus(status) {
        if (!status) return 'tbd';
        var s = status.toLowerCase();
        if (s === 'running') return 'running';
        if (s === 'ended') return 'ended';
        return 'tbd';
    }

    function getCountdown(airdate, airtime) {
        var target;
        if (airtime) {
            target = new Date(airdate + 'T' + airtime);
        } else {
            target = new Date(airdate + 'T00:00:00');
        }
        var now = new Date();
        var diff = target.getTime() - now.getTime();
        if (diff <= 0) return null;

        var days = Math.floor(diff / 86400000);
        var hrs = Math.floor((diff % 86400000) / 3600000);
        var mins = Math.floor((diff % 3600000) / 60000);
        var secs = Math.floor((diff % 60000) / 1000);
        return { days: days, hrs: hrs, mins: mins, secs: secs, total: diff };
    }

    function pad(n) {
        return n < 10 ? '0' + n : '' + n;
    }

    function buildCard(show) {
        var card = document.createElement('div');
        card.className = 'show-card';
        card.setAttribute('data-id', show.id);

        var statusClass = formatStatus(show.status);
        var statusLabel = show.status || 'TBD';
        var posterSrc = (show.image && show.image.medium) || '';
        var genres = (show.genres || []).slice(0, 2).join(', ');
        var network = '';
        if (show.network) network = show.network.name;
        else if (show.webChannel) network = show.webChannel.name;

        var nextEp = show._embedded && show._embedded.nextepisode;

        var html = '<div class="card-top">';
        if (posterSrc) {
            html += '<img class="card-poster" src="' + posterSrc + '" alt="" loading="lazy">';
        } else {
            html += '<div class="card-poster"></div>';
        }
        html += '<div class="card-info">';
        html += '<div class="card-title" title="' + show.name + '">' + show.name + '</div>';
        html += '<div class="card-meta">';
        if (network) html += '<span>' + network + '</span>';
        if (network && genres) html += '<span class="sep"></span>';
        if (genres) html += '<span>' + genres + '</span>';
        html += '</div>';
        html += '</div></div>';
        card.innerHTML = html;
        return card;
    }

    function addShow(id) {
        if (isShowSaved(id)) {
            toast('Already tracking this show');
            return;
    }
        savedShows.push(id);
        saveShows();
        delete showDataCache[id];
        renderShows();
        toast('Show added!');
        loadAllEpisodes();
}

    function removeShow(id) {
        savedShows = savedShows.filter(function (s) { return s !== id; });
        saveShows();
        delete showDataCache[id];
        delete episodeCache[id];
        var card = $grid.querySelector('[data-id="' + id + '"]');
        if (card) {
            card.style.transition = '0.25s ease';
            card.style.opacity = '0';
            card.style.transform = 'scale(0.95)';
            setTimeout(function () {
                card.remove();
                if (savedShows.length === 0) renderShows();
            }, 250);
        }
        toast('Show removed');
        renderCalendar();
    }


    document.getElementById('add-show-btn').addEventListener('click', function () {
        $modal.classList.add('open');
        $searchInput.value = '';
        $searchResults.innerHTML = '';
        setTimeout(function () { $searchInput.focus(); }, 100);
    });

    document.getElementById('export-btn').addEventListener('click', function () {
        var data = JSON.stringify(savedShows, null, 2);
        var blob = new Blob([data], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'upnext-shows.json';
        a.click();
        URL.revokeObjectURL(url);
        toast('Shows exported');
    });

    document.getElementById('import-btn').addEventListener('click', function () {
        document.getElementById('import-file').click();
    });

    function init() {
        renderShows();
        loadAllEpisodes().then(function () {
            renderCalendar();
        });
        setTimeout(updateCountdowns, 500);
    }

    init();
})();