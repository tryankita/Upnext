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
        html += '<div class="card-status ' + statusClass + '"><span class="status-dot"></span>' + statusLabel + '</div>';
        html += '</div></div>';
        html += '</div>';
        html += '<button class="card-remove" title="Remove">';
        html += '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        html += '</button></div>';
        html += '<div class="card-countdown">';
        if (nextEp) {
            var epLabel = 'S' + pad(nextEp.season) + 'E' + pad(nextEp.number);
            html += '<div class="countdown-label">Next: <span class="countdown-ep">' + epLabel + '</span>';
            if (nextEp.name) html += ' — ' + nextEp.name;
            html += '</div>';
            html += '<div class="countdown-boxes" data-airdate="' + nextEp.airdate + '" data-airtime="' + (nextEp.airtime || '') + '">';
            html += '<div class="cd-box"><div class="cd-num cd-days">--</div><div class="cd-unit">Days</div></div>';
            html += '<div class="cd-box"><div class="cd-num cd-hrs">--</div><div class="cd-unit">Hrs</div></div>';
            html += '<div class="cd-box"><div class="cd-num cd-mins">--</div><div class="cd-unit">Min</div></div>';
            html += '<div class="cd-box"><div class="cd-num cd-secs">--</div><div class="cd-unit">Sec</div></div>';
            html += '</div>';
        } else {
            html += '<div class="countdown-none">No upcoming episodes</div>';
        }
        html += '</div>';
        card.innerHTML = html;
        card.innerHTML = html;
        card.querySelector('.card-remove').addEventListener('click', function (e) {
            e.stopPropagation();
            removeShow(show.id);
        });
        return card;
    }

    function renderShows() {
        while ($grid.firstChild) $grid.removeChild($grid.firstChild);
        if (savedShows.length === 0){
            var empty = document.createElement('div');
            empty.className = 'empty-state';
            empty.innerHTML = '<div class="empty-icon"><svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="7" width="20" height="15" rx="2"/><path d="M16 2l-4 5-4-5"/></svg></div><p class="empty-title">No shows yet</p><p class="empty-sub">Hit "Add Show" to start tracking</p>';
            $grid.appendChild(empty);
            return;
        }
        var promises = savedShows.map(function (id) {
            return fetchShowData(id);
        });
        Promise.all(promises).then(function (shows) {
            while ($grid.firstChild) $grid.removeChild($grid.firstChild);
            shows.sort(function (a, b) {
                var aNext = a._embedded && a._embedded.nextepisode;
                var bNext = b._embedded && b._embedded.nextepisode;
                if (aNext && !bNext) return -1;
                if (!aNext && bNext) return 1;
                if (aNext && bNext) {
                    return new Date(aNext.airdate) - new Date(bNext.airdate);
                }
                return a.name.localeCompare(b.name);
            });
            var fragment = document.createDocumentFragment();
            var visibleCount = 0;
            shows.forEach(function (show, idx) {
                var st = formatStatus(show.status);
                if (activeFilter !== 'all') {
                    if (activeFilter === 'airing' && st !== 'running') return;
                    if (activeFilter === 'ended' && st !== 'ended') return;
                }
                var card = buildCard(show);
                card.style.animationDelay = (visibleCount * 0.06) + 's';
                fragment.appendChild(card);
                visibleCount++;
            });
            if (visibleCount === 0) {
                var note = document.createElement('div');
                note.className = 'empty-state';
                note.innerHTML = '<p class="empty-title">Nothing here</p><p class="empty-sub">No shows match this filter</p>';
                fragment.appendChild(note);
            
            }
            $grid.appendChild(fragment);
        }).catch(function (err) {
            console.error('Failed loading shows:', err);
        });
    }
    function updateCountdowns() {
        var boxes = document.querySelectorAll('.countdown-boxes');
        boxes.forEach(function (box) {
            var date = box.getAttribute('data-airdate');
            var time = box.getAttribute('data-airtime');
            var cd = getCountdown(date, time);
            if (!cd) {
                box.querySelector('.cd-days').textContent = '0';
                box.querySelector('.cd-hrs').textContent = '0';
                box.querySelector('.cd-mins').textContent = '0';
                box.querySelector('.cd-secs').textContent = '0';
                return;
            }
            box.querySelector('.cd-days').textContent = cd.days;
            box.querySelector('.cd-hrs').textContent = pad(cd.hrs);
            box.querySelector('.cd-mins').textContent = pad(cd.mins);
            box.querySelector('.cd-secs').textContent = pad(cd.secs);
        });
    }
    setInterval(updateCountdowns, 1000);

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

    document.getElementById('import-file').addEventListener('change', function (e) {
        var file = e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (ev) {
            try {
                var ids = JSON.parse(ev.target.result);
                if (!Array.isArray(ids)) throw new Error('bad format');
                var added = 0;
                ids.forEach(function (id) {
                    if (typeof id === 'number' && !isShowSaved(id)) {
                        savedShows.push(id);
                        added++;
                    }
                });
                saveShows();
                showDataCache = {};
                episodeCache = {};
                renderShows();
                loadAllEpisodes().then(renderCalendar);
                toast(added + ' show' + (added !== 1 ? 's' : '') + ' imported');
            } catch (err) {
                toast('Invalid file');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    });
    document.getElementById('modal-close').addEventListener('click', closeModal);
    $modal.addEventListener('click', function (e) {
        if (e.target === $modal) closeModal();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && $modal.classList.contains('open')) closeModal();
    });
    function closeModal() {
        $modal.classList.remove('open');
    }
    $searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        var q = $searchInput.value.trim();
        if (q.length < 2) {
            $searchResults.innerHTML = '';
            return;
        }
        $searchResults.innerHTML = '<div class="search-loading"><div class="spinner"></div><br>Searching...</div>';
        searchTimer = setTimeout(function () {
            searchShows(q).then(function (results) {
                renderSearchResults(results);
            }).catch(function () {
                $searchResults.innerHTML = '<div class="search-empty">Something went wrong. Try again.</div>';
            });
        }, 350);
    });
    function renderSearchResults(results) {
        if (!results || results.length === 0) {
            $searchResults.innerHTML = '<div class="search-empty">No shows found</div>';
            return;
        }
        var html = '';
        results.slice(0, 12).forEach(function (item) {
            var show = item.show;
            var poster = (show.image && show.image.medium) || '';
            var year = show.premiered ? show.premiered.substring(0, 4) : '';
            var network = '';
            if (show.network) network = show.network.name;
            else if (show.webChannel) network = show.webChannel.name;
            var details = [year, network, show.status].filter(Boolean).join(' · ');
            var added = isShowSaved(show.id);
            html += '<div class="result-item" data-id="' + show.id + '">';
            if (poster) {
                html += '<img class="result-poster" src="' + poster + '" alt="" loading="lazy">';
            } else {
                html += '<div class="result-poster"></div>';
            }
            html += '<div class="result-info">';
            html += '<div class="result-name">' + show.name + '</div>';
            html += '<div class="result-details">' + details + '</div>';
            if (added) html += '<div class="result-added">✓ Tracking</div>';
            html += '</div></div>';
        });
        $searchResults.innerHTML = html;
        $searchResults.querySelectorAll('.result-item').forEach(function (el) {
            el.addEventListener('click', function () {
                var id = parseInt(el.getAttribute('data-id'), 10);
                addShow(id);
                closeModal();
            });
        });
    }
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
            document.querySelectorAll('.nav-btn').forEach(function (b) { b.classList.remove('active'); });
            btn.classList.add('active');
            var view = btn.getAttribute('data-view');
            document.querySelectorAll('.view').forEach(function (v) { v.classList.remove('active'); });
            document.getElementById('view-' + view).classList.add('active');
            if (view === 'calendar') renderCalendar();
        });
    });
    document.querySelectorAll('.pill').forEach(function (p) {
        p.addEventListener('click', function () {
            document.querySelectorAll('.pill').forEach(function (b) { b.classList.remove('active'); });
            p.classList.add('active');
            activeFilter = p.getAttribute('data-filter');
            renderShows();
        });
    });
    function loadAllEpisodes() {
        return Promise.all(savedShows.map(function (id) {
            return fetchEpisodes(id);
        }));
    }
    function getEpisodesForMonth(year, month) {
        var results = [];
        savedShows.forEach(function (showId) {
            var eps = episodeCache[showId] || [];
            var show = showDataCache[showId];
            var showName = show ? show.name : 'Show #' + showId;
            eps.forEach(function (ep) {
                if (!ep.airdate) return;
                var d = new Date(ep.airdate);
                if (d.getFullYear() === year && d.getMonth() === month) {
                    results.push({
                        showId: showId,
                        showName: showName,
                        season: ep.season,
                        number: ep.number,
                        name: ep.name,
                        airdate: ep.airdate,
                        day: d.getDate()
                    });
                }
            });
        });
        return results;
    }
   function renderCalendar() {
        var months = ['January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'];
        $calLabel.textContent = months[calendarMonth] + ' ' + calendarYear;
        var firstDay = new Date(calendarYear, calendarMonth, 1).getDay();
        var daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
        var prevDays = new Date(calendarYear, calendarMonth, 0).getDate();
        var today = new Date();
        var todayStr = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
        var eps = getEpisodesForMonth(calendarYear, calendarMonth);
        var epsByDay = {};
        eps.forEach(function (ep) {
            if (!epsByDay[ep.day]) epsByDay[ep.day] = [];
            epsByDay[ep.day].push(ep);
        });
        var html = '';
        var dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        dayNames.forEach(function (d) {
            html += '<div class="cal-day-name">' + d + '</div>';
        });
        for (var i = 0; i < firstDay; i++) {
            var pDay = prevDays - firstDay + i + 1;
            html += '<div class="cal-cell other-month"><div class="cal-date">' + pDay + '</div></div>';
        }
        for (var d = 1; d <= daysInMonth; d++) {
            var dateStr = calendarYear + '-' + pad(calendarMonth + 1) + '-' + pad(d);
            var isToday = dateStr === todayStr;
            html += '<div class="cal-cell' + (isToday ? ' today' : '') + '">';
            html += '<div class="cal-date">' + d + '</div>';
            if (epsByDay[d]) {
                epsByDay[d].forEach(function (ep) {
                    var label = ep.showName + ' S' + pad(ep.season) + 'E' + pad(ep.number);
                    html += '<div class="cal-ep" title="' + label + '">' + label + '</div>';
                });
            }
            html += '</div>';
        }
        var totalCells = firstDay + daysInMonth;
        var remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
        for (var r = 1; r <= remaining; r++) {
            html += '<div class="cal-cell other-month"><div class="cal-date">' + r + '</div></div>';
        }
        $calGrid.innerHTML = html;
    }
    document.getElementById('cal-prev').addEventListener('click', function () {
        calendarMonth--;
        if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
        renderCalendar();
    });
    document.getElementById('cal-next').addEventListener('click', function () {
        calendarMonth++;
        if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
        renderCalendar();
    });
    document.getElementById('cal-today').addEventListener('click', function () {
        calendarMonth = new Date().getMonth();
        calendarYear = new Date().getFullYear();
        renderCalendar();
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