/*
  Neighbor Tasks — simple static prototype
  - All data stored in localStorage
  - No external libraries or build tools
  - This file handles login/signup, posting tasks, task feed, task details, ratings, and admin actions
*/

(function() {
  const STORAGE_KEYS = {
    users: 'mp_users',
    tasks: 'mp_tasks',
    session: 'mp_session',
    disputes: 'mp_disputes'
  };

  // ------------------------------
  // Generic helpers
  // ------------------------------

  function generateId(prefix) {
    const rnd = Math.random().toString(16).slice(2) + Date.now().toString(16);
    return (prefix || 'id_') + rnd;
  }

  function readArray(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      console.error('readArray error', e);
      return [];
    }
  }

  function writeArray(key, arr) {
    try {
      localStorage.setItem(key, JSON.stringify(arr || []));
    } catch (e) {
      console.error('writeArray error', e);
    }
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.session);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function setSession(sessionObj) {
    localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(sessionObj || {}));
  }

  function getCurrentUser() {
    const session = getSession();
    if (!session || !session.userId) return null;
    const users = readArray(STORAGE_KEYS.users);
    return users.find(u => u.id === session.userId) || null;
  }

  function upsertUser(user) {
    const users = readArray(STORAGE_KEYS.users);
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) users[idx] = user; else users.push(user);
    writeArray(STORAGE_KEYS.users, users);
    return user;
  }

  function updateUser(userId, patch) {
    const users = readArray(STORAGE_KEYS.users);
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) return null;
    users[idx] = { ...users[idx], ...patch };
    writeArray(STORAGE_KEYS.users, users);
    return users[idx];
  }

  function nowIso() { return new Date().toISOString(); }

  function formatDateTimeReadable(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
      return d.toLocaleString([], opts);
    } catch (e) { return iso; }
  }

  function formatCurrency(n) {
    const val = Number(n || 0);
    return `$${val.toFixed(2)}`;
  }

  function computeHaversineMiles(lat1, lon1, lat2, lon2) {
    function toRad(d) { return d * Math.PI / 180; }
    const R = 3958.8; // miles
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function clamp(num, min, max) { return Math.max(min, Math.min(max, num)); }

  // ------------------------------
  // Auth
  // ------------------------------

  function handleSignup(form) {
    const name = form.querySelector('#signupName').value.trim();
    const email = form.querySelector('#signupEmail').value.trim().toLowerCase();
    const password = form.querySelector('#signupPassword').value;
    const age = Number(form.querySelector('#signupAge').value);
    const role = form.querySelector('#signupRole').value;

    const messageEl = document.getElementById('signupMessage');
    messageEl.className = 'form-message';
    messageEl.textContent = '';

    if (!name || !email || !password || !age || !role) {
      messageEl.classList.add('error');
      messageEl.textContent = 'Please fill in all required fields.';
      return;
    }

    if (role === 'tasker') {
      if (age < 13) {
        messageEl.classList.add('error');
        messageEl.textContent = 'Taskers must be at least 13.';
        return;
      }
      if (age >= 13 && age < 18) {
        const consentChecked = !!document.getElementById('parentConsent').checked;
        if (!consentChecked) {
          messageEl.classList.add('error');
          messageEl.textContent = 'Parental consent is required for ages 13–17.';
          return;
        }
      }
      if (age > 20) {
        messageEl.classList.add('error');
        messageEl.textContent = 'For this prototype, taskers are limited to ages 13–20.';
        return;
      }
    }

    const users = readArray(STORAGE_KEYS.users);
    if (users.some(u => u.email === email)) {
      messageEl.classList.add('error');
      messageEl.textContent = 'An account with that email already exists.';
      return;
    }

    const user = {
      id: generateId('usr_'),
      name,
      email,
      password,
      age,
      role,
      hasParentalConsent: role === 'tasker' ? (age >= 18 ? true : !!document.getElementById('parentConsent').checked) : false,
      ratings: { totalScore: 0, count: 0 },
      reviews: [],
      idVerification: null,
      createdAt: nowIso()
    };

    upsertUser(user);
    setSession({ userId: user.id });

    // Redirect by role
    if (role === 'poster') {
      window.location.href = 'post-task.html';
    } else if (role === 'tasker') {
      window.location.href = 'task-feed.html';
    } else {
      window.location.href = 'profile.html';
    }
  }

  function handleLogin(form) {
    const email = form.querySelector('#loginEmail').value.trim().toLowerCase();
    const password = form.querySelector('#loginPassword').value;
    const messageEl = document.getElementById('loginMessage');
    messageEl.className = 'form-message';
    messageEl.textContent = '';

    const users = readArray(STORAGE_KEYS.users);
    const found = users.find(u => u.email === email && u.password === password);
    if (!found) {
      messageEl.classList.add('error');
      messageEl.textContent = 'Invalid email or password.';
      return;
    }

    setSession({ userId: found.id });
    // Redirect based on role
    if (found.role === 'poster') {
      window.location.href = 'post-task.html';
    } else if (found.role === 'tasker') {
      window.location.href = 'task-feed.html';
    } else {
      window.location.href = 'profile.html';
    }
  }

  function setupAuthTabs() {
    const tabLogin = document.getElementById('tabLogin');
    const tabSignup = document.getElementById('tabSignup');
    const loginPane = document.getElementById('loginPane');
    const signupPane = document.getElementById('signupPane');
    const roleSelect = document.getElementById('signupRole');
    const ageInput = document.getElementById('signupAge');
    const consentBlock = document.getElementById('taskerConsent');

    if (tabLogin && tabSignup) {
      tabLogin.addEventListener('click', () => {
        tabLogin.classList.add('active');
        tabSignup.classList.remove('active');
        loginPane.classList.add('active');
        signupPane.classList.remove('active');
      });
      tabSignup.addEventListener('click', () => {
        tabSignup.classList.add('active');
        tabLogin.classList.remove('active');
        signupPane.classList.add('active');
        loginPane.classList.remove('active');
      });
    }

    function toggleConsent() {
      if (!roleSelect || !ageInput) return;
      const role = roleSelect.value;
      const age = Number(ageInput.value || 0);
      if (role === 'tasker' && age > 0 && age < 18) {
        consentBlock && consentBlock.classList.remove('hidden');
      } else {
        consentBlock && consentBlock.classList.add('hidden');
      }
    }
    roleSelect && roleSelect.addEventListener('change', toggleConsent);
    ageInput && ageInput.addEventListener('input', toggleConsent);
  }

  // ------------------------------
  // Navigation state
  // ------------------------------

  function refreshNav() {
    const user = getCurrentUser();
    const logoutBtn = document.getElementById('logoutBtn');
    const links = document.querySelectorAll('#topNav [data-nav]');

    if (!user) {
      links.forEach(el => el.classList.add('hidden'));
      logoutBtn && logoutBtn.classList.add('hidden');
      return;
    }

    // Show general links
    links.forEach(el => el.classList.add('hidden'));
    const feedLink = document.querySelector('[data-nav="feed"]');
    const postLink = document.querySelector('[data-nav="post"]');
    const profileLink = document.querySelector('[data-nav="profile"]');
    const adminLink = document.querySelector('[data-nav="admin"]');

    profileLink && profileLink.classList.remove('hidden');
    if (user.role === 'poster') {
      postLink && postLink.classList.remove('hidden');
      feedLink && feedLink.classList.remove('hidden');
    } else if (user.role === 'tasker') {
      feedLink && feedLink.classList.remove('hidden');
    } else {
      // parent
      feedLink && feedLink.classList.remove('hidden');
    }

    // Simple demo admin access: show Admin link if email contains 'admin'
    if (user.email && user.email.includes('admin')) {
      adminLink && adminLink.classList.remove('hidden');
    }

    logoutBtn && logoutBtn.classList.remove('hidden');
    logoutBtn && logoutBtn.addEventListener('click', () => {
      setSession({});
      window.location.href = 'index.html';
    });
  }

  // ------------------------------
  // Posting tasks
  // ------------------------------

  function initPostTaskPage() {
    const user = getCurrentUser();
    if (!user) {
      window.location.href = 'index.html';
      return;
    }
    if (user.role !== 'poster') {
      alert('Only posters can create tasks.');
      window.location.href = 'index.html';
      return;
    }

    const idStatusEl = document.getElementById('idStatus');
    const idUploadInput = document.getElementById('idUpload');
    const idPreview = document.getElementById('idPreview');
    const idSubmitBtn = document.getElementById('idSubmitBtn');

    function renderIdStatus() {
      const u = getCurrentUser();
      const status = u && u.idVerification ? u.idVerification.status : null;
      if (!status) {
        idStatusEl.textContent = 'No ID on file.';
      } else {
        idStatusEl.textContent = `ID status: ${status}`;
      }
      if (u && u.idVerification && u.idVerification.imageDataUrl) {
        idPreview.src = u.idVerification.imageDataUrl;
        idPreview.classList.remove('hidden');
      } else {
        idPreview.classList.add('hidden');
      }
    }

    if (idUploadInput) {
      idUploadInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function(evt) {
          const imageDataUrl = evt.target.result;
          updateUser(user.id, { idVerification: { uploadedAt: nowIso(), imageDataUrl, status: 'pending' } });
          renderIdStatus();
        };
        reader.readAsDataURL(file);
      });
    }

    idSubmitBtn && idSubmitBtn.addEventListener('click', () => {
      const u = getCurrentUser();
      if (!u.idVerification || !u.idVerification.imageDataUrl) {
        alert('Please upload a photo of your ID first.');
        return;
      }
      updateUser(u.id, { idVerification: { ...u.idVerification, status: 'pending' } });
      renderIdStatus();
      alert('ID submitted for admin review.');
    });

    renderIdStatus();

    const locationBtn = document.getElementById('useMyLocation');
    const latInput = document.getElementById('lat');
    const lngInput = document.getElementById('lng');
    const locMsg = document.getElementById('locMsg');

    locationBtn && locationBtn.addEventListener('click', () => {
      if (!navigator.geolocation) {
        locMsg.textContent = 'Geolocation is not supported in this browser.';
        return;
      }
      navigator.geolocation.getCurrentPosition((pos) => {
        const { latitude, longitude } = pos.coords;
        latInput.value = String(latitude);
        lngInput.value = String(longitude);
        locMsg.textContent = `Location captured.`;
        const session = getSession();
        setSession({ ...session, lastLocation: { lat: latitude, lng: longitude, capturedAt: nowIso() } });
      }, (err) => {
        locMsg.textContent = 'Failed to get location. Please allow location access or enter address.';
        console.warn('geolocation error', err);
      }, { enableHighAccuracy: true, timeout: 8000 });
    });

    const form = document.getElementById('postTaskForm');
    form && form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const category = (data.get('category') || '').toString().trim();
      const description = (data.get('description') || '').toString().trim();
      const address = (data.get('address') || '').toString().trim();
      const dateTime = (data.get('dateTime') || '').toString();
      const budget = Number(data.get('budget') || 0);
      const feePayer = data.get('feePayer') || 'poster';
      const matchingFee = Number(data.get('matchingFee') || 0);
      const lat = parseFloat((data.get('lat') || '').toString());
      const lng = parseFloat((data.get('lng') || '').toString());

      if (!category || !description || !dateTime || !budget) {
        alert('Please complete category, description, date/time, and budget.');
        return;
      }

      const task = {
        id: generateId('tsk_'),
        posterId: user.id,
        posterName: user.name,
        category,
        description,
        dateTime,
        budget,
        feePayer: feePayer === 'tasker' ? 'tasker' : 'poster',
        matchingFee: isNaN(matchingFee) ? 0 : clamp(matchingFee, 0, 1000),
        location: {
          address,
          lat: isNaN(lat) ? undefined : lat,
          lng: isNaN(lng) ? undefined : lng
        },
        status: 'open',
        createdAt: nowIso(),
        ratings: {},
        disputes: []
      };

      const tasks = readArray(STORAGE_KEYS.tasks);
      tasks.push(task);
      writeArray(STORAGE_KEYS.tasks, tasks);

      window.location.href = `task-detail.html?id=${encodeURIComponent(task.id)}`;
    });
  }

  // ------------------------------
  // Feed page
  // ------------------------------

  function initFeedPage() {
    const user = getCurrentUser();
    if (!user) {
      window.location.href = 'index.html';
      return;
    }

    const distSlider = document.getElementById('distanceMiles');
    const distLabel = document.getElementById('distanceLabel');
    const dateFilter = document.getElementById('todayOnly');
    const locateBtn = document.getElementById('findMe');
    const listEl = document.getElementById('taskList');

    function getUserLocation(cb) {
      const session = getSession();
      if (session && session.lastLocation) {
        cb(session.lastLocation);
        return;
      }
      if (!navigator.geolocation) {
        cb(null);
        return;
      }
      navigator.geolocation.getCurrentPosition((pos) => {
        const { latitude, longitude } = pos.coords;
        const loc = { lat: latitude, lng: longitude, capturedAt: nowIso() };
        const s = getSession();
        setSession({ ...s, lastLocation: loc });
        cb(loc);
      }, () => cb(null));
    }

    function renderTasks() {
      const tasks = readArray(STORAGE_KEYS.tasks)
        .filter(t => t.status === 'open');

      getUserLocation((loc) => {
        const maxMiles = Number(distSlider.value || 10);
        const showTodayOnly = !!dateFilter.checked;
        const todayStr = new Date().toDateString();

        const items = tasks
          .map(t => {
            let distance = null;
            if (loc && t.location && typeof t.location.lat === 'number' && typeof t.location.lng === 'number') {
              distance = computeHaversineMiles(loc.lat, loc.lng, t.location.lat, t.location.lng);
            }
            return { task: t, distance };
          })
          .filter(row => {
            if (row.distance != null && row.distance > maxMiles) return false;
            if (showTodayOnly) {
              const d = new Date(row.task.dateTime);
              if (d.toString() !== 'Invalid Date' && d.toDateString() !== todayStr) return false;
            }
            return true;
          })
          .sort((a, b) => {
            const da = a.distance == null ? 9999 : a.distance;
            const db = b.distance == null ? 9999 : b.distance;
            return da - db;
          });

        listEl.innerHTML = '';
        if (items.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'card';
          empty.textContent = 'No open tasks match your filters.';
          listEl.appendChild(empty);
          return;
        }

        items.forEach(({ task, distance }) => {
          const card = document.createElement('a');
          card.href = `task-detail.html?id=${encodeURIComponent(task.id)}`;
          card.className = 'item';

          const fee = 0.10 * task.budget;
          const posterPaysExtra = task.feePayer === 'poster';
          const posterTotal = posterPaysExtra ? (task.budget + fee + (task.matchingFee || 0)) : (task.budget + (task.matchingFee || 0));
          const taskerTakeHome = posterPaysExtra ? task.budget : (task.budget - fee);

          card.innerHTML = `
            <div class="title">${escapeHtml(task.category)} — ${formatCurrency(task.budget)}</div>
            <div class="meta">
              <span>${escapeHtml(task.description.slice(0, 80))}${task.description.length > 80 ? '…' : ''}</span>
              <span>${formatDateTimeReadable(task.dateTime)}</span>
              <span>${distance == null ? 'Distance: unknown' : `~${distance.toFixed(1)} mi`}</span>
              <span>${posterPaysExtra ? `Poster pays ${formatCurrency(posterTotal)}` : `Tasker takes home ${formatCurrency(taskerTakeHome)}`}</span>
            </div>
          `;
          listEl.appendChild(card);
        });
      });
    }

    distSlider && distSlider.addEventListener('input', () => {
      distLabel.textContent = `${distSlider.value} mi`;
      renderTasks();
    });
    dateFilter && dateFilter.addEventListener('change', renderTasks);
    locateBtn && locateBtn.addEventListener('click', () => {
      const s = getSession();
      setSession({ ...s, lastLocation: null });
      renderTasks();
    });

    // initial label
    if (distLabel && distSlider) distLabel.textContent = `${distSlider.value} mi`;
    renderTasks();
  }

  // ------------------------------
  // Task detail page
  // ------------------------------

  function initTaskDetailPage() {
    const user = getCurrentUser();
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get('id');
    const titleEl = document.getElementById('taskTitle');
    const statusEl = document.getElementById('taskStatus');
    const detailEl = document.getElementById('taskDetail');
    const acceptBtn = document.getElementById('acceptBtn');
    const completeBtn = document.getElementById('completeBtn');
    const disputeBtn = document.getElementById('disputeBtn');
    const ratingForm = document.getElementById('ratingForm');

    if (!taskId) {
      detailEl.textContent = 'Task not found.';
      acceptBtn && (acceptBtn.disabled = true);
      return;
    }

    function fetchTask() {
      const tasks = readArray(STORAGE_KEYS.tasks);
      return tasks.find(t => t.id === taskId) || null;
    }

    function saveTask(updated) {
      const tasks = readArray(STORAGE_KEYS.tasks);
      const idx = tasks.findIndex(t => t.id === updated.id);
      if (idx >= 0) {
        tasks[idx] = updated;
        writeArray(STORAGE_KEYS.tasks, tasks);
      }
    }

    function render() {
      const t = fetchTask();
      if (!t) {
        detailEl.textContent = 'Task not found.';
        return;
      }

      titleEl.textContent = `${t.category} — ${formatCurrency(t.budget)}`;
      statusEl.innerHTML = '';
      const b = document.createElement('span');
      b.className = 'badge ' + (t.status === 'open' ? 'open' : t.status === 'accepted' ? 'accepted' : 'completed');
      b.textContent = t.status;
      statusEl.appendChild(b);

      const posterPaysExtra = t.feePayer === 'poster';
      const fee = 0.10 * t.budget;
      const posterTotal = posterPaysExtra ? (t.budget + fee + (t.matchingFee || 0)) : (t.budget + (t.matchingFee || 0));
      const taskerTakeHome = posterPaysExtra ? t.budget : (t.budget - fee);

      detailEl.innerHTML = `
        <div class="grid cols-2">
          <div>
            <div class="kv"><span>Category</span><strong>${escapeHtml(t.category)}</strong></div>
            <div class="kv"><span>When</span><strong>${formatDateTimeReadable(t.dateTime)}</strong></div>
            <div class="kv"><span>Budget</span><strong>${formatCurrency(t.budget)}</strong></div>
            <div class="kv"><span>Fee</span><strong>10% platform</strong></div>
            <div class="kv"><span>Fee Payer</span><strong>${posterPaysExtra ? 'Poster pays extra' : 'Tasker receives minus fee'}</strong></div>
            ${t.matchingFee ? `<div class="kv"><span>Matching Fee</span><strong>${formatCurrency(t.matchingFee)}</strong></div>` : ''}
            <div class="kv"><span>Poster total</span><strong>${formatCurrency(posterTotal)}</strong></div>
            <div class="kv"><span>Tasker take‑home</span><strong>${formatCurrency(taskerTakeHome)}</strong></div>
          </div>
          <div>
            <div class="kv"><span>Posted by</span><strong>${escapeHtml(t.posterName)}</strong></div>
            <div class="kv"><span>Location</span><strong>${escapeHtml(t.location.address || 'Not provided')}</strong></div>
            ${typeof t.location.lat === 'number' && typeof t.location.lng === 'number' ? `<div class="small muted">Lat/Lng: ${t.location.lat.toFixed(4)}, ${t.location.lng.toFixed(4)}</div>` : ''}
            ${t.acceptedBy ? `<div class="kv"><span>Accepted by</span><strong>${escapeHtml(t.acceptedByName || t.acceptedBy)}</strong></div>` : ''}
          </div>
        </div>
        <div class="spacer"></div>
        <div class="card">
          <strong>Description</strong>
          <p class="muted">${escapeHtml(t.description)}</p>
        </div>
      `;

      // Buttons state
      if (!user) {
        acceptBtn && (acceptBtn.disabled = true);
        completeBtn && (completeBtn.disabled = true);
        disputeBtn && (disputeBtn.disabled = true);
      } else {
        if (acceptBtn) {
          const canAccept = user.role === 'tasker' && t.status === 'open';
          acceptBtn.disabled = !canAccept;
          acceptBtn.classList.toggle('hidden', !canAccept);
        }
        if (completeBtn) {
          const canComplete = user.role === 'poster' && t.posterId === user.id && t.status === 'accepted';
          completeBtn.disabled = !canComplete;
          completeBtn.classList.toggle('hidden', !canComplete);
        }
        if (disputeBtn) {
          const canDispute = t.status !== 'open';
          disputeBtn.disabled = !canDispute;
          disputeBtn.classList.toggle('hidden', !canDispute);
        }
      }

      // Ratings form visibility
      if (ratingForm) {
        ratingForm.classList.add('hidden');
        if (t.status === 'completed' && user) {
          const alreadyRated = (user.role === 'poster' && t.ratings && t.ratings.posterToTasker) || (user.role === 'tasker' && t.ratings && t.ratings.taskerToPoster);
          const isParticipant = (user.id === t.posterId) || (user.id === t.acceptedBy);
          if (!alreadyRated && isParticipant) {
            ratingForm.classList.remove('hidden');
          }
        }
      }
    }

    acceptBtn && acceptBtn.addEventListener('click', () => {
      if (!user || user.role !== 'tasker') return;
      // CAS style accept: re-read, check open, then write
      const tasks = readArray(STORAGE_KEYS.tasks);
      const idx = tasks.findIndex(tt => tt.id === taskId);
      if (idx === -1) return;
      const current = tasks[idx];
      if (current.status !== 'open') {
        alert('Sorry, someone already accepted this task.');
        render();
        return;
      }
      current.status = 'accepted';
      current.acceptedBy = user.id;
      current.acceptedByName = user.name;
      current.acceptedAt = nowIso();
      tasks[idx] = current;
      writeArray(STORAGE_KEYS.tasks, tasks);
      render();
      alert('You accepted this task! Coordinate with the poster and complete it on time.');
    });

    completeBtn && completeBtn.addEventListener('click', () => {
      const t = fetchTask();
      if (!t || !user || user.role !== 'poster' || user.id !== t.posterId || t.status !== 'accepted') return;
      t.status = 'completed';
      t.completedAt = nowIso();
      saveTask(t);
      render();
      alert('Marked as completed. Please leave a rating.');
    });

    disputeBtn && disputeBtn.addEventListener('click', () => {
      const t = fetchTask();
      if (!t || !user) return;
      const text = prompt('Describe the issue:');
      if (!text) return;
      const dispute = { id: generateId('dsp_'), taskId: t.id, createdById: user.id, createdByRole: user.role, text, status: 'open', createdAt: nowIso() };
      // Save to task
      t.disputes = t.disputes || [];
      t.disputes.push(dispute);
      saveTask(t);
      // Also store globally
      const ds = readArray(STORAGE_KEYS.disputes);
      ds.push(dispute);
      writeArray(STORAGE_KEYS.disputes, ds);
      alert('Dispute submitted to admin.');
    });

    ratingForm && ratingForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const t = fetchTask();
      if (!t || !user || t.status !== 'completed') return;
      const score = Number(document.getElementById('ratingScore').value);
      const comment = document.getElementById('ratingComment').value.trim();
      if (!score || score < 1 || score > 5) return;

      // Update task and user ratings
      if (user.id === t.posterId && t.acceptedBy) {
        t.ratings = t.ratings || {};
        t.ratings.posterToTasker = { score, comment, from: user.id, to: t.acceptedBy, date: nowIso() };
        saveTask(t);
        addUserReview(t.acceptedBy, user, score, comment);
      } else if (user.id === t.acceptedBy) {
        t.ratings = t.ratings || {};
        t.ratings.taskerToPoster = { score, comment, from: user.id, to: t.posterId, date: nowIso() };
        saveTask(t);
        const poster = readArray(STORAGE_KEYS.users).find(u => u.id === t.posterId);
        if (poster) addUserReview(poster.id, user, score, comment);
      }

      render();
      alert('Thanks for your rating!');
    });

    render();
  }

  function addUserReview(targetUserId, reviewerUser, score, comment) {
    const users = readArray(STORAGE_KEYS.users);
    const idx = users.findIndex(u => u.id === targetUserId);
    if (idx === -1) return;
    const target = users[idx];
    target.reviews = target.reviews || [];
    target.reviews.push({ reviewerId: reviewerUser.id, reviewerName: reviewerUser.name, score, comment, date: nowIso() });
    const totalScore = (target.ratings && target.ratings.totalScore) || 0;
    const count = (target.ratings && target.ratings.count) || 0;
    const newTotal = totalScore + score;
    const newCount = count + 1;
    target.ratings = { totalScore: newTotal, count: newCount };
    users[idx] = target;
    writeArray(STORAGE_KEYS.users, users);
  }

  // ------------------------------
  // Profile page
  // ------------------------------

  function initProfilePage() {
    const user = getCurrentUser();
    if (!user) {
      window.location.href = 'index.html';
      return;
    }
    const nameEl = document.getElementById('profileName');
    const roleEl = document.getElementById('profileRole');
    const ratingEl = document.getElementById('profileRating');
    const reviewsEl = document.getElementById('reviews');
    const myTasksEl = document.getElementById('myTasks');

    nameEl.textContent = user.name;
    roleEl.innerHTML = `<span class="badge-role">${user.role}</span>`;
    const avg = user.ratings && user.ratings.count > 0 ? (user.ratings.totalScore / user.ratings.count) : 0;
    ratingEl.innerHTML = renderStars(avg) + ` <span class="small muted">${user.ratings.count || 0} reviews</span>`;

    // Reviews
    reviewsEl.innerHTML = '';
    if (user.reviews && user.reviews.length) {
      user.reviews.slice().reverse().forEach(r => {
        const div = document.createElement('div');
        div.className = 'card';
        div.innerHTML = `<div class="kv"><strong>${escapeHtml(r.reviewerName)}</strong><span>${renderStars(r.score)}</span></div><div class="small muted">${new Date(r.date).toLocaleString()}</div><p>${escapeHtml(r.comment || '')}</p>`;
        reviewsEl.appendChild(div);
      });
    } else {
      const empty = document.createElement('div');
      empty.className = 'card';
      empty.textContent = 'No reviews yet.';
      reviewsEl.appendChild(empty);
    }

    // My tasks
    const tasks = readArray(STORAGE_KEYS.tasks);
    let my = [];
    if (user.role === 'poster') {
      my = tasks.filter(t => t.posterId === user.id);
    } else if (user.role === 'tasker') {
      my = tasks.filter(t => t.acceptedBy === user.id);
    }

    myTasksEl.innerHTML = '';
    if (!my.length) {
      const empty = document.createElement('div');
      empty.className = 'card';
      empty.textContent = 'No tasks yet.';
      myTasksEl.appendChild(empty);
    } else {
      my.slice().reverse().forEach(t => {
        const a = document.createElement('a');
        a.href = `task-detail.html?id=${encodeURIComponent(t.id)}`;
        a.className = 'item';
        a.innerHTML = `<div class="kv"><strong>${escapeHtml(t.category)}</strong><span class="badge ${t.status}">${t.status}</span></div><div class="small muted">${formatDateTimeReadable(t.dateTime)} · ${formatCurrency(t.budget)}</div>`;
        myTasksEl.appendChild(a);
      });
    }
  }

  // ------------------------------
  // Admin page
  // ------------------------------

  function initAdminPage() {
    const user = getCurrentUser();
    if (!user || !user.email || !user.email.includes('admin')) {
      const wrap = document.getElementById('adminWrap');
      if (wrap) wrap.innerHTML = '<div class="card">Demo admin access only. Login with any email containing "admin" to view.</div>';
      return;
    }

    const pendingEl = document.getElementById('pendingIds');
    const disputesEl = document.getElementById('disputes');

    function renderIds() {
      const users = readArray(STORAGE_KEYS.users);
      const pend = users.filter(u => u.idVerification && u.idVerification.status === 'pending');
      pendingEl.innerHTML = '';
      if (!pend.length) {
        const empty = document.createElement('div');
        empty.className = 'card';
        empty.textContent = 'No pending ID verifications.';
        pendingEl.appendChild(empty);
        return;
      }
      pend.forEach(u => {
        const div = document.createElement('div');
        div.className = 'card';
        div.innerHTML = `
          <div class="kv"><strong>${escapeHtml(u.name)}</strong><span class="small muted">${escapeHtml(u.email)}</span></div>
          <div class="spacer"></div>
          <img class="id-preview" src="${u.idVerification.imageDataUrl}" alt="ID preview" />
          <div class="spacer"></div>
          <div class="row cols-2">
            <button class="btn btn-primary" data-act="approve" data-id="${u.id}">Approve</button>
            <button class="btn btn-danger" data-act="reject" data-id="${u.id}">Reject</button>
          </div>
        `;
        pendingEl.appendChild(div);
      });

      pendingEl.querySelectorAll('button[data-act]').forEach(btn => {
        btn.addEventListener('click', () => {
          const uid = btn.getAttribute('data-id');
          const act = btn.getAttribute('data-act');
          const users = readArray(STORAGE_KEYS.users);
          const idx = users.findIndex(x => x.id === uid);
          if (idx === -1) return;
          const cur = users[idx];
          if (cur.idVerification) cur.idVerification.status = (act === 'approve' ? 'approved' : 'rejected');
          users[idx] = cur;
          writeArray(STORAGE_KEYS.users, users);
          renderIds();
        });
      });
    }

    function renderDisputes() {
      const ds = readArray(STORAGE_KEYS.disputes);
      disputesEl.innerHTML = '';
      if (!ds.length) {
        const empty = document.createElement('div');
        empty.className = 'card';
        empty.textContent = 'No disputes.';
        disputesEl.appendChild(empty);
        return;
      }
      ds.slice().reverse().forEach(d => {
        const div = document.createElement('div');
        div.className = 'card';
        div.innerHTML = `
          <div class="kv"><strong>${escapeHtml(d.taskId)}</strong><span class="badge ${d.status === 'open' ? 'accepted' : 'completed'}">${d.status}</span></div>
          <div class="small muted">From: ${escapeHtml(d.createdByRole)} · ${new Date(d.createdAt).toLocaleString()}</div>
          <p>${escapeHtml(d.text)}</p>
          <div class="row cols-2">
            <button class="btn btn-primary" data-act="resolve" data-id="${d.id}">Mark Resolved</button>
            <button class="btn btn-secondary" data-act="dismiss" data-id="${d.id}">Dismiss</button>
          </div>
        `;
        disputesEl.appendChild(div);
      });

      disputesEl.querySelectorAll('button[data-act]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-id');
          const act = btn.getAttribute('data-act');
          const ds = readArray(STORAGE_KEYS.disputes);
          const idx = ds.findIndex(x => x.id === id);
          if (idx === -1) return;
          ds[idx].status = (act === 'resolve' ? 'resolved' : 'dismissed');
          writeArray(STORAGE_KEYS.disputes, ds);
          renderDisputes();
        });
      });
    }

    renderIds();
    renderDisputes();
  }

  // ------------------------------
  // Utilities for UI
  // ------------------------------

  function renderStars(value) {
    const v = Number(value || 0);
    const rounded = Math.round(v);
    let s = '<span class="stars">';
    for (let i = 0; i < 5; i++) {
      s += `<span class="star">${i < rounded ? '★' : '☆'}</span>`;
    }
    s += '</span>';
    return s;
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  // ------------------------------
  // Page bootstrapping
  // ------------------------------

  function init() {
    refreshNav();

    const page = document.body.getAttribute('data-page');

    // Home
    if (page === 'home') {
      setupAuthTabs();
      const loginForm = document.getElementById('loginForm');
      const signupForm = document.getElementById('signupForm');
      loginForm && loginForm.addEventListener('submit', (e) => { e.preventDefault(); handleLogin(loginForm); });
      signupForm && signupForm.addEventListener('submit', (e) => { e.preventDefault(); handleSignup(signupForm); });
    }

    if (page === 'postTask') initPostTaskPage();
    if (page === 'feed') initFeedPage();
    if (page === 'taskDetail') initTaskDetailPage();
    if (page === 'profile') initProfilePage();
    if (page === 'admin') initAdminPage();
  }

  document.addEventListener('DOMContentLoaded', init);
})();