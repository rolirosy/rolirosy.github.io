const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vREQtvCIHpiDUkZeo1l0HLfOI_8vx06RxWcQAP80vlDkjl05zEiEmsG9eAOf14Im1QMnNAKeaseSWWn/pub?gid=101&single=true&output=csv";
const BLOG_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vREQtvCIHpiDUkZeo1l0HLfOI_8vx06RxWcQAP80vlDkjl05zEiEmsG9eAOf14Im1QMnNAKeaseSWWn/pub?gid=102&single=true&output=csv";
const STATS_API_URL = "https://script.google.com/macros/s/AKfycbyiKRd9ttyvPwBXVeAwStWiqat833R7aUlUvYv9WgjKjmlSqVINDhjDteR0NCRo-gkBtQ/exec";

let allItems = [], allBlogPosts = [];
let currentStatusTab = 'active', currentCategory = '全部', currentBlogCategory = '全部';
let favorites = JSON.parse(localStorage.getItem('rolirosy_favs') || '[]');
let viewStats = {};
let activeModalItemId = null, activeBlogPostId = null;

// 自動將網址轉為可點擊的超連結
function linkifyText(text) {
  if (!text) return '';
  return text.replace(
    /(https?:\/\/[^\s)）\]】]+)/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer" class="underline font-bold text-[#5E4B3C] hover:text-[#26211E] break-all">$1</a>'
  );
}

// 取得文字中所有 Instagram 影片／貼文 ID 與完整網址
function getInstagramVideos(text) {
  if (!text) return [];
  const regex = /https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]+)\/?/g;
  const map = new Map();
  for (const m of text.matchAll(regex)) {
    if (!map.has(m[1])) map.set(m[1], m[0]);
  }
  return [...map.entries()].map(([id, url]) => ({ id, url }));
}

// 產生高點擊率、不會失效的影片預覽卡片（取代易被封鎖的 iframe）
function renderVideoPreviewCards(text, coverImg, title) {
  const videos = getInstagramVideos(text);
  if (!videos.length) return '';
  const thumb = coverImg || 'https://placehold.co/800x450/E3DDD5/5E4B3C?text=RoliRosy+Video';

  return `
    <div class="mt-4 pt-3.5 border-t border-dashed border-[#E3DDD5] space-y-3">
      <div class="text-xs font-black text-[#5E4B3C]">🎬 介紹影片（點擊前往 Instagram 觀看）</div>
      <div class="space-y-3">
        ${videos.map((v, idx) => `
          <a href="${v.url}" target="_blank" rel="noopener noreferrer" class="group block relative w-full aspect-[16/9] rounded-2xl overflow-hidden border border-[#E3DDD5] bg-[#26211E] shadow-xs">
            <img src="${thumb}" alt="${title} 影片預覽 ${idx + 1}" class="w-full h-full object-cover opacity-80 group-hover:opacity-65 group-hover:scale-105 transition duration-300" loading="lazy">
            <div class="absolute inset-0 bg-gradient-to-t from-[#26211E]/85 via-[#26211E]/25 to-transparent flex flex-col items-center justify-center p-4 text-center">
              <div class="w-12 h-12 rounded-full bg-white/95 text-[#26211E] flex items-center justify-center shadow-lg group-hover:scale-110 transition">
                <svg class="w-5 h-5 fill-current ml-0.5" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
              </div>
              <span class="mt-2.5 text-xs sm:text-sm font-black text-white tracking-wide">
                點此觀看介紹影片 ${videos.length > 1 ? idx + 1 : ''} ➔
              </span>
              <span class="mt-0.5 text-[10px] font-bold text-[#E3DDD5]">前往 Instagram 播放</span>
            </div>
          </a>
        `).join('')}
      </div>
    </div>
  `;
}

function normalizeId(rawId) {
  const s = String(rawId || '').trim();
  return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s;
}

function getItemStats(rawId) {
  return viewStats[normalizeId(rawId)] || viewStats[rawId] || { today: 0, total: 0 };
}

function checkIsAdmin() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('me') === '1') localStorage.setItem('rolirosy_is_admin', '1');
  if (params.get('me') === '0') localStorage.removeItem('rolirosy_is_admin');
  return localStorage.getItem('rolirosy_is_admin') === '1';
}

document.addEventListener('DOMContentLoaded', () => {
  startMidnightCountdown();
  trackSiteView();
  loadData();
  loadBlogData();
});

function openHighlightItem() {
  const target = allItems.find(i => i.title.includes('光鳴燈') || i.id === '07');
  if (target) openItemModal(target.id);
  else window.open('https://pse.is/rolirosy', '_blank');
}

function switchMainMode(mode) {
  const isShop = mode === 'shop';
  document.getElementById('shop-view').classList.toggle('hidden', !isShop);
  document.getElementById('blog-view').classList.toggle('hidden', isShop);
  document.getElementById('countdown-box').classList.toggle('hidden', !isShop);

  const activeBtn = "px-4 py-1.5 rounded-full text-sm sm:text-base font-black bg-[#5E4B3C] text-[#F5F3F0] shadow-xs transition";
  const idleBtn = "px-4 py-1.5 rounded-full text-sm sm:text-base font-black text-[#5E4B3C]/75 hover:text-[#26211E] transition";
  document.getElementById('main-tab-shop').className = isShop ? activeBtn : idleBtn;
  document.getElementById('main-tab-blog').className = isShop ? idleBtn : activeBtn;

  if (!isShop) {
    renderBlogCategories();
    renderBlogList();
  }
}

async function trackSiteView() {
  if (!STATS_API_URL) return;
  const isAdmin = checkIsAdmin();
  if (isAdmin) document.getElementById('admin-badge').classList.remove('hidden');

  const alreadyCounted = sessionStorage.getItem('rolirosy_counted_site') === '1';
  const action = (!isAdmin && !alreadyCounted) ? 'hit' : 'view';

  try {
    const res = await fetch(`${STATS_API_URL}?action=${action}&id=site_total&_t=${Date.now()}`);
    const data = await res.json();
    if (action === 'hit') sessionStorage.setItem('rolirosy_counted_site', '1');
    viewStats = data || {};
    updateSiteStatsUI();
    allItems.forEach(item => updateSingleItemStatsUI(item.id));
  } catch (e) {
    console.warn("Stats fetch failed:", e);
  }
}

async function trackItemHit(rawId) {
  if (!STATS_API_URL || !rawId || checkIsAdmin()) return;
  const normId = normalizeId(rawId);
  const key = `rolirosy_hit_${normId}`;
  if (sessionStorage.getItem(key) === '1') return;
  sessionStorage.setItem(key, '1');

  if (!viewStats[normId]) viewStats[normId] = { today: 0, total: 0 };
  viewStats[normId].today += 1;
  viewStats[normId].total += 1;
  updateSingleItemStatsUI(rawId);

  try {
    const res = await fetch(`${STATS_API_URL}?action=hit&id=${encodeURIComponent(normId)}&_t=${Date.now()}`);
    const data = await res.json();
    if (data) {
      viewStats = data;
      allItems.forEach(item => updateSingleItemStatsUI(item.id));
    }
  } catch (e) {
    console.warn("Item hit failed:", e);
  }
}

function updateSiteStatsUI() {
  const site = viewStats['site_total'] || { today: 0, total: 0 };
  document.getElementById('site-today-views').textContent = site.today.toLocaleString();
  document.getElementById('site-total-views').textContent = site.total.toLocaleString();
}

function updateSingleItemStatsUI(rawId) {
  const st = getItemStats(rawId);
  const todayEl = document.getElementById(`stat-today-${rawId}`);
  const totalEl = document.getElementById(`stat-total-${rawId}`);
  if (todayEl) todayEl.textContent = st.today.toLocaleString();
  if (totalEl) totalEl.textContent = st.total.toLocaleString();
  if (activeModalItemId === rawId) {
    const mToday = document.getElementById('modal-stat-today');
    const mTotal = document.getElementById('modal-stat-total');
    if (mToday) mToday.textContent = st.today.toLocaleString();
    if (mTotal) mTotal.textContent = st.total.toLocaleString();
  }
}

function loadData() {
  Papa.parse(SHEET_CSV_URL, {
    download: true, header: true, skipEmptyLines: true,
    complete: (results) => {
      allItems = results.data.filter(r => r['標題']?.trim()).map((row, idx) => {
        const rawId = (row['編號'] || `row-${idx}`).trim();
        const rawTitle = (row['標題'] || '未命名團購').trim();
        return {
          id: rawId,
          isPinned: rawId.includes('置頂') || rawTitle.includes('置頂') || rawTitle.includes('光鳴燈'),
          category: (row['分類'] || '精選好物').trim(),
          title: rawTitle,
          startDate: formatDateStr(row['開團日']),
          endDate: formatDateStr(row['結團日']),
          images: [row['圖片1網址'], row['圖片2網址'], row['圖片3網址']].map(u => (u || '').trim()).filter(Boolean),
          highlights: row['亮點摘要'] || '',
          details: row['詳細說明規則'] || row['詳細房價與規則'] || '',
          buyUrl: (row['購買連結'] || '#').trim(),
          mapUrl: (row['Google地圖連結'] || '').trim()
        };
      });
      processAndRender();
    },
    error: () => {
      document.getElementById('cards-container').innerHTML = `<div class="col-span-2 text-center py-12 text-[#A39182] text-sm">載入團購資料失敗，請重新整理網頁。</div>`;
    }
  });
}

function loadBlogData() {
  Papa.parse(BLOG_CSV_URL, {
    download: true, header: true, skipEmptyLines: true,
    complete: (results) => {
      allBlogPosts = results.data.filter(r => r['文章標題']?.trim()).map((row, idx) => ({
        id: (row['文章編號'] || `post-${idx + 1}`).trim(),
        category: (row['分類'] || '精選文章').trim(),
        date: formatDateStr(row['發布日期']),
        title: (row['文章標題'] || '').trim(),
        cover: (row['封面圖網址'] || '').trim(),
        summary: (row['文章摘要'] || '').trim(),
        content: (row['完整圖文內容'] || '').trim(),
        buyUrl: (row['關聯團購連結'] || '').trim()
      })).reverse();
      const postId = new URLSearchParams(window.location.search).get('post');
      if (postId) {
        switchMainMode('blog');
        openBlogModal(postId);
      }
    }
  });
}

function formatDateStr(raw) {
  if (!raw) return getTodayString();
  const parts = raw.trim().replace(/\//g, '-').split('-');
  return parts.length === 3 ? `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}` : raw.trim();
}

function getTodayString() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function processAndRender() {
  const today = new Date(getTodayString() + "T00:00:00");
  let activeCount = 0, endedCount = 0;
  const upcoming = [];

  allItems.forEach(item => {
    const start = new Date(item.startDate + "T00:00:00");
    const end = new Date(item.endDate + "T23:59:59");
    const diffStart = Math.ceil((start - today) / 86400000);
    const diffEnd = Math.floor((end - today) / 86400000);
    const sinceStart = Math.floor((today - start) / 86400000);
    item._startMs = start.getTime();
    item._endMs = end.getTime();

    if (today > end) {
      item._status = 'ended';
      item._badge = { text: '已結團', color: 'bg-[#A39182] text-[#F5F3F0]' };
      endedCount++;
    } else if (diffStart > 0) {
      item._status = 'upcoming';
      item._badge = { text: diffStart === 1 ? '🚀 明天開團' : `⏰ ${diffStart}天後開團`, color: 'bg-[#5E4B3C] text-[#F5F3F0]' };
      upcoming.push(item);
    } else {
      item._status = 'active';
      activeCount++;
      if (item.isPinned) item._badge = { text: `📌 置頂・剩 ${diffEnd} 天`, color: 'bg-[#26211E] text-[#F5F3F0]' };
      else if (diffEnd === 0) item._badge = { text: '🔥 今天結團', color: 'bg-[#26211E] text-[#F5F3F0] animate-pulse' };
      else if (diffEnd <= 3) item._badge = { text: `⏱ 剩 ${diffEnd} 天`, color: 'bg-[#5E4B3C] text-[#F5F3F0]' };
      else if (sinceStart <= 2) item._badge = { text: '✨ NEW', color: 'bg-[#A39182] text-white' };
      else item._badge = { text: `⏱ 剩 ${diffEnd} 天`, color: 'bg-[#A39182] text-white' };
    }
  });

  document.getElementById('count-active').textContent = activeCount;
  document.getElementById('count-ended').textContent = endedCount;

  const upSection = document.getElementById('upcoming-section');
  if (upcoming.length > 0 && currentStatusTab === 'active') {
    upcoming.sort((a, b) => a._startMs - b._startMs);
    upSection.classList.remove('hidden');
    document.getElementById('count-upcoming').textContent = upcoming.length;
    document.getElementById('upcoming-list').innerHTML = upcoming.map(item => {
      const videos = getInstagramVideos(`${item.highlights}\n${item.details}`);
      return `
      <div class="bg-[#F5F3F0] rounded-2xl p-3 border border-[#A39182]/30 shadow-2xs space-y-2.5">
        <div onclick="openItemModal('${item.id}')" class="flex items-center gap-3 cursor-pointer">
          <img src="${item.images[0] || 'https://placehold.co/200x200/E3DDD5/5E4B3C?text=RoliRosy'}" alt="${item.title}" class="w-14 h-14 rounded-xl object-cover shrink-0 bg-[#E3DDD5]">
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-1.5 mb-1">
              <span class="${item._badge.color} text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">${item._badge.text}</span>
              <span class="text-[11px] text-[#5E4B3C] font-medium truncate">${item.startDate} 開團</span>
            </div>
            <h3 class="text-xs sm:text-sm font-black text-[#26211E] line-clamp-1">${item.title}</h3>
            <p class="text-[11px] text-[#26211E]/70 line-clamp-1 mt-0.5">${item.highlights.replace(/\n/g, ' ')}</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 pt-2 border-t border-[#E3DDD5]/80">
          <button onclick="openItemModal('${item.id}')" class="flex-1 bg-white hover:bg-[#E3DDD5] text-[#5E4B3C] border border-[#E3DDD5] text-sm sm:text-base font-black py-2 px-1 rounded-xl leading-none transition whitespace-nowrap">🔍 查看詳細說明</button>
          ${videos.length ? `<button onclick="openVideoModal('${item.id}')" class="flex-1 bg-[#E3DDD5] hover:bg-[#A39182] text-[#26211E] hover:text-white text-sm sm:text-base font-black py-2 px-1 rounded-xl leading-none transition whitespace-nowrap">🎬 影片介紹</button>` : ''}
          <a href="https://reurl.cc/yO47Ql" onclick="trackItemHit('${item.id}')" target="_blank" class="shrink-0 bg-[#06C755] hover:opacity-90 text-white text-sm sm:text-base font-black px-3 py-2 rounded-xl leading-none shadow-2xs transition whitespace-nowrap">搶卡位</a>
        </div>
      </div>`;
    }).join('');
  } else {
    upSection.classList.add('hidden');
  }

  renderCategories();
  renderCards();
}

function renderCategories() {
  const cats = ['全部', '🤍 我的收藏', ...new Set(allItems.filter(i => i._status === currentStatusTab).map(i => i.category))];
  document.getElementById('category-bar').innerHTML = cats.map(cat => {
    const cls = currentCategory === cat
      ? 'bg-[#26211E] text-[#F5F3F0] border-[#26211E] shadow-xs'
      : 'bg-white text-[#5E4B3C] border-[#E3DDD5] hover:bg-[#E3DDD5]/60';
    return `<button onclick="selectCategory('${cat}')" class="shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${cls}">${cat}</button>`;
  }).join('');
}

function renderCards() {
  const container = document.getElementById('cards-container');
  let filtered = allItems.filter(i => i._status === currentStatusTab);
  if (currentCategory === '🤍 我的收藏') filtered = filtered.filter(i => favorites.includes(i.id));
  else if (currentCategory !== '全部') filtered = filtered.filter(i => i.category === currentCategory);

  filtered.sort((a, b) => currentStatusTab === 'active'
    ? (a.isPinned !== b.isPinned ? (a.isPinned ? -1 : 1) : a._endMs - b._endMs)
    : b._endMs - a._endMs);

  if (!filtered.length) {
    container.innerHTML = `<div class="col-span-2 bg-white rounded-3xl p-10 text-center border border-[#E3DDD5] text-[#A39182] text-sm">目前這個分類沒有相關團購項目喔 🙈</div>`;
    return;
  }

  container.innerHTML = filtered.map(item => {
    const isFav = favorites.includes(item.id);
    const st = getItemStats(item.id);
    const img = item.images[0] || 'https://placehold.co/600x600/E3DDD5/5E4B3C?text=RoliRosy';
    const hasVideo = getInstagramVideos(`${item.highlights}\n${item.details}`).length > 0;
    return `
      <article class="bg-white rounded-2xl overflow-hidden border ${item.isPinned ? 'border-[#5E4B3C] ring-1 ring-[#5E4B3C]/20' : 'border-[#E3DDD5]'} shadow-xs hover:shadow-md transition flex flex-col">
        <div onclick="openItemModal('${item.id}')" class="relative aspect-square bg-[#E3DDD5]/40 cursor-pointer overflow-hidden group">
          <img src="${img}" alt="${item.title}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300" loading="lazy">
          <span class="absolute top-2 left-2 ${item._badge.color} text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">${item._badge.text}</span>
          <button onclick="event.stopPropagation(); toggleFavorite('${item.id}')" class="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/90 backdrop-blur-xs shadow-xs flex items-center justify-center text-xs transition hover:scale-110">${isFav ? '🤎' : '🤍'}</button>
          ${item.images.length > 1 ? `<span class="absolute bottom-2 right-2 bg-[#26211E]/65 text-[#F5F3F0] text-[10px] font-bold px-1.5 py-0.5 rounded-md backdrop-blur-xs">📷 ${item.images.length}</span>` : ''}
        </div>
        <div class="p-3 flex-1 flex flex-col justify-between">
          <div onclick="openItemModal('${item.id}')" class="cursor-pointer">
            <div class="flex items-center justify-between gap-1 mb-1">
              <span class="text-[10px] font-bold text-[#A39182] truncate">${item.category}</span>
              <span class="text-[10px] font-bold text-[#5E4B3C] shrink-0">🔥 <span id="stat-today-${item.id}">${st.today}</span> / <span id="stat-total-${item.id}">${st.total}</span></span>
            </div>
            <h2 class="text-xs sm:text-sm font-black text-[#26211E] leading-snug line-clamp-2 mb-1.5">${item.title}</h2>
            <p class="text-[11px] text-[#26211E]/75 leading-relaxed line-clamp-2 whitespace-pre-line">${item.highlights}</p>
          </div>
          <div class="mt-3 pt-2.5 border-t border-[#E3DDD5]/60 space-y-1.5">
            <button onclick="openItemModal('${item.id}')" class="w-full py-2 px-1 rounded-xl bg-[#F5F3F0] hover:bg-[#E3DDD5] text-[#5E4B3C] border border-[#E3DDD5] text-base sm:text-lg font-black leading-none tracking-wide transition">🔍 查看詳細說明</button>
            <div class="flex items-center gap-1.5">
              ${hasVideo ? `<button onclick="openVideoModal('${item.id}')" class="flex-1 py-2 px-0.5 rounded-xl bg-[#E3DDD5] hover:bg-[#A39182] text-[#26211E] hover:text-white text-sm sm:text-base font-black leading-none tracking-tight transition whitespace-nowrap">🎬 影片介紹</button>` : ''}
              <a href="${item.buyUrl}" onclick="trackItemHit('${item.id}')" target="_blank" class="flex-1 text-center bg-[#5E4B3C] hover:bg-[#26211E] text-[#F5F3F0] text-sm sm:text-base font-black py-2 px-0.5 rounded-xl leading-none shadow-2xs tracking-tight transition whitespace-nowrap">${item._status === 'ended' ? '原連結' : '立即搶購'}</a>
            </div>
          </div>
        </div>
      </article>`;
  }).join('');
}

function openVideoModal(id) {
  const item = allItems.find(i => i.id === id);
  if (!item) return;
  const videos = getInstagramVideos(`${item.highlights}\n${item.details}`);
  if (!videos.length) return;

  const thumb = item.images[0] || 'https://placehold.co/800x450/E3DDD5/5E4B3C?text=RoliRosy+Video';
  trackItemHit(`video_${id}`);
  document.getElementById('video-modal-title').textContent = `🎬 ${item.title}`;
  document.getElementById('video-modal-body').innerHTML = videos.map((v, idx) => `
    <a href="${v.url}" target="_blank" rel="noopener noreferrer" class="group block relative w-full aspect-[16/9] rounded-2xl overflow-hidden border border-[#E3DDD5] bg-[#26211E] shadow-xs">
      <img src="${thumb}" alt="${item.title} 影片預覽 ${idx + 1}" class="w-full h-full object-cover opacity-80 group-hover:opacity-65 group-hover:scale-105 transition duration-300" loading="lazy">
      <div class="absolute inset-0 bg-gradient-to-t from-[#26211E]/85 via-[#26211E]/25 to-transparent flex flex-col items-center justify-center p-4 text-center">
        <div class="w-12 h-12 rounded-full bg-white/95 text-[#26211E] flex items-center justify-center shadow-lg group-hover:scale-110 transition">
          <svg class="w-5 h-5 fill-current ml-0.5" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
        </div>
        <span class="mt-2.5 text-xs sm:text-sm font-black text-white tracking-wide">
          點此觀看介紹影片 ${videos.length > 1 ? idx + 1 : ''} ➔
        </span>
        <span class="mt-0.5 text-[10px] font-bold text-[#E3DDD5]">前往 Instagram 播放</span>
      </div>
    </a>
  `).join('');

  document.getElementById('video-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeVideoModal() {
  document.getElementById('video-modal').classList.add('hidden');
  document.getElementById('video-modal-body').innerHTML = '';
  document.body.style.overflow = '';
}

function renderBlogCategories() {
  const cats = ['全部', ...new Set(allBlogPosts.map(p => p.category))];
  document.getElementById('blog-category-bar').innerHTML = cats.map(cat => {
    const cls = currentBlogCategory === cat
      ? 'bg-[#26211E] text-[#F5F3F0] border-[#26211E]'
      : 'bg-[#F5F3F0] text-[#5E4B3C] border-[#E3DDD5] hover:bg-[#E3DDD5]';
    return `<button onclick="selectBlogCategory('${cat}')" class="shrink-0 px-3 py-1 rounded-full text-[11px] font-bold border transition ${cls}">${cat}</button>`;
  }).join('');
}

function selectBlogCategory(cat) {
  currentBlogCategory = cat;
  renderBlogCategories();
  renderBlogList();
}

function renderBlogList() {
  const container = document.getElementById('blog-list-container');
  const kw = (document.getElementById('blog-search-input').value || '').trim().toLowerCase();
  const filtered = allBlogPosts.filter(p =>
    (currentBlogCategory === '全部' || p.category === currentBlogCategory) &&
    (!kw || p.title.toLowerCase().includes(kw) || p.summary.toLowerCase().includes(kw) || p.content.toLowerCase().includes(kw))
  );

  if (!filtered.length) {
    container.innerHTML = `<div class="bg-white rounded-3xl p-10 text-center border border-[#E3DDD5] text-[#A39182] text-sm">找不到符合條件的文章喔 🙈</div>`;
    return;
  }

  container.innerHTML = filtered.map(post => `
    <article onclick="openBlogModal('${post.id}')" class="bg-white rounded-3xl overflow-hidden border border-[#E3DDD5] shadow-xs hover:shadow-md transition cursor-pointer">
      <div class="relative aspect-[16/9] bg-[#E3DDD5]/40">
        <img src="${post.cover || 'https://placehold.co/800x450/E3DDD5/5E4B3C?text=RoliRosy+Blog'}" alt="${post.title}" class="w-full h-full object-cover" loading="lazy">
        <span class="absolute top-3 left-3 bg-[#5E4B3C] text-[#F5F3F0] text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-xs">${post.category}</span>
      </div>
      <div class="p-4">
        <div class="text-[11px] font-bold text-[#A39182] mb-1">${post.date}</div>
        <h2 class="text-base font-black text-[#26211E] leading-snug mb-1.5">${post.title}</h2>
        <p class="text-xs text-[#26211E]/75 leading-relaxed line-clamp-2">${post.summary}</p>
        <div class="mt-3 text-xs font-black text-[#5E4B3C] flex items-center gap-1">閱讀完整圖文 ➔</div>
      </div>
    </article>`).join('');
}

function openBlogModal(postId) {
  const post = allBlogPosts.find(p => p.id === postId);
  if (!post) return;
  activeBlogPostId = postId;
  trackItemHit(`blog_${postId}`);
  window.history.replaceState(null, '', `${window.location.pathname}?post=${encodeURIComponent(postId)}`);

  document.getElementById('blog-modal-category').textContent = post.category;
  document.getElementById('blog-modal-date').textContent = post.date;

  const rendered = post.content.split('\n').map(line => {
    const t = line.trim();
    const m = t.match(/^\[圖:(.+?)\]$/);
    if (m) return `<figure class="my-3"><img src="${m[1].trim()}" class="w-full rounded-2xl border border-[#E3DDD5] shadow-xs object-cover" loading="lazy"></figure>`;
    return t === '' ? `<div class="h-2"></div>` : `<p class="text-sm text-[#26211E]/90 leading-relaxed">${linkifyText(t)}</p>`;
  }).join('');

  document.getElementById('blog-modal-body').innerHTML = `
    ${post.cover ? `<img src="${post.cover}" alt="${post.title}" class="w-full aspect-[16/9] object-cover rounded-2xl border border-[#E3DDD5] mb-3">` : ''}
    <h1 class="text-lg sm:text-xl font-black text-[#26211E] leading-snug mb-3">${post.title}</h1>
    <div class="space-y-1.5">${rendered}</div>`;

  const footer = document.getElementById('blog-modal-footer');
  if (post.buyUrl?.startsWith('http')) {
    footer.classList.remove('hidden');
    footer.innerHTML = `<a href="${post.buyUrl}" onclick="trackItemHit('blog_cta_${post.id}')" target="_blank" class="w-full text-center bg-[#5E4B3C] hover:bg-[#26211E] text-[#F5F3F0] text-sm font-black px-5 py-3 rounded-xl shadow-xs transition">🛒 查看相關團購 / 優惠連結 ➔</a>`;
  } else {
    footer.classList.add('hidden');
  }

  document.getElementById('blog-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeBlogModal() {
  document.getElementById('blog-modal').classList.add('hidden');
  document.body.style.overflow = '';
  activeBlogPostId = null;
  window.history.replaceState(null, '', window.location.pathname);
}

function copyBlogShareLink() {
  if (!activeBlogPostId) return;
  const url = `${window.location.origin}${window.location.pathname}?post=${encodeURIComponent(activeBlogPostId)}`;
  navigator.clipboard.writeText(url).then(() => alert("已複製文章專屬連結！\n" + url));
}

function openItemModal(id) {
  const item = allItems.find(i => i.id === id);
  if (!item) return;
  activeModalItemId = id;
  trackItemHit(id);

  const st = getItemStats(id);
  const isFav = favorites.includes(id);
  const imgs = item.images.length ? item.images : ['https://placehold.co/800x500/E3DDD5/5E4B3C?text=RoliRosy'];
  const hasVideo = getInstagramVideos(`${item.highlights}\n${item.details}`).length > 0;
  const videoCardsHtml = renderVideoPreviewCards(`${item.highlights}\n${item.details}`, imgs[0], item.title);

  const badgeEl = document.getElementById('modal-badge');
  badgeEl.className = `${item._badge.color} text-[11px] font-bold px-2.5 py-0.5 rounded-full`;
  badgeEl.textContent = item._badge.text;
  document.getElementById('modal-category').textContent = item.category;

  const slides = imgs.map((img, i) => `<div class="carousel-slide relative aspect-[16/10] bg-[#E3DDD5]/40"><img src="${img}" alt="${item.title} 圖片${i + 1}" class="w-full h-full object-cover"></div>`).join('');
  const arrows = imgs.length > 1 ? `
    <button onclick="scrollCarousel('modal', -1)" class="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#26211E]/55 hover:bg-[#26211E]/80 text-[#F5F3F0] flex items-center justify-center transition">‹</button>
    <button onclick="scrollCarousel('modal', 1)" class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#26211E]/55 hover:bg-[#26211E]/80 text-[#F5F3F0] flex items-center justify-center transition">›</button>
    <div class="absolute bottom-2.5 right-3 bg-[#26211E]/65 text-[#F5F3F0] text-[10px] px-2 py-0.5 rounded-full">滑動看更多 (${imgs.length}張)</div>` : '';

  document.getElementById('modal-body').innerHTML = `
    <div class="relative"><div id="track-modal" class="carousel-track flex overflow-x-auto no-scrollbar">${slides}</div>${arrows}</div>
    <div class="p-4 sm:p-5">
      <h2 class="text-base sm:text-lg font-black text-[#26211E] leading-snug mb-2">${item.title}</h2>
      <div class="inline-flex items-center gap-2 bg-[#F5F3F0] border border-[#E3DDD5] px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#5E4B3C] mb-3">
        <span>🔥 今日 <strong id="modal-stat-today" class="text-[#26211E] font-mono">${st.today.toLocaleString()}</strong> 人關注</span>
        <span class="text-[#A39182]">·</span>
        <span>累積 <strong id="modal-stat-total" class="text-[#26211E] font-mono">${st.total.toLocaleString()}</strong> 次瀏覽</span>
      </div>
      <div class="text-xs sm:text-sm text-[#26211E]/90 leading-relaxed whitespace-pre-line">${linkifyText(item.highlights)}</div>
      ${item.details ? `<div class="mt-4 pt-3.5 border-t border-dashed border-[#E3DDD5]"><div class="text-xs font-black text-[#5E4B3C] mb-2">📋 詳細規格 / 優惠＆注意事項</div><div class="bg-[#F5F3F0] rounded-2xl p-3.5 text-xs text-[#26211E]/90 leading-relaxed whitespace-pre-line border border-[#E3DDD5]">${linkifyText(item.details)}</div></div>` : ''}
      ${videoCardsHtml}
    </div>`;

  document.getElementById('modal-footer').innerHTML = `
    <button id="modal-fav-btn" onclick="toggleFavorite('${item.id}', true)" class="w-10 h-10 rounded-xl border ${isFav ? 'border-[#5E4B3C] bg-[#E3DDD5] text-[#5E4B3C]' : 'border-[#E3DDD5] bg-white text-[#A39182]'} flex items-center justify-center text-base transition shrink-0">${isFav ? '🤎' : '🤍'}</button>
    <div class="flex items-center gap-2 flex-1 justify-end">
      ${item.mapUrl ? `<a href="${item.mapUrl}" target="_blank" class="px-3 py-2.5 rounded-xl border border-[#E3DDD5] bg-white hover:bg-[#E3DDD5]/50 text-sm sm:text-base font-black text-[#5E4B3C] flex items-center gap-1 transition whitespace-nowrap">📍 地圖</a>` : ''}
      ${hasVideo ? `<button onclick="openVideoModal('${item.id}')" class="px-3 py-2.5 rounded-xl bg-[#E3DDD5] hover:bg-[#A39182] text-[#26211E] hover:text-white text-sm sm:text-base font-black transition shrink-0 whitespace-nowrap">🎬 影片</button>` : ''}
      <a href="${item.buyUrl}" onclick="trackItemHit('${item.id}')" target="_blank" class="flex-1 text-center bg-[#5E4B3C] hover:bg-[#26211E] text-[#F5F3F0] text-sm sm:text-base font-black px-4 py-2.5 rounded-xl shadow-xs transition whitespace-nowrap">${item._status === 'ended' ? '查看原連結' : (item._status === 'upcoming' ? '搶先看團購頁 ➔' : '立即搶購 / 訂房 ➔')}</a>
    </div>`;

  document.getElementById('item-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeItemModal() {
  document.getElementById('item-modal').classList.add('hidden');
  document.body.style.overflow = '';
  activeModalItemId = null;
}

function closeModalOnBackdrop(e, modalId) {
  if (e.target.id === modalId) {
    if (modalId === 'item-modal') closeItemModal();
    if (modalId === 'blog-modal') closeBlogModal();
    if (modalId === 'video-modal') closeVideoModal();
  }
}

function switchStatusTab(tab) {
  currentStatusTab = tab;
  currentCategory = '全部';
  document.getElementById('tab-active').className = tab === 'active'
    ? "px-4 py-1.5 rounded-full text-xs font-bold bg-[#5E4B3C] text-[#F5F3F0] shadow-xs transition"
    : "px-4 py-1.5 rounded-full text-xs font-bold text-[#5E4B3C]/70 hover:text-[#26211E] transition";
  document.getElementById('tab-ended').className = tab === 'ended'
    ? "px-4 py-1.5 rounded-full text-xs font-bold bg-[#26211E] text-[#F5F3F0] shadow-xs transition"
    : "px-4 py-1.5 rounded-full text-xs font-bold text-[#5E4B3C]/70 hover:text-[#26211E] transition";
  processAndRender();
}

function selectCategory(cat) {
  currentCategory = cat;
  renderCategories();
  renderCards();
}

function scrollCarousel(id, dir) {
  const t = document.getElementById(`track-${id}`);
  if (t) t.scrollBy({ left: dir * t.clientWidth, behavior: 'smooth' });
}

function toggleFavorite(id, fromModal = false) {
  favorites = favorites.includes(id) ? favorites.filter(f => f !== id) : [...favorites, id];
  localStorage.setItem('rolirosy_favs', JSON.stringify(favorites));
  renderCards();
  if (fromModal) {
    const isFav = favorites.includes(id);
    const btn = document.getElementById('modal-fav-btn');
    if (btn) {
      btn.className = `w-10 h-10 rounded-xl border ${isFav ? 'border-[#5E4B3C] bg-[#E3DDD5] text-[#5E4B3C]' : 'border-[#E3DDD5] bg-white text-[#A39182]'} flex items-center justify-center text-base transition shrink-0`;
      btn.textContent = isFav ? '🤎' : '🤍';
    }
  }
}

function startMidnightCountdown() {
  const el = document.getElementById('countdown-timer');
  const update = () => {
    const now = new Date(), mid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    const diff = Math.max(0, Math.floor((mid - now) / 1000));
    el.textContent = `${String(Math.floor(diff / 3600)).padStart(2, '0')}:${String(Math.floor((diff % 3600) / 60)).padStart(2, '0')}:${String(diff % 60).padStart(2, '0')}`;
  };
  update();
  setInterval(update, 1000);
}
